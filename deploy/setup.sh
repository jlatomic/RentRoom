#!/usr/bin/env bash
# Instalacion / actualizacion idempotente de la aplicacion en Ubuntu 24.
# Uso:  sudo bash deploy/setup.sh [URL_DEL_REPO_GIT]
set -euo pipefail

APP_DIR="/var/www/room-rental"
APP_USER="roomrental"
APP_PORT=3005
APP_PATH="/pisos"
SERVICE_NAME="room-rental"
NGINX_SITE_NAME="room-rental.conf"
TLS_DIR="/etc/ssl/tailscale"
NGINX_SNIPPET_DIR="/etc/nginx/snippets"
NGINX_LOCATIONS="${NGINX_SNIPPET_DIR}/room-rental-locations.conf"
NPM_CACHE="/var/cache/room-rental/npm"
REPO_URL="${1:-}"
NODE_BIN="/usr/bin/node"

log() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

if [[ "${PISOS_SETUP_REEXEC:-0}" != "1" && -f "${BASH_SOURCE[0]}" ]]; then
  SELF_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
  if [[ "$SELF_PATH" == "$APP_DIR/"* ]]; then
    SELF_COPY="$(mktemp /tmp/pisos-setup.XXXXXX)"
    cp "$SELF_PATH" "$SELF_COPY"
    chmod 700 "$SELF_COPY"
    PISOS_SETUP_REEXEC=1 PISOS_SETUP_TMP="$SELF_COPY" exec bash "$SELF_COPY" "$@"
  fi
fi
if [[ "${PISOS_SETUP_REEXEC:-0}" == "1" && -n "${PISOS_SETUP_TMP:-}" ]]; then
  trap 'rm -f "$PISOS_SETUP_TMP"' EXIT
fi

[[ "$(id -u)" -eq 0 ]] || die "Ejecuta este script como root: sudo bash deploy/setup.sh"
command -v systemctl >/dev/null || die "systemd no esta disponible"
command -v runuser >/dev/null || die "No se encuentra runuser (util-linux)"
command -v ss >/dev/null || die "No se encuentra ss (iproute2)"
command -v git >/dev/null || die "git no esta instalado: sudo apt install -y git"
command -v curl >/dev/null || die "curl no esta instalado: sudo apt install -y curl"
command -v openssl >/dev/null || die "openssl no esta instalado: sudo apt install -y openssl"
command -v psql >/dev/null || die "PostgreSQL no esta instalado: sudo apt install -y postgresql"
command -v pg_dump >/dev/null || die "pg_dump no esta instalado: sudo apt install -y postgresql-client"
command -v pg_restore >/dev/null || die "pg_restore no esta instalado: sudo apt install -y postgresql-client"
command -v nginx >/dev/null || die "NGINX no esta instalado: sudo apt install -y nginx"
command -v tailscale >/dev/null || die "Tailscale no esta instalado"
command -v npm >/dev/null || die "npm no esta instalado"
command -v npx >/dev/null || die "npx no esta instalado"
[[ -x "$NODE_BIN" ]] || die "Node.js no esta en $NODE_BIN (lo usa room-rental.service)"
"$NODE_BIN" -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a<20 || (a===20 && b<19)) process.exit(1);' \
  || die "Se requiere Node.js 20.19 o superior en $NODE_BIN"
systemctl is-active --quiet postgresql || die "El servicio postgresql no esta activo: systemctl status postgresql"
tailscale status >/dev/null 2>&1 || die "Tailscale no esta conectado: tailscale status"

if systemctl is-active --quiet "$SERVICE_NAME"; then
  echo "El servicio $SERVICE_NAME ya esta en ejecucion (actualizacion)."
elif ss -tlnp | grep -q ":$APP_PORT "; then
  die "El puerto $APP_PORT ya esta en uso por otra aplicacion: ss -tlnp | grep ':$APP_PORT '"
fi
if ss -tlnpH | awk '$4 ~ /:(80|443)$/' | grep -vq 'nginx'; then
  die "Los puertos 80/443 estan en uso por un proceso distinto de NGINX. Desactivalo (por ejemplo, Caddy) antes de continuar: ss -tlnp | grep -E ':(80|443) '"
fi

log "Creando el usuario del sistema $APP_USER"
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
fi

log "Descargando el codigo en $APP_DIR"
if [[ -d "$APP_DIR/.git" ]]; then
  git -c safe.directory="$APP_DIR" -C "$APP_DIR" pull --ff-only
