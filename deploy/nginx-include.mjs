import fs from "node:fs";
import path from "node:path";

const [hostname, includePath, backupDir, ...files] = process.argv.slice(2);

if (!hostname || !includePath || !backupDir) {
  console.error("Uso: nginx-include.cjs <hostname> <include> <backup-dir> <ficheros...>");
  process.exit(2);
}

function sanitize(line) {
  let output = "";
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const character = line[i];
    if (quote) {
      if (character === "\\") {
        i += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === "#") break;
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    output += character;
  }
  return output;
}

function braceDelta(line) {
  let delta = 0;
  for (const character of sanitize(line)) {
    if (character === "{") delta += 1;
    else if (character === "}") delta -= 1;
  }
  return delta;
}

function findServerBlocks(lines) {
  const blocks = [];
  let depth = 0;
  let start = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const code = sanitize(lines[index]);
    if (depth === 0 && start === -1 && /^\s*server\b/.test(code) && code.includes("{")) {
      start = index;
    }
    depth += braceDelta(lines[index]);
    if (start !== -1 && depth === 0) {
      blocks.push({ start, end: index });
      start = -1;
    }
  }
  return blocks;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const includePattern = new RegExp(`(?:^|[^\\w])include\\s+${escapeRegExp(includePath)}\\s*;`);

let backupCounter = 0;

for (const file of files) {
  const original = fs.readFileSync(file, "utf8");
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const lines = original.split(/\r?\n/);
  const blocks = findServerBlocks(lines);
  const matching = blocks.filter((block) => {
    const code = lines
      .slice(block.start, block.end + 1)
      .map(sanitize)
      .join("\n");
    if (!/(?:^|[^\w])listen\s+[^;]*\b443\b/.test(code)) return false;
    const names = [...code.matchAll(/(?:^|[^\w])server_name\s+([^;]+);/g)].flatMap((match) =>
      match[1].trim().split(/\s+/),
    );
    return names.includes(hostname);
  });

  if (matching.length === 0) {
    console.log(["none", file].join("\t"));
    continue;
  }

  const withoutInclude = matching.filter((block) => {
    const code = lines
      .slice(block.start, block.end + 1)
      .map(sanitize)
      .join("\n");
    return !includePattern.test(code);
  });

  if (withoutInclude.length === 0) {
    console.log(["already", file].join("\t"));
    continue;
  }

  const insertions = [];
  for (const block of withoutInclude) {
    let insertAt = -1;
    for (let index = block.start + 1; index < block.end; index += 1) {
      if (/^\s*location\b/.test(sanitize(lines[index]))) {
        insertAt = index;
        break;
      }
    }
    const fallback = insertAt === -1;
    if (fallback) insertAt = block.end;
    const indentation = (lines[insertAt].match(/^\s*/) || [""])[0];
    insertions.push({
      index: insertAt,
      text: `${fallback ? `${indentation}    ` : indentation}include ${includePath};`,
    });
  }

  for (const insertion of insertions.sort((a, b) => b.index - a.index)) {
    lines.splice(insertion.index, 0, insertion.text);
  }

  fs.mkdirSync(backupDir, { recursive: true });
  backupCounter += 1;
  const backupPath = path.join(backupDir, `${backupCounter}-${path.basename(file)}`);
  fs.copyFileSync(file, backupPath);
  fs.writeFileSync(file, lines.join(eol));
  console.log(["patched", file, backupPath].join("\t"));
}
