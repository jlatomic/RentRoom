#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/room-rental"
ENV_FILE="${APP_DIR}/.env"
UPLOADS_DIR="${APP_DIR}/storage/uploads"
BACKUP_DIR="/var/backups/room-rental"
RETENTION_DAYS=30
NODE_BIN="/usr/bin/node"
LOCK_FILE="/run/lock/room-rental-backup.lock"

if [[ -f /etc/default/room-rental-backup ]]; then
  # shellcheck disable=SC1091
  . /etc/default/room-rental-backup
fi

log() { printf 'room-rental-backup: %s\n' "$*"; }
die() { printf 'room-rental-backup: ERROR: %s\n' "$*" >&2; exit 1; }

[[ "$(id -u)" -eq 0 ]] || die "Ejecuta este script como root"
command -v pg_dump >/dev/null || die "pg_dump no esta instalado (paquete postgresql-client)"
command -v pg_restore >/dev/null || die "pg_restore no esta instalado (paquete postgresql-client)"
command -v tar >/dev/null || die "tar no esta instalado"
command -v sha256sum >/dev/null || die "sha256sum no esta instalado"
command -v flock >/dev/null || die "flock no esta instalado (util-linux)"
[[ -x "$NODE_BIN" ]] || die "Node.js no esta en $NODE_BIN"
[[ -f "$ENV_FILE" ]] || die "No existe $ENV_FILE"
[[ -d "$UPLOADS_DIR" ]] || die "No existe $UPLOADS_DIR"
[[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || die "RETENTION_DAYS no es un numero valido: $RETENTION_DAYS"
[[ "$RETENTION_DAYS" -ge 1 ]] || die "RETENTION_DAYS debe ser al menos 1"

install -d -m 700 "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

exec 9>"$LOCK_FILE"
flock -n 9 || die "Ya hay otra copia de seguridad en curso"

umask 077
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
NAME="room-rental-${TIMESTAMP}"
WORK_DIR="$(mktemp -d "${BACKUP_DIR}/.tmp-${TIMESTAMP}.XXXXXX")"
cleanup() { rm -rf -- "$WORK_DIR"; }
trap cleanup EXIT

DB_VARS="$("$NODE_BIN" - "$ENV_FILE" <<'NODE'
const fs = require("fs");
const text = fs.readFileSync(process.argv[2], "utf8");
const line = text.split(/\r?\n/).find((entry) => /^\s*DATABASE_URL\s*=/.test(entry));
if (!line) process.exit(2);
let value = line.slice(line.indexOf("=") + 1).trim();
if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
  value = value.slice(1, -1);
}
let url;
try {
  url = new URL(value);
} catch {
  process.exit(3);
}
if (!/^postgres(ql)?:$/.test(url.protocol)) process.exit(4);
const decode = (input) => {
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
};
const quote = (input) => "'" + String(input).replace(/'/g, "'\\''") + "'";
const lines = [
  "DB_HOST=" + quote(decode(url.hostname) || "localhost"),
  "DB_PORT=" + quote(url.port || "5432"),
  "DB_USER=" + quote(decode(url.username)),
  "DB_PASSWORD=" + quote(decode(url.password)),
  "DB_NAME=" + quote(decode(url.pathname.replace(/^\//, ""))),
];
process.stdout.write(lines.join("\n") + "\n");
NODE
)" || die "No se pudo leer DATABASE_URL de $ENV_FILE"
eval "$DB_VARS"
[[ -n "$DB_USER" && -n "$DB_NAME" ]] || die "DATABASE_URL no contiene usuario o base de datos"
[[ "$DB_PORT" =~ ^[0-9]+$ ]] || die "El puerto de PostgreSQL no es valido"

log "Volcando la base de datos ${DB_NAME} con pg_dump"
PGPASSWORD="$DB_PASSWORD" PGCONNECT_TIMEOUT=15 pg_dump \
  --host="$DB_HOST" --port="$DB_PORT" --username="$DB_USER" --dbname="$DB_NAME" \
  --format=custom --compress=6 --no-owner --no-privileges \
  --file="${WORK_DIR}/database.dump"

log "Comprobando el volcado con pg_restore --list"
pg_restore --list "${WORK_DIR}/database.dump" >/dev/null || die "El volcado de la base de datos no es valido"
table_count="$(pg_restore --list "${WORK_DIR}/database.dump" | grep -c ' TABLE ' || true)"
[[ "$table_count" -gt 0 ]] || die "El volcado no contiene tablas"
log "Volcado valido: ${table_count} tablas"

log "Empaquetando las fotos subidas"
tar -czf "${WORK_DIR}/uploads.tar.gz" -C "${APP_DIR}/storage" uploads
tar -tzf "${WORK_DIR}/uploads.tar.gz" >/dev/null || die "El archivo de fotos no es valido"

DB_SHA="$(sha256sum "${WORK_DIR}/database.dump" | awk '{print $1}')"
UPLOADS_SHA="$(sha256sum "${WORK_DIR}/uploads.tar.gz" | awk '{print $1}')"
DB_BYTES="$(stat -c %s "${WORK_DIR}/database.dump")"
UPLOADS_BYTES="$(stat -c %s "${WORK_DIR}/uploads.tar.gz")"
UPLOADED_FILES="$(find "$UPLOADS_DIR" -type f | wc -l | tr -d ' ')"
CREATED_AT="$(date -Iseconds)"
HOST_NAME="$(hostname)"
PG_DUMP_VERSION="$(pg_dump --version | head -n 1)"

cat > "${WORK_DIR}/manifest.json" <<EOF
{
  "created_at": "${CREATED_AT}",
  "hostname": "${HOST_NAME}",
  "database": "${DB_NAME}",
  "pg_dump_version": "${PG_DUMP_VERSION}",
  "files": {
    "database.dump": { "sha256": "${DB_SHA}", "bytes": ${DB_BYTES} },
    "uploads.tar.gz": { "sha256": "${UPLOADS_SHA}", "bytes": ${UPLOADS_BYTES} }
  },
  "uploaded_files": ${UPLOADED_FILES}
}
EOF

(
  cd "$WORK_DIR"
  sha256sum database.dump uploads.tar.gz manifest.json > SHA256SUMS
)

chmod 600 "${WORK_DIR}/database.dump" "${WORK_DIR}/uploads.tar.gz" "${WORK_DIR}/manifest.json" "${WORK_DIR}/SHA256SUMS"
chmod 700 "$WORK_DIR"
mv "$WORK_DIR" "${BACKUP_DIR}/${NAME}"
trap - EXIT
BACKUP_PATH="${BACKUP_DIR}/${NAME}"

log "Aplicando retencion de ${RETENTION_DAYS} dias"
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name 'room-rental-*' -mtime +"$RETENTION_DAYS" -print0 |
  while IFS= read -r -d '' old; do
    rm -rf -- "$old"
    log "Eliminada copia antigua: $(basename "$old")"
  done
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '.tmp-*' -mtime +1 -exec rm -rf -- {} +

SIZE="$(du -sh "$BACKUP_PATH" | awk '{print $1}')"
COUNT="$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name 'room-rental-*' | wc -l | tr -d ' ')"
log "Copia completada: ${BACKUP_PATH} (${SIZE}); copias disponibles: ${COUNT}"