else
  [[ -n "$REPO_URL" ]] || die "Indica la URL del repositorio: sudo bash deploy/setup.sh https://...git"
  mkdir -p /var/www
  if [[ -d "$APP_DIR" ]]; then
    mv "$APP_DIR" "${APP_DIR}.bak.$(date +%Y%m%d%H%M%S)"
  fi
  git clone "$REPO_URL" "$APP_DIR"
fi

log "Preparando $APP_DIR/.env"
ENV_FILE="$APP_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  umask 077
  DB_PASSWORD_NEW="$(openssl rand -hex 24)"
  cat > "$ENV_FILE" <<EOF
DATABASE_URL="postgresql://roomrental_user:${DB_PASSWORD_NEW}@localhost:5432/roomrental"
JWT_SECRET="$(openssl rand -base64 48 | tr -d '\n')"
ADMIN_EMAIL="admin@example.com"
ADMIN_PASSWORD="$(openssl rand -base64 24 | tr -d '\n')"
EOF
  umask 022
  echo "Se ha creado .env con contrasenas aleatorias."
fi
chown "$APP_USER:$APP_USER" "$ENV_FILE"
chmod 600 "$ENV_FILE"

log "Preparando el token del agente de copias de seguridad"
BACKUP_CONFIG_DIR="/etc/room-rental-backup"
BACKUP_STATE_DIR="/var/lib/room-rental-backup"
BACKUP_DIR="/var/backups/room-rental"
install -d -m 700 -o root -g root "$BACKUP_CONFIG_DIR" "$BACKUP_STATE_DIR" "$BACKUP_DIR"
if [[ ! -s "$BACKUP_CONFIG_DIR/token" ]]; then
  umask 077
  openssl rand -hex 32 > "$BACKUP_CONFIG_DIR/token"
  umask 022
fi
chmod 600 "$BACKUP_CONFIG_DIR/token"
BACKUP_AGENT_TOKEN_VALUE="$(cat "$BACKUP_CONFIG_DIR/token")"
if grep -q '^BACKUP_AGENT_TOKEN=' "$ENV_FILE"; then
  sed -i "s|^BACKUP_AGENT_TOKEN=.*|BACKUP_AGENT_TOKEN=\"${BACKUP_AGENT_TOKEN_VALUE}\"|" "$ENV_FILE"
else
  printf '\nBACKUP_AGENT_TOKEN="%s"\n' "$BACKUP_AGENT_TOKEN_VALUE" >> "$ENV_FILE"
fi
chown "$APP_USER:$APP_USER" "$ENV_FILE"
chmod 600 "$ENV_FILE"

DATABASE_URL_VALUE="$("$NODE_BIN" - "$ENV_FILE" <<'NODE'
const fs = require("fs");
const text = fs.readFileSync(process.argv[2], "utf8");
const line = text.split(/\r?\n/).find((entry) => /^\s*DATABASE_URL\s*=/.test(entry));
if (!line) process.exit(2);
let value = line.slice(line.indexOf("=") + 1).trim();
if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
  value = value.slice(1, -1);
}
process.stdout.write(value);
NODE
)" || die "No se pudo leer DATABASE_URL de $ENV_FILE"

