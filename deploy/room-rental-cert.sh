#!/usr/bin/env bash
set -euo pipefail

TLS_DIR="/etc/ssl/tailscale"
NODE_BIN="/usr/bin/node"

log() { printf 'room-rental-cert: %s\n' "$*"; }
die() { printf 'room-rental-cert: ERROR: %s\n' "$*" >&2; exit 1; }

[[ "$(id -u)" -eq 0 ]] || die "Ejecuta este script como root"
command -v tailscale >/dev/null || die "Tailscale no esta instalado"
command -v openssl >/dev/null || die "openssl no esta instalado"
command -v nginx >/dev/null || die "NGINX no esta instalado"
[[ -x "$NODE_BIN" ]] || die "Node.js no esta en $NODE_BIN"

TS_NAME="$(tailscale status --json 2>/dev/null | "$NODE_BIN" -e 'let d="";process.stdin.setEncoding("utf8");process.stdin.on("data",(c)=>{d+=c;});process.stdin.on("end",()=>{try{const j=JSON.parse(d);const n=j.Self&&j.Self.DNSName?String(j.Self.DNSName).replace(/\.$/,""):"";if(!n)process.exit(1);process.stdout.write(n);}catch(e){process.exit(1);}});')" || true
[[ -n "$TS_NAME" ]] || die "No se pudo obtener el nombre Tailscale. Revisa: tailscale status"
[[ "$TS_NAME" =~ ^[A-Za-z0-9.-]+$ ]] || die "El nombre Tailscale obtenido no es valido: $TS_NAME"

TLS_CERT="${TLS_DIR}/${TS_NAME}.crt"
TLS_KEY="${TLS_DIR}/${TS_NAME}.key"

if [[ -s "$TLS_CERT" && -s "$TLS_KEY" ]] && openssl x509 -checkend 2592000 -noout -in "$TLS_CERT" >/dev/null 2>&1; then
  log "Certificado vigente; no hace falta renovar."
  exit 0
fi

log "Renovando el certificado de ${TS_NAME}"
[[ -d "$TLS_DIR" ]] || install -d -m 700 "$TLS_DIR"
tailscale cert --cert-file "$TLS_CERT" --key-file "$TLS_KEY" "$TS_NAME"
chmod 644 "$TLS_CERT"
chmod 600 "$TLS_KEY"
nginx -t
systemctl reload nginx
log "Certificado renovado y NGINX recargado."
