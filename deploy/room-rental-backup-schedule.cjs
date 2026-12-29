"use strict";

const TIMEZONE = process.env.BACKUP_TIMEZONE || "Europe/Madrid";
const FREQUENCIES = ["daily", "weekly", "monthly"];

const DEFAULT_SCHEDULE = {
  enabled: true,
  frequency: "daily",
  time: "03:30",
  weekday: 1,
  day_of_month: 1,
};

const DEFAULT_DESTINATION = {
  host: "",
  port: 22,
  user: "",
  password: "",
  remote_dir: "",
};

const DEFAULT_CONFIG = {
  schedule: DEFAULT_SCHEDULE,
  retention: 30,
  destination: DEFAULT_DESTINATION,
};

class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function defaultConfig() {
  return clone(DEFAULT_CONFIG);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const formatters = new Map();

function getFormatter(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat("en-GB", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }),
    );
  }
  return formatters.get(timeZone);
}

function partsInTimeZone(date, timeZone = TIMEZONE) {
  const parts = {};
  for (const part of getFormatter(timeZone).formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    isoWeekday: isoWeekday(year, month, day),
  };
}

function isoWeekday(year, month, day) {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return ((weekday + 6) % 7) + 1;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function localDateTimeToUtc(year, month, day, hour, minute, timeZone = TIMEZONE) {
  const target = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let timestamp = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = partsInTimeZone(new Date(timestamp), timeZone);
    const actual = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      0,
    );
    const difference = target - actual;
    if (difference === 0) break;
    timestamp += difference;
  }
  return timestamp;
}

function matchesDay(date, schedule) {
  const year = date.year;
  const month = date.month;
  const day = date.day;
  if (schedule.frequency === "daily") return true;
  if (schedule.frequency === "weekly") return isoWeekday(year, month, day) === schedule.weekday;
  if (schedule.frequency === "monthly") {
    return day === Math.min(schedule.day_of_month, daysInMonth(year, month));
  }
  return false;
}

function periodKey(parts, frequency) {
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  if (frequency === "monthly") return `${parts.year}-${month}`;
  return `${parts.year}-${month}-${day}`;
}

function nextRunAt(config, now = new Date()) {
  const schedule = config.schedule;
  if (!schedule.enabled) return null;
  const parts = partsInTimeZone(now);
  const [hour, minute] = schedule.time.split(":").map(Number);
  const start = Date.UTC(parts.year, parts.month - 1, parts.day);
  for (let offset = 0; offset <= 400; offset += 1) {
    const candidateDate = new Date(start + offset * 86400000);
    const date = {
      year: candidateDate.getUTCFullYear(),
      month: candidateDate.getUTCMonth() + 1,
      day: candidateDate.getUTCDate(),
    };
    if (!matchesDay(date, schedule)) continue;
    const timestamp = localDateTimeToUtc(date.year, date.month, date.day, hour, minute);
    if (timestamp > now.getTime()) return timestamp;
  }
  return null;
}

function normalizeDestination(raw, base) {
  const rawDestination = isPlainObject(raw) ? raw : {};
  const baseDestination = isPlainObject(base) ? base : DEFAULT_DESTINATION;

  let host = baseDestination.host || "";
  if (rawDestination.host !== undefined) {
    if (typeof rawDestination.host !== "string") throw new ConfigError("El servidor de destino no es válido.");
    host = rawDestination.host.trim();
  }
  if (host.length > 255) throw new ConfigError("El servidor de destino no puede superar los 255 caracteres.");
  if (host && !/^[A-Za-z0-9._:\-\[\]]+$/.test(host)) {
    throw new ConfigError("El servidor de destino debe ser un nombre o una dirección IP válidos.");
  }

  let port = baseDestination.port || 22;
  if (rawDestination.port !== undefined && rawDestination.port !== "") {
    port = Number(rawDestination.port);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError("El puerto SSH debe ser un número entre 1 y 65535.");
  }

  if (!host) {
    return { host: "", port: 22, user: "", password: "", remote_dir: "" };
  }

  let user = baseDestination.user || "";
  if (rawDestination.user !== undefined) {
    if (typeof rawDestination.user !== "string") throw new ConfigError("El usuario SSH no es válido.");
    user = rawDestination.user.trim();
  }
  if (!user) throw new ConfigError("Indica el usuario SSH del destino.");
  if (user.length > 128 || /\s/.test(user)) throw new ConfigError("El usuario SSH no es válido.");

  let remoteDir = baseDestination.remote_dir || "";
  if (rawDestination.remote_dir !== undefined) {
    if (typeof rawDestination.remote_dir !== "string") throw new ConfigError("La carpeta remota no es válida.");
    remoteDir = rawDestination.remote_dir.trim();
  }
  if (!remoteDir) throw new ConfigError("Indica la carpeta remota donde guardar las copias.");
  if (!remoteDir.startsWith("/")) {
    throw new ConfigError("La carpeta remota debe ser una ruta absoluta que empiece por «/».");
  }
  if (remoteDir.length > 500) throw new ConfigError("La carpeta remota no puede superar los 500 caracteres.");
  if (remoteDir.split("/").includes("..")) throw new ConfigError("La carpeta remota no puede contener «..».");
  if (remoteDir === "/") throw new ConfigError("La carpeta remota no puede ser la raíz «/».");
  remoteDir = remoteDir.replace(/\/+$/, "");
  if (!remoteDir) throw new ConfigError("La carpeta remota no es válida.");

  let password = baseDestination.password || "";
  if (rawDestination.password !== undefined && rawDestination.password !== "") {
    if (typeof rawDestination.password !== "string") throw new ConfigError("La contraseña SSH no es válida.");
    password = rawDestination.password;
  }
  if (password.length > 1024) throw new ConfigError("La contraseña SSH es demasiado larga.");
  if (!password) throw new ConfigError("Indica la contraseña SSH del destino.");

  return { host, port, user, password, remote_dir: remoteDir };
}

