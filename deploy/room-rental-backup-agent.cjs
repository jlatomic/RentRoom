#!/usr/bin/env node
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { createRequire } = require("node:module");

const sched = require("./room-rental-backup-schedule.cjs");

const APP_DIR = "/var/www/room-rental";
const ENV_FILE = path.join(APP_DIR, ".env");
const UPLOADS_DIR = path.join(APP_DIR, "storage/uploads");
const LOCAL_BACKUPS_DIR = "/var/backups/room-rental";
const CONFIG_DIR = "/etc/room-rental-backup";
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");
const TOKEN_FILE = path.join(CONFIG_DIR, "token");
const STATE_DIR = "/var/lib/room-rental-backup";
const STATE_FILE = path.join(STATE_DIR, "state.json");
const WORK_DIR = path.join(STATE_DIR, "work");
const SERVICE_NAME = "room-rental";
const HEALTH_URL = "http://127.0.0.1:3005/pisos";
const AGENT_PORT = Number(process.env.BACKUP_AGENT_PORT || 3010);
const AGENT_HOST = "127.0.0.1";
const MAX_BODY = 64 * 1024;
const BACKUP_NAME_RE = /^room-rental-\d{8}-\d{6}$/;
const BACKUP_FILES = ["database.dump", "uploads.tar.gz", "manifest.json", "SHA256SUMS"];

let CONFIG = sched.defaultConfig();
let STATE = {
  running: null,
  progress: "",
  lastBackup: null,
  lastRestore: null,
  lastScheduledKey: null,
};
let TOKEN = "";
let SshClient = null;
let scheduleTimer = null;
let server = null;