DB_VARS="$("$NODE_BIN" - "$DATABASE_URL_VALUE" <<'NODE'
const decode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};
const quote = (value) => "'" + String(value).replace(/'/g, "'\\''") + "'";
let url;
try {
  url = new URL(process.argv[2]);
} catch {
  process.exit(2);
}
if (!/^postgres(ql)?:$/.test(url.protocol)) process.exit(3);
const lines = [
  "DB_USER=" + quote(decode(url.username)),
  "DB_PASSWORD=" + quote(decode(url.password)),
  "DB_NAME=" + quote(decode(url.pathname.replace(/^\//, ""))),
  "DB_HOST=" + quote(url.hostname),
  "DB_PORT=" + quote(url.port || "5432"),
];
process.stdout.write(lines.join("\n") + "\n");
NODE
)" || die "DATABASE_URL no es una URL de PostgreSQL valida"
eval "$DB_VARS"

[[ "$DB_USER" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "El usuario de PostgreSQL de DATABASE_URL no es valido"
[[ "$DB_NAME" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "El nombre de la base de datos de DATABASE_URL no es valido"
[[ "$DB_PORT" =~ ^[0-9]+$ ]] || die "El puerto de PostgreSQL de DATABASE_URL no es valido"
[[ -n "$DB_PASSWORD" ]] || die "DATABASE_URL no incluye contrasena para el usuario de PostgreSQL"
case "$DB_HOST" in
  localhost|127.0.0.1|::1|\[::1\]) ;;
  *) die "DATABASE_URL debe apuntar a PostgreSQL en localhost (encontrado: $DB_HOST)" ;;
esac

JWT_LINE="$(grep -E '^[[:space:]]*JWT_SECRET=' "$ENV_FILE" | tail -n 1 | tr -d '\r' || true)"
JWT_SECRET_VALUE="${JWT_LINE#*=}"
JWT_SECRET_VALUE="${JWT_SECRET_VALUE#\"}"
JWT_SECRET_VALUE="${JWT_SECRET_VALUE%\"}"
JWT_SECRET_VALUE="${JWT_SECRET_VALUE#\'}"
JWT_SECRET_VALUE="${JWT_SECRET_VALUE%\'}"
[[ "${#JWT_SECRET_VALUE}" -ge 32 ]] || die "JWT_SECRET debe tener al menos 32 caracteres en $ENV_FILE"

log "Creando el rol y la base de datos de PostgreSQL"
PW_SQL="${DB_PASSWORD//\'/\'\'}"
psql_admin() { runuser -u postgres -- psql -p "$DB_PORT" -v ON_ERROR_STOP=1 "$@"; }
if ! psql_admin -tAc "SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'" | grep -q 1; then
  psql_admin -c "CREATE ROLE \"${DB_USER}\" LOGIN NOCREATEDB PASSWORD '${PW_SQL}';"
else
  psql_admin -c "ALTER ROLE \"${DB_USER}\" WITH LOGIN NOCREATEDB PASSWORD '${PW_SQL}';"
fi
if ! psql_admin -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
  psql_admin -c "CREATE DATABASE \"${DB_NAME}\" OWNER \"${DB_USER}\" ENCODING 'UTF8' TEMPLATE template0;"
else
  echo "La base de datos ${DB_NAME} ya existe; se conserva."
fi

log "Ajustando propietario del codigo"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod 600 "$ENV_FILE"
install -d -o "$APP_USER" -g "$APP_USER" -m 750 "$NPM_CACHE"

run_as_app() {
  runuser -u "$APP_USER" -- env \
    HOME="$APP_DIR" \
    npm_config_cache="$NPM_CACHE" \
    NEXT_TELEMETRY_DISABLED=1 \
    PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
    bash -c 'cd "$1" && shift && exec "$@"' bash "$APP_DIR" "$@"
}

log "Instalando dependencias (npm ci)"
run_as_app npm ci --legacy-peer-deps --prefer-offline --no-audit --no-fund

log "Generando el cliente de Prisma"
run_as_app npx prisma generate

log "Aplicando migraciones"
run_as_app npx prisma migrate deploy

log "Cargando datos iniciales (seed)"
run_as_app npx prisma db seed

log "Compilando la aplicacion (next build)"
run_as_app npm run build
install -d -o "$APP_USER" -g "$APP_USER" -m 750 \
  "$APP_DIR/.next/cache" "$APP_DIR/.next/server" "$APP_DIR/storage/uploads"

log "Instalando y arrancando el servicio systemd"
install -m 644 "$APP_DIR/deploy/room-rental.service" "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
systemctl enable "$SERVICE_NAME"
systemctl restart "$SERVICE_NAME"

healthy=0
for _ in $(seq 1 20); do
  if curl --fail --silent --output /dev/null "http://127.0.0.1:${APP_PORT}${APP_PATH}"; then
    healthy=1
    break
  fi
  sleep 1
done
if [[ "$healthy" -ne 1 ]]; then
  systemctl --no-pager --lines=30 status "$SERVICE_NAME" || true
  die "La aplicacion no responde en 127.0.0.1:${APP_PORT}${APP_PATH}. Revisa: journalctl -u ${SERVICE_NAME} -n 50"
fi

log "Obteniendo el nombre de Tailscale"
TS_NAME="$(tailscale status --json 2>/dev/null | "$NODE_BIN" -e 'let d="";process.stdin.setEncoding("utf8");process.stdin.on("data",(c)=>{d+=c;});process.stdin.on("end",()=>{try{const j=JSON.parse(d);const n=j.Self&&j.Self.DNSName?String(j.Self.DNSName).replace(/\.$/,""):"";if(!n)process.exit(1);process.stdout.write(n);}catch(e){process.exit(1);}});')" || true
[[ -n "$TS_NAME" ]] || die "No se pudo obtener el nombre Tailscale. Revisa: tailscale status"
[[ "$TS_NAME" =~ ^[A-Za-z0-9.-]+$ ]] || die "El nombre Tailscale obtenido no es valido: $TS_NAME"

log "Preparando el certificado TLS de Tailscale"
TLS_CERT="${TLS_DIR}/${TS_NAME}.crt"
TLS_KEY="${TLS_DIR}/${TS_NAME}.key"
[[ -d "$TLS_DIR" ]] || install -d -m 700 "$TLS_DIR"
if [[ ! -s "$TLS_CERT" || ! -s "$TLS_KEY" ]] || ! openssl x509 -checkend 2592000 -noout -in "$TLS_CERT" >/dev/null 2>&1; then
  tailscale cert --cert-file "$TLS_CERT" --key-file "$TLS_KEY" "$TS_NAME"
  chmod 644 "$TLS_CERT"
  chmod 600 "$TLS_KEY"
else
  echo "El certificado existente sigue vigente."
fi

log "Configurando NGINX como proxy inverso en ${APP_PATH}"
install -d -m 755 "$NGINX_SNIPPET_DIR"
TMP_LOCATIONS="$(mktemp)"
sed -e "s|__APP_PORT__|${APP_PORT}|g" \
    "$APP_DIR/deploy/nginx-locations.conf.template" > "$TMP_LOCATIONS"
install -m 644 "$TMP_LOCATIONS" "$NGINX_LOCATIONS"
rm -f "$TMP_LOCATIONS"

mapfile -t NGINX_CANDIDATES < <(
  for candidate in /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf; do
    if [[ -f "$candidate" ]]; then
      readlink -f "$candidate"
    fi
  done | sort -u
)
NGINX_BACKUP_DIR="$(mktemp -d)"
NGINX_PATCH_RESULT="$("$NODE_BIN" "$APP_DIR/deploy/nginx-include.mjs" "$TS_NAME" "$NGINX_LOCATIONS" "$NGINX_BACKUP_DIR" "${NGINX_CANDIDATES[@]}")" \
  || { rm -rf "$NGINX_BACKUP_DIR"; die "No se pudo analizar la configuracion de NGINX"; }
if [[ -n "$NGINX_PATCH_RESULT" ]]; then
  printf '%s\n' "$NGINX_PATCH_RESULT"
fi

patched_count="$(printf '%s\n' "$NGINX_PATCH_RESULT" | awk -F '\t' '$1 == "patched" { count += 1 } END { print count + 0 }')"
already_count="$(printf '%s\n' "$NGINX_PATCH_RESULT" | awk -F '\t' '$1 == "already" { count += 1 } END { print count + 0 }')"
NGINX_STANDALONE_CREATED=0
NGINX_STANDALONE_BACKUP=""
NGINX_AVAILABLE=""
NGINX_ENABLED=""
if [[ $((patched_count + already_count)) -eq 0 ]]; then
  if [[ ${#NGINX_CANDIDATES[@]} -gt 0 ]] && grep -Fq "$TS_NAME" "${NGINX_CANDIDATES[@]}"; then
    rm -rf "$NGINX_BACKUP_DIR"
    die "El hostname ${TS_NAME} aparece en la configuracion de NGINX, pero no se encontro un server 443 reconocible. Anade manualmente 'include ${NGINX_LOCATIONS};' a ese server y vuelve a ejecutar."
  fi
  log "No hay un server NGINX para ${TS_NAME}; se crea uno propio"
  NGINX_AVAILABLE="/etc/nginx/sites-available/${NGINX_SITE_NAME}"
  NGINX_ENABLED="/etc/nginx/sites-enabled/${NGINX_SITE_NAME}"
  TMP_SERVER="$(mktemp)"
  sed -e "s|__TAILSCALE_HOSTNAME__|${TS_NAME}|g" \
      -e "s|__TLS_CERT__|${TLS_CERT}|g" \
      -e "s|__TLS_KEY__|${TLS_KEY}|g" \
      "$APP_DIR/deploy/nginx-server.conf.template" > "$TMP_SERVER"
  if [[ -f "$NGINX_AVAILABLE" ]]; then
    NGINX_STANDALONE_BACKUP="${NGINX_BACKUP_DIR}/room-rental.conf"
    cp -a "$NGINX_AVAILABLE" "$NGINX_STANDALONE_BACKUP"
  fi
  install -m 644 "$TMP_SERVER" "$NGINX_AVAILABLE"
  rm -f "$TMP_SERVER"
  ln -sfn "$NGINX_AVAILABLE" "$NGINX_ENABLED"
  NGINX_STANDALONE_CREATED=1
fi

if ! nginx -t; then
  while IFS=$'\t' read -r status file backup; do
    if [[ "$status" == "patched" ]]; then
      cp -a "$backup" "$file"
    fi
  done <<< "$NGINX_PATCH_RESULT"
  if [[ "$NGINX_STANDALONE_CREATED" -eq 1 ]]; then
    if [[ -n "$NGINX_STANDALONE_BACKUP" ]]; then
      mv "$NGINX_STANDALONE_BACKUP" "$NGINX_AVAILABLE"
    else
      rm -f "$NGINX_AVAILABLE" "$NGINX_ENABLED"
    fi
  fi
  nginx -t || true
  rm -rf "$NGINX_BACKUP_DIR"
  die "NGINX ha rechazado la configuracion. Se ha restaurado la anterior y no se ha recargado."
fi
rm -rf "$NGINX_BACKUP_DIR"
systemctl enable nginx >/dev/null 2>&1 || true
if systemctl is-active --quiet nginx; then
  systemctl reload nginx
else
  systemctl start nginx
fi

log "Instalando la renovacion automatica del certificado"
install -m 755 "$APP_DIR/deploy/room-rental-cert.sh" /usr/local/sbin/room-rental-cert
install -m 644 "$APP_DIR/deploy/room-rental-cert.service" /etc/systemd/system/room-rental-cert.service
install -m 644 "$APP_DIR/deploy/room-rental-cert.timer" /etc/systemd/system/room-rental-cert.timer
systemctl daemon-reload
systemctl enable --now room-rental-cert.timer

log "Instalando el agente de copias de seguridad"
if [[ ! -f "$BACKUP_CONFIG_DIR/config.json" ]]; then
  cat > "$BACKUP_CONFIG_DIR/config.json" <<'JSON'
{
  "schedule": {
    "enabled": true,
    "frequency": "daily",
    "time": "03:30",
    "weekday": 1,
    "day_of_month": 1
  },
  "retention": 30,
  "destination": {
    "host": "",
    "port": 22,
    "user": "",
    "password": "",
    "remote_dir": ""
  }
}
JSON
  chmod 600 "$BACKUP_CONFIG_DIR/config.json"
fi
chown root:root "$BACKUP_CONFIG_DIR/config.json"
install -m 755 "$APP_DIR/deploy/room-rental-backup-agent.cjs" /usr/local/sbin/room-rental-backup-agent.cjs
install -m 644 "$APP_DIR/deploy/room-rental-backup-schedule.cjs" /usr/local/sbin/room-rental-backup-schedule.cjs
install -m 644 "$APP_DIR/deploy/room-rental-backup-agent.service" /etc/systemd/system/room-rental-backup-agent.service
systemctl disable --now room-rental-backup.timer >/dev/null 2>&1 || true
rm -f /etc/systemd/system/room-rental-backup.timer /etc/systemd/system/room-rental-backup.service /usr/local/sbin/room-rental-backup
systemctl daemon-reload
systemctl enable room-rental-backup-agent.service
systemctl restart room-rental-backup-agent.service
agent_ready=0
for _ in $(seq 1 20); do
  if curl --fail --silent --output /dev/null "http://127.0.0.1:3010/health"; then
    agent_ready=1
    break
  fi
  sleep 1
done
if [[ "$agent_ready" -ne 1 ]]; then
  systemctl --no-pager --lines=30 status room-rental-backup-agent.service || true
  die "El agente de copias no responde en 127.0.0.1:3010. Revisa: journalctl -u room-rental-backup-agent -n 50"
fi

log "Despliegue completado"
echo "Aplicacion: https://${TS_NAME}${APP_PATH}"
echo "Servicio: systemctl status ${SERVICE_NAME}"
echo "Logs: journalctl -u ${SERVICE_NAME} -f"
echo "Logs de NGINX: journalctl -u nginx -n 50"
echo "Copias de seguridad: https://${TS_NAME}${APP_PATH}/admin/backups"
echo "Agente de copias: systemctl status room-rental-backup-agent"
echo "Copias locales por defecto: ${BACKUP_DIR}"
echo "Contrasena inicial del administrador:"
echo "  grep '^ADMIN_PASSWORD=' ${ENV_FILE}"
echo "Cambiala tras el primer acceso:"
echo "  cd ${APP_DIR} && sudo -u ${APP_USER} -H env ADMIN_PASSWORD='nueva-contrasena' npx tsx scripts/set-admin-password.ts"