function validateConfig(raw, existing) {
  const base = existing && existing.schedule ? existing : defaultConfig();
  if (!isPlainObject(raw)) throw new ConfigError("Los datos de configuración no son válidos.");

  const rawSchedule = isPlainObject(raw.schedule) ? raw.schedule : {};
  const baseSchedule = base.schedule || DEFAULT_SCHEDULE;

  const enabled =
    rawSchedule.enabled !== undefined ? rawSchedule.enabled : baseSchedule.enabled;
  if (typeof enabled !== "boolean") throw new ConfigError("El indicador de copias automáticas no es válido.");

  let frequency = baseSchedule.frequency;
  if (rawSchedule.frequency !== undefined) frequency = rawSchedule.frequency;
  if (!FREQUENCIES.includes(frequency)) throw new ConfigError("La frecuencia debe ser diaria, semanal o mensual.");

  let time = baseSchedule.time;
  if (rawSchedule.time !== undefined) {
    if (typeof rawSchedule.time !== "string") throw new ConfigError("La hora no es válida.");
    time = rawSchedule.time.trim();
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new ConfigError("La hora debe tener el formato HH:MM.");

  let weekday = baseSchedule.weekday;
  if (rawSchedule.weekday !== undefined) weekday = Number(rawSchedule.weekday);
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
    throw new ConfigError("El día de la semana debe estar entre lunes (1) y domingo (7).");
  }

  let dayOfMonth = baseSchedule.day_of_month;
  if (rawSchedule.day_of_month !== undefined) dayOfMonth = Number(rawSchedule.day_of_month);
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
    throw new ConfigError("El día del mes debe estar entre 1 y 31.");
  }

  let retention = base.retention;
  if (raw.retention !== undefined) retention = Number(raw.retention);
  if (!Number.isInteger(retention) || retention < 1 || retention > 365) {
    throw new ConfigError("El número de copias a conservar debe estar entre 1 y 365.");
  }

  const destination = normalizeDestination(raw.destination, base.destination);

  return {
    schedule: { enabled, frequency, time, weekday, day_of_month: dayOfMonth },
    retention,
    destination,
  };
}

function publicConfig(config) {
  return {
    schedule: { ...config.schedule },
    retention: config.retention,
    destination: {
      host: config.destination.host,
      port: config.destination.port,
      user: config.destination.user,
      remote_dir: config.destination.remote_dir,
      password_set: Boolean(config.destination.password),
    },
  };
}

function storageLabel(config) {
  const destination = config.destination;
  if (destination.host) {
    return `${destination.user}@${destination.host}:${destination.remote_dir}`;
  }
  return "/var/backups/room-rental (local)";
}

module.exports = {
  TIMEZONE,
  FREQUENCIES,
  DEFAULT_CONFIG,
  ConfigError,
  defaultConfig,
  partsInTimeZone,
  isoWeekday,
  daysInMonth,
  localDateTimeToUtc,
  matchesDay,
  periodKey,
  nextRunAt,
  validateConfig,
  publicConfig,
  storageLabel,
};
