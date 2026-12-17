#!/usr/bin/env bash
# Instalacion / actualizacion idempotente de la aplicacion en Ubuntu 24.
# Uso:  sudo bash deploy/setup.sh <URL_DEL_REPO_GIT>
set -euo pipefail

APP_DIR="/var/www/room-rental"
APP_USER="roomrental"
APP_PORT=3005
SERVICE_NAME="room-rental"
DB_USER="roomrental_user"
DB_NAME="roomrental"
REPO_URL="${1:-}"

log() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }
in_app() { (cd "$APP_DIR" && "$@"); }

[[ "$(id -u)" -eq 0 ]] || die "Ejecuta este script como root: sudo bash deploy/setup.sh <repo>"
[[ -n "$REPO_URL" ]] || die "Indica la URL del repositorio: sudo bash deploy/setup.sh https://...git"
command -v node >/dev/null || die "Node.js no esta instalado (https://github.com/nodesource/distributions): apt install nodejs"
command -v psql >/dev/null || die "PostgreSQL no esta instalado: apt install postgresql"
systemctl is-active --quiet postgresql || die "El servicio postgresql no esta activo: systemctl status postgresql"
[[ -x /usr/bin/node ]] || die "Node no esta en /usr/bin/node (esperado por room-rental.service): $(command -v node)"

log "Comprobando que el puerto $APP_PORT esta libre"
if systemctl is-active --quiet "$SERVICE_NAME"; then
  echo "El servicio $SERVICE_NAME ya esta en ejecucion (actualizacion)."
elif ss -tlnp | grep -q ":$APP_PORT "; then
  die "El puerto $APP_PORT ya esta en uso por otra aplicacion: ss -tlnp | grep ':$APP_PORT '"
fi

log "Creando el usuario del sistema $APP_USER"
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
fi

log "Descargando el codigo en $APP_DIR"
if [[ -d "$APP_DIR/.git" ]]; then
  git -C "$APP_DIR" pull --ff-only
else
  mkdir -p /var/www
  if [[ -d "$APP_DIR" ]]; then
    mv "$APP_DIR" "${APP_DIR}.bak.$(date +%Y%m%d%H%M%S)"
  fi
  git clone "$REPO_URL" "$APP_DIR"
fi

generate_secret() { openssl rand -base64 48 | tr -d '\n'; }

log "Preparando $APP_DIR/.env"
ENV_FILE="$APP_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  DB_PASSWORD="$(generate_secret)"
  cat > "$ENV_FILE" <<EOF
DATABASE_URL="postgresql://${DB_USER}:${DB_PASSWORD}@localhost:5432/${DB_NAME}"
JWT_SECRET="$(generate_secret)"
ADMIN_EMAIL="admin@example.com"
ADMIN_PASSWORD="$(generate_secret)"
EOF
  chmod 600 "$ENV_FILE"
fi

log "Creando el rol y la base de datos de PostgreSQL"
DB_PASSWORD="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | sed -E 's#^DATABASE_URL="postgresql://[^:]+:([^@]+)@.*#\1#')"
[[ -n "$DB_PASSWORD" ]] || die "No se pudo leer la contrasena de DATABASE_URL en $ENV_FILE"
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'" | grep -q 1; then
  sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}';"
else
  sudo -u postgres psql -v ON_ERROR_STOP=1 -c "ALTER ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASSWORD}';"
fi
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
  sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER} ENCODING 'UTF8' TEMPLATE template0;"
fi

log "Instalando dependencias (npm ci)"
in_app npm ci --no-audit --no-fund

log "Aplicando migraciones"
in_app npx prisma migrate deploy

log "Cargando datos iniciales (seed)"
in_app npx prisma db seed

log "Compilando la aplicacion (next build)"
in_app npm run build

log "Ajustando permisos"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod 600 "$ENV_FILE"

log "Instalando y arrancando el servicio systemd"
install -m 644 "$APP_DIR/deploy/room-rental.service" "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
systemctl enable "$SERVICE_NAME"
systemctl restart "$SERVICE_NAME"

sleep 3
systemctl --no-pager --lines=15 status "$SERVICE_NAME" || true
curl --fail --silent --output /dev/null "http://127.0.0.1:${APP_PORT}/" \
  || die "La aplicacion no responde en 127.0.0.1:${APP_PORT}. Revisa: journalctl -u ${SERVICE_NAME} -n 50"

log "Listo. Aplicacion activa en http://127.0.0.1:${APP_PORT}"
echo "Siguientes pasos:"
echo "  1. Anade el bloque de deploy/Caddyfile.example a /etc/caddy/Caddyfile y recarga Caddy."
echo "  2. Cambia la contrasena del administrador (ADMIN_PASSWORD en .env):"
echo "     grep ADMIN_PASSWORD $APP_DIR/.env"
echo "     cd $APP_DIR && sudo -u $APP_USER -H npx tsx scripts/set-admin-password.ts"