function log(message) {
  console.log(`${new Date().toISOString()} ${message}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatLocalTimestamp(date) {
  const parts = sched.partsInTimeZone(date);
  return `${parts.year}${pad(parts.month)}${pad(parts.day)}-${pad(parts.hour)}${pad(parts.minute)}${pad(parts.second)}`;
}

function getSshClient() {
  if (!SshClient) {
    let sshModule;
    try {
      sshModule = createRequire(path.join(APP_DIR, "package.json"))("ssh2");
    } catch {
      sshModule = require("ssh2");
    }
    SshClient = sshModule.Client;
  }
  return SshClient;
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        maxBuffer: 32 * 1024 * 1024,
        timeout: options.timeout || 0,
        env: options.env || process.env,
        cwd: options.cwd,
      },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          const detail = String(stderr || stdout || "").trim().split(/\r?\n/).slice(-3).join(" | ");
          error.message = detail ? `${error.message} (${detail})` : error.message;
          reject(error);
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function readAppEnv() {
  const text = fs.readFileSync(ENV_FILE, "utf8");
  const env = {};
  for (const raw of text.split(/\r?\n/)) {
    if (!raw || raw.trim().startsWith("#") || !raw.includes("=")) continue;
    const index = raw.indexOf("=");
    let value = raw.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[raw.slice(0, index).trim()] = value;
  }
  return env;
}

function databaseInfo() {
  const url = new URL(readAppEnv().DATABASE_URL);
  if (!/^postgres(ql)?:$/.test(url.protocol)) {
    throw new Error("DATABASE_URL no es una URL de PostgreSQL válida.");
  }
  const decode = (value) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  };
  return {
    host: decode(url.hostname) || "localhost",
    port: url.port || "5432",
    user: decode(url.username),
    password: decode(url.password),
    name: decode(url.pathname.replace(/^\//, "")),
  };
}

function writeJsonAtomic(filePath, data, mode = 0o600) {
  const temporary = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, { mode });
  fs.renameSync(temporary, filePath);
}

function saveState() {
  writeJsonAtomic(STATE_FILE, STATE);
}

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    STATE = {
      running: raw.running === "backup" || raw.running === "restore" ? raw.running : null,
      progress: typeof raw.progress === "string" ? raw.progress : "",
      lastBackup: raw.lastBackup || null,
      lastRestore: raw.lastRestore || null,
      lastScheduledKey: raw.lastScheduledKey || null,
    };
    if (STATE.running === "backup") {
      STATE.lastBackup = {
        at: new Date().toISOString(),
        ok: false,
        message: "La copia se interrumpió al reiniciarse el agente.",
        backup: null,
      };
    }
    if (STATE.running === "restore") {
      STATE.lastRestore = {
        at: new Date().toISOString(),
        ok: false,
        message: "La restauración se interrumpió al reiniciarse el agente.",
        backup: null,
      };
    }
    STATE.running = null;
    STATE.progress = "";
  } catch (error) {
    if (error.code !== "ENOENT") log(`No se pudo leer el estado: ${error.message}`);
    STATE = {
      running: null,
      progress: "",
      lastBackup: null,
      lastRestore: null,
      lastScheduledKey: null,
    };
  }
}

function saveConfig() {
  writeJsonAtomic(CONFIG_FILE, CONFIG);
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
    CONFIG = sched.validateConfig(raw, sched.defaultConfig());
  } catch (error) {
    if (error.code !== "ENOENT") {
      log(`Configuración no válida (${error.message}); se usan los valores por defecto.`);
      CONFIG = sched.defaultConfig();
    } else {
      CONFIG = sched.defaultConfig();
      saveConfig();
    }
  }
}

function adjustScheduleKey() {
  if (!CONFIG.schedule.enabled) {
    STATE.lastScheduledKey = null;
    return;
  }
  const parts = sched.partsInTimeZone(new Date());
  const [hour, minute] = CONFIG.schedule.time.split(":").map(Number);
  const dayMatches = sched.matchesDay(parts, CONFIG.schedule);
  const currentMinutes = parts.hour * 60 + parts.minute;
  STATE.lastScheduledKey =
    dayMatches && currentMinutes >= hour * 60 + minute
      ? sched.periodKey(parts, CONFIG.schedule.frequency)
      : null;
}

function publicStatus() {
  const next = sched.nextRunAt(CONFIG, new Date());
  return {
    config: sched.publicConfig(CONFIG),
    state: {
      running: STATE.running,
      progress: STATE.progress,
      lastBackup: STATE.lastBackup,
      lastRestore: STATE.lastRestore,
    },
    next_run_at: next ? new Date(next).toISOString() : null,
    timezone: sched.TIMEZONE,
    mode: CONFIG.destination.host ? "remote" : "local",
    storage: sched.storageLabel(CONFIG),
    server_time: new Date().toISOString(),
  };
}

function isMissingError(error) {
  return error && (error.code === 2 || /no such file/i.test(String(error.message || "")));
}

function connectSsh(destination) {
  return new Promise((resolve, reject) => {
    const connection = new (getSshClient())();
    let settled = false;
    connection.on("ready", () => {
      settled = true;
      resolve(connection);
    });
    connection.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    connection.connect({
      host: destination.host,
      port: destination.port,
      username: destination.user,
      password: destination.password,
      readyTimeout: 25000,
      keepaliveInterval: 10000,
      keepaliveCountMax: 3,
    });
  });
}

function getSftp(connection) {
  return new Promise((resolve, reject) => {
    connection.sftp((error, sftp) => (error ? reject(error) : resolve(sftp)));
  });
}

async function withSftp(destination, callback) {
  const connection = await connectSsh(destination);
  try {
    const sftp = await getSftp(connection);
    return await callback(sftp);
  } finally {
    connection.end();
  }
}

function sftpStat(sftp, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.stat(remotePath, (error, stats) => (error ? reject(error) : resolve(stats)));
  });
}

function sftpReaddir(sftp, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.readdir(remotePath, (error, list) => (error ? reject(error) : resolve(list)));
  });
}

function sftpMkdir(sftp, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.mkdir(remotePath, (error) => (error ? reject(error) : resolve()));
  });
}

function sftpRename(sftp, oldPath, newPath) {
  return new Promise((resolve, reject) => {
    sftp.rename(oldPath, newPath, (error) => (error ? reject(error) : resolve()));
  });
}

function sftpUnlink(sftp, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.unlink(remotePath, (error) => (error ? reject(error) : resolve()));
  });
}

function sftpRmdir(sftp, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.rmdir(remotePath, (error) => (error ? reject(error) : resolve()));
  });
}

function sftpReadFile(sftp, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.readFile(remotePath, (error, data) => (error ? reject(error) : resolve(data)));
  });
}

function sftpFastPut(sftp, localPath, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.fastPut(localPath, remotePath, {}, (error) => (error ? reject(error) : resolve()));
  });
}

function sftpFastGet(sftp, remotePath, localPath) {
  return new Promise((resolve, reject) => {
    sftp.fastGet(remotePath, localPath, {}, (error) => (error ? reject(error) : resolve()));
  });
}

async function ensureRemoteDir(sftp, remoteDir) {
  const segments = remoteDir.split("/").filter(Boolean);
  let current = "";
  for (const segment of segments) {
    current += `/${segment}`;
    try {
      const stats = await sftpStat(sftp, current);
      if (!stats.isDirectory()) {
        throw new Error(`La ruta remota ${current} existe y no es un directorio.`);
      }
    } catch (error) {
      if (isMissingError(error)) {
        try {
          await sftpMkdir(sftp, current);
        } catch (mkdirError) {
          if (!isMissingError(mkdirError)) throw mkdirError;
        }
      } else {
        throw error;
      }
    }
  }
}

async function sftpRemoveRecursive(sftp, remotePath) {
  const stats = await sftpStat(sftp, remotePath);
  if (!stats.isDirectory()) {
    await sftpUnlink(sftp, remotePath);
    return;
  }
  const entries = await sftpReaddir(sftp, remotePath);
  for (const entry of entries) {
    if (entry.filename === "." || entry.filename === "..") continue;
    await sftpRemoveRecursive(sftp, path.posix.join(remotePath, entry.filename));
  }
  await sftpRmdir(sftp, remotePath);
}

function backupDirFor(destination, name) {
  return path.posix.join(destination.remote_dir, name);
}

async function readLocalBackupInfo(directory, name) {
  try {
    for (const file of ["database.dump", "uploads.tar.gz", "manifest.json", "SHA256SUMS"]) {
      await fsp.access(path.join(directory, file));
    }
    const manifest = JSON.parse(await fsp.readFile(path.join(directory, "manifest.json"), "utf8"));
    const files = manifest && typeof manifest.files === "object" ? manifest.files : {};
    const sizeBytes = Object.values(files).reduce(
      (total, entry) => total + (Number(entry && entry.bytes) || 0),
      0,
    );
    return {
      name,
      created_at: manifest && manifest.created_at ? manifest.created_at : null,
      size_bytes: sizeBytes,
      uploaded_files: Number(manifest && manifest.uploaded_files) || 0,
      source: "local",
    };
  } catch {
    return null;
  }
}

async function listLocalBackups() {
  let entries;
  try {
    entries = await fsp.readdir(LOCAL_BACKUPS_DIR, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const backups = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !BACKUP_NAME_RE.test(entry.name)) continue;
    const info = await readLocalBackupInfo(path.join(LOCAL_BACKUPS_DIR, entry.name), entry.name);
    if (info) backups.push(info);
  }
  return backups.sort((a, b) => b.name.localeCompare(a.name));
}

async function listRemoteBackups(destination) {
  return withSftp(destination, async (sftp) => {
    let entries;
    try {
      entries = await sftpReaddir(sftp, destination.remote_dir);
    } catch (error) {
      if (isMissingError(error)) return [];
      throw error;
    }
    const backups = [];
    for (const entry of entries) {
      if (!BACKUP_NAME_RE.test(entry.filename)) continue;
      const base = backupDirFor(destination, entry.filename);
      let complete = true;
      let manifest = null;
      try {
        const directoryStats = await sftpStat(sftp, base);
        if (!directoryStats.isDirectory()) continue;
        for (const file of ["database.dump", "uploads.tar.gz", "manifest.json", "SHA256SUMS"]) {
          const stats = await sftpStat(sftp, path.posix.join(base, file));
          if (!stats.isFile()) {
            complete = false;
            break;
          }
        }
        if (!complete) continue;
        manifest = JSON.parse((await sftpReadFile(sftp, path.posix.join(base, "manifest.json"))).toString("utf8"));
      } catch {
        continue;
      }
      const files = manifest && typeof manifest.files === "object" ? manifest.files : {};
      const sizeBytes = Object.values(files).reduce(
        (total, item) => total + (Number(item && item.bytes) || 0),
        0,
      );
      backups.push({
        name: entry.filename,
        created_at: manifest && manifest.created_at ? manifest.created_at : null,
        size_bytes: sizeBytes,
        uploaded_files: Number(manifest && manifest.uploaded_files) || 0,
        source: "remote",
      });
    }
    return backups.sort((a, b) => b.name.localeCompare(a.name));
  });
}

async function listBackups() {
  if (CONFIG.destination.host) {
    return { backups: await listRemoteBackups(CONFIG.destination), source: "remote" };
  }
  return { backups: await listLocalBackups(), source: "local" };
}

async function rotateLocal(keep) {
  let entries;
  try {
    entries = await fsp.readdir(LOCAL_BACKUPS_DIR, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  const names = entries
    .filter((entry) => entry.isDirectory() && BACKUP_NAME_RE.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => b.localeCompare(a));
  for (const oldName of names.slice(keep)) {
    await fsp.rm(path.join(LOCAL_BACKUPS_DIR, oldName), { recursive: true, force: true });
    log(`Copia local antigua eliminada: ${oldName}`);
  }
}

async function rotateRemote(destination, keep) {
  await withSftp(destination, async (sftp) => {
    let entries;
    try {
      entries = await sftpReaddir(sftp, destination.remote_dir);
    } catch (error) {
      if (isMissingError(error)) return;
      throw error;
    }
    const names = entries
      .filter((entry) => BACKUP_NAME_RE.test(entry.filename) && entry.attrs && entry.attrs.isDirectory())
      .map((entry) => entry.filename)
      .sort((a, b) => b.localeCompare(a));
    for (const oldName of names.slice(keep)) {
      await sftpRemoveRecursive(sftp, backupDirFor(destination, oldName));
      log(`Copia remota antigua eliminada: ${oldName}`);
    }
  });
}

async function uploadBackupToRemote(destination, workDirectory, name) {
  await withSftp(destination, async (sftp) => {
    await ensureRemoteDir(sftp, destination.remote_dir);
    const temporaryPath = path.posix.join(
      destination.remote_dir,
      `.upload-${name}-${crypto.randomBytes(4).toString("hex")}`,
    );
    const finalPath = backupDirFor(destination, name);
    await sftpMkdir(sftp, temporaryPath);
    try {
      for (const file of BACKUP_FILES) {
        const localPath = path.join(workDirectory, file);
        const remotePath = path.posix.join(temporaryPath, file);
        await sftpFastPut(sftp, localPath, remotePath);
        const localSize = (await fsp.stat(localPath)).size;
        const remoteSize = (await sftpStat(sftp, remotePath)).size;
        if (localSize !== remoteSize) {
          throw new Error(`El archivo ${file} se subió incompleto (${remoteSize}/${localSize} bytes).`);
        }
      }
      await sftpRename(sftp, temporaryPath, finalPath);
    } catch (error) {
      await sftpRemoveRecursive(sftp, temporaryPath).catch(() => {});
      throw error;
    }
  });
}

async function storeLocalBackup(workDirectory, name) {
  await fsp.mkdir(LOCAL_BACKUPS_DIR, { recursive: true, mode: 0o700 });
  const finalPath = path.join(LOCAL_BACKUPS_DIR, name);
  await fsp.rename(workDirectory, finalPath);
  return finalPath;
}

async function testDestination(config) {
  if (!config.destination.host) {
    await fsp.mkdir(LOCAL_BACKUPS_DIR, { recursive: true, mode: 0o700 });
    const probe = path.join(LOCAL_BACKUPS_DIR, `.probe-${process.pid}-${Date.now()}`);
    await fsp.writeFile(probe, "ok", { mode: 0o600 });
    await fsp.rm(probe, { force: true });
    return `Destino local disponible: ${LOCAL_BACKUPS_DIR}`;
  }
  const destination = config.destination;
  await withSftp(destination, async (sftp) => {
    await ensureRemoteDir(sftp, destination.remote_dir);
    const probe = path.posix.join(destination.remote_dir, `.room-rental-probe-${process.pid}-${Date.now()}`);
    await fsp.mkdir(WORK_DIR, { recursive: true, mode: 0o700 });
    const localProbe = path.join(WORK_DIR, `.probe-${process.pid}-${Date.now()}`);
    await fsp.writeFile(localProbe, "ok", { mode: 0o600 });
    try {
      await sftpFastPut(sftp, localProbe, probe);
      const stats = await sftpStat(sftp, probe);
      if (!stats.isFile()) throw new Error("No se pudo escribir en la carpeta remota.");
    } finally {
      await fsp.rm(localProbe, { force: true }).catch(() => {});
      await sftpUnlink(sftp, probe).catch(() => {});
    }
  });
  return `Conexión correcta con ${destination.user}@${destination.host}:${destination.port}. Carpeta remota: ${destination.remote_dir}`;
}

async function downloadBackup(destination, name, targetDirectory) {
  if (destination.host) {
    await withSftp(destination, async (sftp) => {
      const base = backupDirFor(destination, name);
      for (const file of BACKUP_FILES) {
        const remotePath = path.posix.join(base, file);
        const stats = await sftpStat(sftp, remotePath);
        if (!stats.isFile()) throw new Error(`La copia remota no contiene ${file}.`);
        await sftpFastGet(sftp, remotePath, path.join(targetDirectory, file));
      }
    });
    return;
  }
  const source = path.join(LOCAL_BACKUPS_DIR, name);
  for (const file of BACKUP_FILES) {
    const stats = await fsp.stat(path.join(source, file));
    if (!stats.isFile()) throw new Error(`La copia local no contiene ${file}.`);
    await fsp.copyFile(path.join(source, file), path.join(targetDirectory, file));
  }
}

async function verifyChecksums(directory) {
  const text = await fsp.readFile(path.join(directory, "SHA256SUMS"), "utf8");
  const expected = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([a-f0-9]{64})\s+\*?(.+)$/.exec(line.trim());
    if (match) expected.set(match[2], match[1]);
  }
  for (const file of ["database.dump", "uploads.tar.gz", "manifest.json"]) {
    if (!expected.has(file)) throw new Error(`Falta la suma de comprobación de ${file}.`);
    const actual = await sha256File(path.join(directory, file));
    if (actual !== expected.get(file)) {
      throw new Error(`La suma de comprobación de ${file} no coincide.`);
    }
  }
}

async function waitForHealth(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(3000) });
      if (response.status === 200) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(1000);
  }
  throw new Error(`La aplicación no responde en ${HEALTH_URL} (${lastError ? lastError.message : "sin respuesta"}).`);
}

async function runBackup(trigger) {
  if (STATE.running) return;
  STATE.running = "backup";
  STATE.progress = "Preparando la copia…";
  saveState();
  const startedAt = new Date();
  const startedIso = startedAt.toISOString();
  const name = `room-rental-${formatLocalTimestamp(startedAt)}`;
  const destination = CONFIG.destination;
  const remoteMode = Boolean(destination.host);
  let workDirectory = null;
  let keptLocally = null;

  try {
    log(`Iniciando copia ${trigger} (${name}). Destino: ${sched.storageLabel(CONFIG)}`);
    const db = databaseInfo();
    const baseDirectory = remoteMode ? WORK_DIR : LOCAL_BACKUPS_DIR;
    await fsp.mkdir(baseDirectory, { recursive: true, mode: 0o700 });
    workDirectory = await fsp.mkdtemp(path.join(baseDirectory, ".tmp-"));

    STATE.progress = "Volcando la base de datos…";
    saveState();
    const dumpPath = path.join(workDirectory, "database.dump");
    await run(
      "pg_dump",
      [
        `--host=${db.host}`,
        `--port=${db.port}`,
        `--username=${db.user}`,
        `--dbname=${db.name}`,
        "--format=custom",
        "--compress=6",
        "--no-owner",
        "--no-privileges",
        `--file=${dumpPath}`,
      ],
      {
        env: { ...process.env, PGPASSWORD: db.password, PGCONNECT_TIMEOUT: "15" },
        timeout: 15 * 60 * 1000,
      },
    );

    const listResult = await run("pg_restore", ["--list", dumpPath]);
    const tableCount = listResult.stdout
      .split(/\r?\n/)
      .filter((line) => line.includes(" TABLE ")).length;
    if (tableCount === 0) throw new Error("El volcado no contiene tablas.");

    STATE.progress = "Empaquetando las fotos subidas…";
    saveState();
    const uploadsArchive = path.join(workDirectory, "uploads.tar.gz");
    await run(
      "tar",
      ["-czf", uploadsArchive, "-C", path.join(APP_DIR, "storage"), "uploads"],
      { timeout: 30 * 60 * 1000 },
    );
    await run("tar", ["-tzf", uploadsArchive]);

    STATE.progress = "Calculando comprobaciones de integridad…";
    saveState();
    const dbSha = await sha256File(dumpPath);
    const uploadsSha = await sha256File(uploadsArchive);
    const dbBytes = (await fsp.stat(dumpPath)).size;
    const uploadsBytes = (await fsp.stat(uploadsArchive)).size;
    let uploadedFiles = 0;
    try {
      uploadedFiles = (await fsp.readdir(UPLOADS_DIR, { withFileTypes: true })).filter((entry) =>
        entry.isFile(),
      ).length;
    } catch {
      uploadedFiles = 0;
    }
    const dumpVersion = (await run("pg_dump", ["--version"])).stdout.trim();
    const manifest = {
      created_at: startedIso,
      hostname: (await run("hostname")).stdout.trim(),
      database: db.name,
      pg_dump_version: dumpVersion,
      files: {
        "database.dump": { sha256: dbSha, bytes: dbBytes },
        "uploads.tar.gz": { sha256: uploadsSha, bytes: uploadsBytes },
      },
      uploaded_files: uploadedFiles,
    };
    await fsp.writeFile(
      path.join(workDirectory, "manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
      { mode: 0o600 },
    );
    const checksumLines = [];
    for (const file of ["database.dump", "uploads.tar.gz", "manifest.json"]) {
      checksumLines.push(`${await sha256File(path.join(workDirectory, file))}  ${file}`);
    }
    await fsp.writeFile(
      path.join(workDirectory, "SHA256SUMS"),
      `${checksumLines.join("\n")}\n`,
      { mode: 0o600 },
    );
    await fsp.chmod(workDirectory, 0o700);
    for (const file of BACKUP_FILES) {
      await fsp.chmod(path.join(workDirectory, file), 0o600);
    }

    let storedAt;
    if (remoteMode) {
      STATE.progress = `Subiendo la copia a ${destination.user}@${destination.host}…`;
      saveState();
      try {
        await uploadBackupToRemote(destination, workDirectory, name);
        await rotateRemote(destination, CONFIG.retention);
        workDirectory = null;
        storedAt = `${destination.user}@${destination.host}:${backupDirFor(destination, name)}`;
      } catch (uploadError) {
        log(`No se pudo subir la copia al destino remoto: ${uploadError.message}`);
        keptLocally = await storeLocalBackup(workDirectory, name);
        workDirectory = null;
        await rotateLocal(CONFIG.retention).catch(() => {});
        throw new Error(
          `No se pudo subir la copia al destino remoto: ${uploadError.message}. Se conserva una copia local en ${keptLocally}.`,
        );
      }
    } else {
      STATE.progress = "Guardando la copia…";
      saveState();
      keptLocally = await storeLocalBackup(workDirectory, name);
      workDirectory = null;
      await rotateLocal(CONFIG.retention);
      storedAt = keptLocally;
    }

    STATE.lastBackup = {
      at: startedIso,
      ok: true,
      message: `Copia completada: ${storedAt}`,
      backup: name,
      trigger,
    };
    log(`Copia completada: ${storedAt}`);
  } catch (error) {
    STATE.lastBackup = {
      at: startedIso,
      ok: false,
      message: error.message || String(error),
      backup: null,
      trigger,
    };
    log(`ERROR en la copia: ${error.message || error}`);
  } finally {
    if (workDirectory) {
      await fsp.rm(workDirectory, { recursive: true, force: true }).catch(() => {});
    }
    STATE.running = null;
    STATE.progress = "";
    saveState();
  }
}

async function restoreDatabaseFromDump(dumpPath, db, temporaryPrefix) {
  const temporary = `/tmp/${temporaryPrefix}-${process.pid}-${Date.now()}.dump`;
  await fsp.copyFile(dumpPath, temporary);
  await fsp.chmod(temporary, 0o600);
  await run("chown", ["postgres:postgres", temporary]);
  try {
    await run(
      "runuser",
      [
        "-u",
        "postgres",
        "--",
        "pg_restore",
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
        `--role=${db.user}`,
        "-d",
        db.name,
        temporary,
      ],
      { timeout: 15 * 60 * 1000 },
    );
  } finally {
    await fsp.rm(temporary, { force: true }).catch(() => {});
  }
}

async function runRestore(backupName) {
  if (STATE.running) return;
  STATE.running = "restore";
  STATE.progress = "Descargando la copia…";
  saveState();
  const startedIso = new Date().toISOString();
  let workDirectory = null;
  let serviceStopped = false;
  let uploadsMoved = false;
  let oldUploadsDir = null;
  let dbInfo = null;
  let safetyDump = null;
  let dbTouched = false;

  try {
    await fsp.mkdir(WORK_DIR, { recursive: true, mode: 0o700 });
    workDirectory = await fsp.mkdtemp(path.join(WORK_DIR, "restore-"));
    log(`Iniciando restauración de ${backupName} desde ${sched.storageLabel(CONFIG)}`);
    await downloadBackup(CONFIG.destination, backupName, workDirectory);
    STATE.progress = "Verificando la copia…";
    saveState();
    await verifyChecksums(workDirectory);
    await run("tar", ["-tzf", path.join(workDirectory, "uploads.tar.gz")]);

    dbInfo = databaseInfo();
    STATE.progress = "Guardando una copia de seguridad previa…";
    saveState();
    safetyDump = path.join(workDirectory, "pre-restore.dump");
    await run(
      "pg_dump",
      [
        `--host=${dbInfo.host}`,
        `--port=${dbInfo.port}`,
        `--username=${dbInfo.user}`,
        `--dbname=${dbInfo.name}`,
        "--format=custom",
        "--compress=6",
        "--no-owner",
        "--no-privileges",
        `--file=${safetyDump}`,
      ],
      {
        env: { ...process.env, PGPASSWORD: dbInfo.password, PGCONNECT_TIMEOUT: "15" },
        timeout: 15 * 60 * 1000,
      },
    );

    STATE.progress = "Deteniendo la aplicación…";
    saveState();
    await run("systemctl", ["stop", SERVICE_NAME]);
    serviceStopped = true;
    await sleep(1500);

    STATE.progress = "Restaurando la base de datos…";
    saveState();
    dbTouched = true;
    await restoreDatabaseFromDump(
      path.join(workDirectory, "database.dump"),
      dbInfo,
      "room-rental-restore",
    );

    STATE.progress = "Aplicando migraciones…";
    saveState();
    await run(
      "runuser",
      [
        "-u",
        "roomrental",
        "--",
        "env",
        "HOME=/var/www/room-rental",
        "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "bash",
        "-c",
        "cd /var/www/room-rental && npx prisma migrate deploy",
      ],
      { timeout: 10 * 60 * 1000 },
    );

    STATE.progress = "Restaurando las fotos subidas…";
    saveState();
    const uploadsParent = path.join(APP_DIR, "storage");
    await fsp.mkdir(uploadsParent, { recursive: true });
    if (fs.existsSync(UPLOADS_DIR)) {
      oldUploadsDir = path.join(
        uploadsParent,
        `uploads.antes-restaurar-${formatLocalTimestamp(new Date())}`,
      );
      await fsp.rename(UPLOADS_DIR, oldUploadsDir);
      uploadsMoved = true;
    }
    await run(
      "tar",
      ["-xzf", path.join(workDirectory, "uploads.tar.gz"), "-C", uploadsParent],
      { timeout: 30 * 60 * 1000 },
    );
    await run("chown", ["-R", "roomrental:roomrental", UPLOADS_DIR]);
    await fsp.chmod(UPLOADS_DIR, 0o750);

    STATE.progress = "Arrancando la aplicación…";
    saveState();
    await run("systemctl", ["start", SERVICE_NAME]);
    serviceStopped = false;
    await waitForHealth(90000);

    STATE.lastRestore = {
      at: startedIso,
      ok: true,
      message: `Copia ${backupName} restaurada correctamente.${
        oldUploadsDir ? ` Las fotos anteriores se conservan en ${oldUploadsDir}.` : ""
      }`,
      backup: backupName,
    };
    log(`Restauración completada: ${backupName}`);
  } catch (error) {
    log(`ERROR en la restauración: ${error.message || error}`);
    if (uploadsMoved && oldUploadsDir) {
      try {
        await fsp.rm(UPLOADS_DIR, { recursive: true, force: true });
        await fsp.rename(oldUploadsDir, UPLOADS_DIR);
        log("Se han recuperado las fotos anteriores a la restauración.");
      } catch (rollbackError) {
        log(`No se pudieron recuperar las fotos anteriores: ${rollbackError.message}`);
      }
    }
    if (dbTouched && dbInfo && safetyDump) {
      try {
        if (!serviceStopped) {
          await run("systemctl", ["stop", SERVICE_NAME]);
          serviceStopped = true;
        }
        await restoreDatabaseFromDump(safetyDump, dbInfo, "room-rental-rollback");
        log("Se ha revertido la base de datos al estado previo a la restauración.");
      } catch (rollbackError) {
        log(`No se pudo revertir la base de datos: ${rollbackError.message}`);
      }
    }
    if (serviceStopped) {
      try {
        await run("systemctl", ["start", SERVICE_NAME]);
        await waitForHealth(45000);
      } catch (startError) {
        log(`No se pudo arrancar la aplicación: ${startError.message}`);
      }
    }
    STATE.lastRestore = {
      at: startedIso,
      ok: false,
      message: `No se pudo restaurar ${backupName}: ${error.message || error}`,
      backup: backupName,
    };
  } finally {
    if (workDirectory) {
      await fsp.rm(workDirectory, { recursive: true, force: true }).catch(() => {});
    }
    STATE.running = null;
    STATE.progress = "";
    saveState();
  }
}

async function checkSchedule() {
  if (STATE.running) return;
  if (!CONFIG.schedule.enabled) return;
  const now = new Date();
  const parts = sched.partsInTimeZone(now);
  if (!sched.matchesDay(parts, CONFIG.schedule)) return;
  const [hour, minute] = CONFIG.schedule.time.split(":").map(Number);
  if (parts.hour * 60 + parts.minute < hour * 60 + minute) return;
  const key = sched.periodKey(parts, CONFIG.schedule.frequency);
  if (STATE.lastScheduledKey === key) return;
  STATE.lastScheduledKey = key;
  saveState();
  log(`Copia programada iniciada (${CONFIG.schedule.frequency} ${CONFIG.schedule.time}).`);
  await runBackup("programada");
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(body);
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("La petición es demasiado grande."), { status: 413 }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("El cuerpo de la petición no es JSON válido."), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function authorized(request) {
  const header = request.headers.authorization || "";
  const expected = `Bearer ${TOKEN}`;
  const receivedBuffer = Buffer.from(header);
  const expectedBuffer = Buffer.from(expected);
  return (
    receivedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(receivedBuffer, expectedBuffer)
  );
}

async function handleRequest(request, response) {
  const url = new URL(request.url || "/", `http://${AGENT_HOST}:${AGENT_PORT}`);
  if (request.method === "GET" && url.pathname === "/health") {
    sendJson(response, 200, { ok: true, service: "room-rental-backup-agent" });
    return;
  }
  if (!authorized(request)) {
    sendJson(response, 401, { error: "No autorizado." });
    return;
  }
  if (request.method === "GET" && url.pathname === "/status") {
    sendJson(response, 200, publicStatus());
    return;
  }
  if (request.method === "GET" && url.pathname === "/backups") {
    try {
      const result = await listBackups();
      sendJson(response, 200, { backups: result.backups, source: result.source });
    } catch (error) {
      sendJson(response, 200, {
        backups: [],
        error: `No se pudieron listar las copias: ${error.message || error}`,
      });
    }
    return;
  }
  if (request.method === "PUT" && url.pathname === "/config") {
    if (STATE.running) {
      sendJson(response, 409, { error: "Espera a que termine la operación en curso antes de cambiar la configuración." });
      return;
    }
    const body = await readJsonBody(request);
    CONFIG = sched.validateConfig(body, CONFIG);
    saveConfig();
    adjustScheduleKey();
    saveState();
    log("Configuración de copias actualizada.");
    sendJson(response, 200, publicStatus());
    return;
  }
  if (request.method === "POST" && url.pathname === "/test") {
    const body = await readJsonBody(request);
    let candidate;
    try {
      candidate = sched.validateConfig(body, CONFIG);
    } catch (error) {
      sendJson(response, 400, { error: error.message });
      return;
    }
    try {
      const message = await testDestination(candidate);
      sendJson(response, 200, { ok: true, message });
    } catch (error) {
      sendJson(response, 422, { error: `No se pudo conectar con el destino: ${error.message || error}` });
    }
    return;
  }
  if (request.method === "POST" && url.pathname === "/run") {
    if (STATE.running) {
      sendJson(response, 409, { error: "Ya hay una operación en curso. Espera a que termine." });
      return;
    }
    void runBackup("manual");
    sendJson(response, 202, { ok: true });
    return;
  }
  if (request.method === "POST" && url.pathname === "/restore") {
    const body = await readJsonBody(request);
    if (typeof body.backup !== "string" || !BACKUP_NAME_RE.test(body.backup)) {
      sendJson(response, 400, { error: "El nombre de la copia no es válido." });
      return;
    }
    if (STATE.running) {
      sendJson(response, 409, { error: "Ya hay una operación en curso. Espera a que termine." });
      return;
    }
    void runRestore(body.backup);
    sendJson(response, 202, { ok: true });
    return;
  }
  sendJson(response, 404, { error: "No encontrado." });
}

async function main() {
  fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(WORK_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(LOCAL_BACKUPS_DIR, { recursive: true, mode: 0o700 });

  TOKEN = process.env.BACKUP_AGENT_TOKEN || "";
  if (!TOKEN) {
    try {
      TOKEN = fs.readFileSync(TOKEN_FILE, "utf8").trim();
    } catch {
      TOKEN = "";
    }
  }
  if (!TOKEN) {
    throw new Error(`No hay token del agente. Crea ${TOKEN_FILE} o define BACKUP_AGENT_TOKEN.`);
  }

  loadConfig();
  loadState();
  saveState();
  log(`Agente iniciado en ${AGENT_HOST}:${AGENT_PORT}. Destino: ${sched.storageLabel(CONFIG)}.`);

  server = http.createServer((request, response) => {
    handleRequest(request, response).catch((error) => {
      log(`Error atendiendo ${request.method} ${request.url}: ${error.message || error}`);
      if (!response.headersSent) {
        sendJson(response, error.status || 500, { error: error.message || "Error interno." });
      } else {
        response.end();
      }
    });
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(AGENT_PORT, AGENT_HOST, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  scheduleTimer = setInterval(() => {
    checkSchedule().catch((error) => log(`Error en la planificación: ${error.message || error}`));
  }, 15000);
  checkSchedule().catch((error) => log(`Error en la planificación: ${error.message || error}`));

  const shutdown = (signal) => {
    log(`Recibida señal ${signal}; cerrando el agente.`);
    if (scheduleTimer) clearInterval(scheduleTimer);
    const finish = () => {
      if (server) server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 3000).unref();
    };
    if (STATE.running) {
      const wait = setInterval(() => {
        if (!STATE.running) {
          clearInterval(wait);
          finish();
        }
      }, 1000);
      setTimeout(() => {
        clearInterval(wait);
        finish();
      }, 120000).unref();
    } else {
      finish();
    }
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`room-rental-backup-agent: ERROR: ${error.message || error}`);
    process.exit(1);
  });
}

module.exports = {
  databaseInfo,
  readAppEnv,
  verifyChecksums,
  runBackup,
  runRestore,
  checkSchedule,
  listBackups,
};
