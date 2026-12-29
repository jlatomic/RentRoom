# Despliegue de Pisos

Guía práctica para desplegar la aplicación en el servidor Ubuntu 24 (100.67.36.99) y publicarla por Tailscale con **NGINX** como proxy inverso.

Front, back y panel son el mismo proceso: una sola aplicación Next.js que sirve las páginas, la API y el panel en `127.0.0.1:3005`, bajo el `basePath` `/pisos`. Se arranca y se para con systemd, no a mano. NGINX termina TLS y reenvía `/pisos` a Next.js. PostgreSQL es la instancia nativa del servidor. No se usa Docker ni PM2.

```
dispositivo de la tailnet
        │ HTTPS (443)
        ▼
      NGINX  ── proxy inverso ──►  Next.js en 127.0.0.1:3005 (systemd)
        │                              │
   certificado Tailscale               ▼
   (/etc/ssl/tailscale)          PostgreSQL local (5432)
```

## Resumen del servidor

| Elemento | Estado |
| --- | --- |
| Sistema | Ubuntu 24.04 |
| Node.js | 20.19 o superior en `/usr/bin/node` (se ha usado 20.20) |
| PostgreSQL | Activo en `localhost:5432` |
| Base de datos | Rol `roomrental_user` y base `roomrental` (el script los crea si faltan) |
| NGINX | Instalado y gestionado por systemd |
| Tailscale | Activo con MagicDNS y HTTPS habilitados |
| Nombre Tailscale | `picaderos-akoya-p5206-f-c015.tailf47365.ts.net` |
| Puerto de la app | 3005 (libre) |
| WordPress de staging | Publicado en `/odon/`; Lilians en `/lilians` y la raíz `/` redirige a `/lilians` |
| Pisos | Se publica en `/pisos`, con el mismo hostname y certificado |

## Qué hay que tener a mano

- La URL del repositorio git del proyecto.
- El archivo `.env.server` de tu copia local (no está en git). Contiene la contraseña de la base de datos, el `JWT_SECRET` y la contraseña inicial del administrador.
- Acceso por SSH al servidor con un usuario que pueda hacer `sudo`.
- Tailscale conectado en el servidor y HTTPS habilitado en la tailnet (consola de Tailscale: DNS → HTTPS Certificates).
- Los puertos 80 y 443 libres o ya en manos de NGINX. Si Caddy u otro proxy los ocupa, desactívalo antes.
- Si ya hay un `server` de NGINX para el hostname (como el del WordPress de staging en `/odon`), se le añade un `include` con los `location` de `/pisos`; no se sustituye ese sitio.

## Paso 1: subir el código a un repositorio

Si el proyecto aún no está en git, desde la carpeta del proyecto:

```bash
git init
git add .
git commit -m "Versión inicial"
git remote add origin <URL-DEL-REPO>
git push -u origin main
```

Comprueba antes que `.env`, `.env.server` y `sensibledata.md` no se suben; están excluidos en `.gitignore`.

## Paso 2: desplegar en el servidor

Entra por SSH y coloca el repositorio y el `.env`:

```bash
scp .env.server picaderos@100.67.36.99:/tmp/env.server
ssh picaderos@100.67.36.99
```

```bash
sudo git clone <URL-DEL-REPO> /var/www/room-rental
sudo cp /tmp/env.server /var/www/room-rental/.env
sudo chmod 600 /var/www/room-rental/.env
rm /tmp/env.server
sudo bash /var/www/room-rental/deploy/setup.sh
```

`setup.sh` acepta opcionalmente la URL del repositorio (`sudo bash deploy/setup.sh <URL>`), pero solo la necesita si `/var/www/room-rental` todavía no es un repositorio git. Si ya está clonado, detecta `.git` y actualiza con `git pull --ff-only`.

`setup.sh` hace todo esto y se puede repetir sin peligro:

1. Crea el usuario del sistema `roomrental`, sin shell ni privilegios.
2. Clona el repositorio o actualiza el existente.
3. Prepara `/var/www/room-rental/.env`: si no existe, lo crea con contraseñas aleatorias; si existe, lo respeta y comprueba que `JWT_SECRET` tenga al menos 32 caracteres.
4. Crea el rol y la base de datos de PostgreSQL si no existen y sincroniza la contraseña del rol con la de `DATABASE_URL`. El rol se crea sin `CREATEDB`.
5. Instala dependencias con `npm ci --legacy-peer-deps`.
6. Genera el cliente de Prisma con `npx prisma generate` (imprescindible en una instalación limpia: `lib/generated` no está en git y `prisma migrate deploy` no lo genera).
7. Aplica migraciones con `npx prisma migrate deploy`.
8. Carga los datos iniciales con `npx prisma db seed`.
9. Compila la aplicación con `npm run build`.
10. Instala y arranca el servicio `room-rental` y comprueba que `http://127.0.0.1:3005/pisos` responde.
11. Obtiene el nombre Tailscale y reutiliza el certificado TLS `/etc/ssl/tailscale/<hostname>.crt` y `.key` si es válido; si no, lo solicita con `tailscale cert`. En este servidor el certificado existente es válido hasta marzo de 2027 y es el mismo que usa WordPress.
12. Instala `/etc/nginx/snippets/room-rental-locations.conf`. Si ya existe un `server` 443 para el hostname, le inserta el `include` (con copia de seguridad e idempotencia); si no, crea `/etc/nginx/sites-available/room-rental.conf`. Valida con `nginx -t` y recarga NGINX.
13. Instala y activa el timer diario `room-rental-cert.timer` para renovar el certificado.
14. Instala y arranca el agente de copias (`room-rental-backup-agent.service`), prepara el token del agente y la configuración por defecto (copia diaria a las 03:30, 30 copias, destino local), retira el antiguo timer `room-rental-backup.timer` si existía y comprueba que el agente responde en `127.0.0.1:3010`.

Al terminar verás la URL pública y dónde consultar la contraseña inicial del administrador:

```bash
sudo grep '^ADMIN_PASSWORD=' /var/www/room-rental/.env
```

### Despliegue manual (lo mismo, paso a paso)

```bash
sudo useradd --system --home-dir /var/www/room-rental --shell /usr/sbin/nologin roomrental
sudo git clone <URL-DEL-REPO> /var/www/room-rental
# coloca .env como en el paso anterior
sudo chown -R roomrental:roomrental /var/www/room-rental && sudo chmod 600 /var/www/room-rental/.env
sudo mkdir -p /var/cache/room-rental/npm && sudo chown -R roomrental:roomrental /var/cache/room-rental

cd /var/www/room-rental
sudo -u roomrental -H env npm_config_cache=/var/cache/room-rental/npm npm ci --legacy-peer-deps
sudo -u roomrental -H env npm_config_cache=/var/cache/room-rental/npm npx prisma generate
sudo -u roomrental -H env npm_config_cache=/var/cache/room-rental/npm npx prisma migrate deploy
sudo -u roomrental -H env npm_config_cache=/var/cache/room-rental/npm npx prisma db seed
sudo -u roomrental -H env npm_config_cache=/var/cache/room-rental/npm npm run build
sudo install -d -o roomrental -g roomrental -m 750 /var/www/room-rental/.next/cache /var/www/room-rental/.next/server /var/www/room-rental/storage/uploads

sudo install -m 644 deploy/room-rental.service /etc/systemd/system/room-rental.service
sudo systemctl daemon-reload
sudo systemctl enable --now room-rental
```

La base de datos también se puede crear a mano (el script lo hace por ti):

```bash
sudo -u postgres psql
```

```sql
CREATE ROLE roomrental_user LOGIN PASSWORD 'una-contraseña-larga';
CREATE DATABASE roomrental OWNER roomrental_user ENCODING 'UTF8' TEMPLATE template0;
```

En producción el rol **no** necesita `CREATEDB` (solo se usa en local para `prisma migrate dev`).

## Paso 3: publicar con NGINX y Tailscale

`setup.sh` ya deja NGINX configurado y convive con el WordPress de staging que se sirve en `/odon`. Si quieres hacerlo a mano:

1. El certificado existente suele servir. Comprueba que es válido para el hostname:

   ```bash
   sudo openssl x509 -noout -subject -dates \
     -in /etc/ssl/tailscale/picaderos-akoya-p5206-f-c015.tailf47365.ts.net.crt
   ```

   Si no existe o está caducado, genéralo con `tailscale cert`:

   ```bash
   sudo install -d -m 700 /etc/ssl/tailscale
   sudo tailscale cert \
     --cert-file /etc/ssl/tailscale/picaderos-akoya-p5206-f-c015.tailf47365.ts.net.crt \
     --key-file /etc/ssl/tailscale/picaderos-akoya-p5206-f-c015.tailf47365.ts.net.key \
     picaderos-akoya-p5206-f-c015.tailf47365.ts.net
   sudo chmod 644 /etc/ssl/tailscale/picaderos-akoya-p5206-f-c015.tailf47365.ts.net.crt
   sudo chmod 600 /etc/ssl/tailscale/picaderos-akoya-p5206-f-c015.tailf47365.ts.net.key
   ```

   El nombre debe ser el de la propia máquina (`tailscale status`). Tailscale solo emite certificados para el nombre de la máquina, no para nombres inventados.

2. Instala los `location` de `/pisos`:

   ```bash
   sudo install -d -m 755 /etc/nginx/snippets
   sudo sed 's/__APP_PORT__/3005/g' deploy/nginx-locations.conf.template \
     | sudo tee /etc/nginx/snippets/room-rental-locations.conf >/dev/null
   ```

   El contenido está en `deploy/nginx-locations.conf.example`. Solo reenvía a `http://127.0.0.1:3005` las rutas `/pisos` y `/pisos/...`, conservando el prefijo. Además de `Host` y `X-Forwarded-Proto`, sobrescribe `X-Real-IP` y `X-Forwarded-For` con `$remote_addr`: la aplicación usa esa IP para limitar intentos de login y no debe confiar en la cabecera que mande el cliente.

3. Incluye el snippet en el `server` HTTPS del hostname. En este servidor el `server` existente es `/etc/nginx/sites-available/wordpress-staging.conf`; añade dentro de su bloque `server` de 443, por ejemplo antes de la primera directiva `location`:

   ```nginx
   include /etc/nginx/snippets/room-rental-locations.conf;
   ```

   `setup.sh` hace esta inserción automáticamente con `deploy/nginx-include.mjs` (deja copia de seguridad y restaura si `nginx -t` falla). `^~` en `location ^~ /pisos/` evita que la regex de PHP de WordPress capture rutas de la aplicación.

   Si no existiera ningún `server` para el hostname, crea uno propio:

   ```bash
   sudo sed \
     -e 's|__TAILSCALE_HOSTNAME__|picaderos-akoya-p5206-f-c015.tailf47365.ts.net|g' \
     -e 's|__TLS_CERT__|/etc/ssl/tailscale/picaderos-akoya-p5206-f-c015.tailf47365.ts.net.crt|g' \
     -e 's|__TLS_KEY__|/etc/ssl/tailscale/picaderos-akoya-p5206-f-c015.tailf47365.ts.net.key|g' \
     deploy/nginx-server.conf.template \
     | sudo tee /etc/nginx/sites-available/room-rental.conf >/dev/null
   sudo ln -sfn /etc/nginx/sites-available/room-rental.conf /etc/nginx/sites-enabled/room-rental.conf
   ```

4. Valida y recarga:

   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```

   El resto de sitios de NGINX y las rutas de WordPress no se tocan.

5. Instala la renovación automática del certificado:

   ```bash
   sudo install -m 755 deploy/room-rental-cert.sh /usr/local/sbin/room-rental-cert
   sudo install -m 644 deploy/room-rental-cert.service /etc/systemd/system/room-rental-cert.service
   sudo install -m 644 deploy/room-rental-cert.timer /etc/systemd/system/room-rental-cert.timer
   sudo systemctl daemon-reload
   sudo systemctl enable --now room-rental-cert.timer
   ```

   El timer comprueba cada día el certificado; si le quedan menos de 30 días, lo renueva con `tailscale cert` y recarga NGINX. Al usar la misma ruta de certificado, también mantiene al día el TLS de WordPress.

6. Instala el agente de copias y su token:

   ```bash
   sudo install -d -m 700 -o root -g root /etc/room-rental-backup /var/lib/room-rental-backup /var/backups/room-rental
   sudo bash -c 'openssl rand -hex 32 > /etc/room-rental-backup/token && chmod 600 /etc/room-rental-backup/token'
   TOKEN="$(sudo cat /etc/room-rental-backup/token)"
   if ! grep -q '^BACKUP_AGENT_TOKEN=' /var/www/room-rental/.env; then
     printf '\nBACKUP_AGENT_TOKEN="%s"\n' "$TOKEN" | sudo tee -a /var/www/room-rental/.env >/dev/null
   fi
   sudo chown roomrental:roomrental /var/www/room-rental/.env
   sudo chmod 600 /var/www/room-rental/.env
   sudo install -m 755 deploy/room-rental-backup-agent.cjs /usr/local/sbin/room-rental-backup-agent.cjs
   sudo install -m 644 deploy/room-rental-backup-schedule.cjs /usr/local/sbin/room-rental-backup-schedule.cjs
   sudo install -m 644 deploy/room-rental-backup-agent.service /etc/systemd/system/room-rental-backup-agent.service
   sudo systemctl disable --now room-rental-backup.timer 2>/dev/null || true
   sudo rm -f /etc/systemd/system/room-rental-backup.timer /etc/systemd/system/room-rental-backup.service /usr/local/sbin/room-rental-backup
   sudo systemctl daemon-reload
   sudo systemctl enable --now room-rental-backup-agent
   sudo systemctl restart room-rental
   ```

   El agente crea `/etc/room-rental-backup/config.json` con los valores por defecto (diaria a las 03:30, 30 copias, destino local) si no existe. La programación, el destino remoto y las credenciales se configuran desde el panel **Copias** (`/pisos/admin/backups`). El detalle del sistema está en la sección [Copias de seguridad](#copias-de-seguridad).

Abre `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/pisos` desde un dispositivo conectado a Tailscale. El WordPress de staging está en `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/odon/`, Lilians en `/lilians` y la raíz redirige a `/lilians`.

> En este servidor, WordPress se trasladó a `/odon` moviendo sus ficheros a `/var/www/wordpress/odon` y actualizando con WP-CLI las URLs de la base de datos. `setup.sh` no mueve WordPress: solo añade el `include` de `/pisos` a su `server`. Hay copias de seguridad previas al traslado en `/var/backups/wordpress/`.

> Tailscale solo emite certificados para el nombre de la propia máquina. Para futuras aplicaciones en este servidor se comparte el hostname y se separan por ruta en NGINX (por ejemplo, un `location /otra-app/` que apunte a otro puerto local).

## Arrancar, parar y reiniciar

Todo se hace con `systemctl`:

```bash
sudo systemctl status room-rental      # ver estado
sudo systemctl restart room-rental     # reiniciar (después de cambiar .env o recompilar)
sudo systemctl stop room-rental        # parar
sudo systemctl start room-rental       # arrancar
sudo systemctl disable room-rental     # que no arranque con el servidor
```

El servicio arranca solo con el servidor y se reinicia si falla. Ejecuta:

```
/usr/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3005
```

La app escucha solo en `127.0.0.1`; no se puede abrir por IP, solo a través de NGINX (y NGINX solo es alcanzable por el nombre de la tailnet).

## Ver los logs

```bash
journalctl -u room-rental -f          # en vivo
journalctl -u room-rental -n 100      # últimas 100 líneas
journalctl -u room-rental --since today
sudo journalctl -u nginx -n 50        # si el problema es de NGINX o del certificado
sudo journalctl -u room-rental-cert -n 50
```

## Probar el back

Hazlo desde el servidor, conectado por SSH. Los comandos van contra `127.0.0.1:3005`.

### 1. El proceso responde

```bash
curl -I http://127.0.0.1:3005/pisos            # HTTP/1.1 200 OK
ss -tlnp | grep 3005                           # debe escuchar solo en 127.0.0.1:3005
```

### 2. La API y la base de datos responden sin sesión

```bash
# Debe dar 401: la API de administración está protegida
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3005/pisos/api/admin/stats

# Las páginas del panel redirigen al login (307)
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3005/pisos/admin/dashboard
```

### 3. Login y rutas protegidas

La cookie de sesión lleva `Secure` (es lo correcto en producción) y curl por `http://127.0.0.1` no la reenviará. Para probar en local usa el token `Bearer` que devuelve el login:

```bash
# Cambia la contraseña por la de ADMIN_PASSWORD de /var/www/room-rental/.env
LOGIN=$(curl -s -X POST http://127.0.0.1:3005/pisos/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"LA-CONTRASEÑA"}')

TOKEN=$(printf '%s' "$LOGIN" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).token||"")}catch{process.exit(1)}})')
```

El login debe devolver `{"token":"...","user":{...}}`. Con el token:

```bash
curl -s http://127.0.0.1:3005/pisos/api/admin/stats -H "Authorization: Bearer $TOKEN"   # métricas
curl -s http://127.0.0.1:3005/pisos/api/admin/rooms -H "Authorization: Bearer $TOKEN"   # habitaciones por piso
curl -s http://127.0.0.1:3005/pisos/api/admin/leads -H "Authorization: Bearer $TOKEN"   # solicitudes
```

`stats` debe devolver 4 pisos y 21 habitaciones:

```json
{"total_properties":4,"total_rooms":21,"available_rooms":10,...}
```

### 4. Escribir datos

```bash
# Id de una habitación disponible (cógelo de /pisos/api/admin/rooms)
ROOM=<uuid-de-una-habitacion-disponible>

# Marcarla como no disponible y volver a dejarla disponible
curl -s -X PATCH http://127.0.0.1:3005/pisos/api/rooms/$ROOM/availability \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"is_available":false}'
curl -s -X PATCH http://127.0.0.1:3005/pisos/api/rooms/$ROOM/availability \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"is_available":true}'

# Enviar una solicitud de prueba (la verás en /pisos/admin/leads)
curl -s -X POST http://127.0.0.1:3005/pisos/api/leads \
  -H 'Content-Type: application/json' \
  -d "{\"room_id\":\"$ROOM\",\"full_name\":\"Prueba deploy\",\"email\":\"prueba@example.com\",\"phone\":\"600123456\",\"desired_move_in_date\":\"2027-02-01\"}"
```

El último comando debe devolver `201` con `{"id":"...","status":"PENDING"}`.

### 5. Validación y errores esperados

| Petición | Respuesta correcta |
| --- | --- |
| `POST /pisos/api/leads` con un campo vacío | `400` con un mensaje por campo |
| `POST /pisos/api/leads` a una habitación no disponible | `409` |
| `PATCH /pisos/api/leads/<id>/status` con `{"status":"BORRADO"}` | `400` |
| Cualquier ruta de administración sin cookie ni token | `401` |
| Login con contraseña incorrecta | `401` (tras 8 fallos, `429` durante 10 minutos) |

Ejemplo:

```bash
curl -s -X POST http://127.0.0.1:3005/pisos/api/leads -H 'Content-Type: application/json' -d '{"room_id":"x"}'
```

La lista completa de endpoints está en `docs/API.md`.

### 6. Probar NGINX desde el servidor

```bash
sudo nginx -t
curl -I https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/pisos
curl -I https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/odon/
```

El primer `curl` debe responder 200 con la aplicación; el segundo debe responder 200 con el WordPress de staging. La raíz `/` responde con una redirección a `/lilians`. Si fallan con un error de certificado, comprueba que estás en la tailnet y que el nombre coincide con el de `tailscale status`.

## Probar el front

1. Abre `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/pisos`: la home tiene que mostrar los 4 pisos y el número de habitaciones disponibles. Comprueba también que `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/odon/` muestra WordPress y que la raíz redirige a `/lilians`.
2. Entra en un piso y pulsa **Solicitar información** en una habitación disponible; rellena el formulario. Tiene que aparecer «Hemos recibido tu solicitud. Nos pondremos en contacto contigo pronto.»
3. Abre `/pisos/admin/login`, inicia sesión con el email y la contraseña de `.env` y comprueba que la solicitud aparece en **Solicitudes**. No hay envío automático de emails: el administrador responde al interesado desde esa sección con el enlace de email o de teléfono.
4. En **Pisos y habitaciones**, desmarca **Visible en la web** en una habitación o piso y recarga la home: deja de mostrarse. Vuelve a marcarlo para restaurar la visibilidad.
5. Recarga el panel después de iniciar sesión para comprobar que la cookie mantiene la sesión.
6. Entra en **Copias**: revisa el estado y la programación, prueba la conexión con el destino, guarda los cambios y lanza una copia con **Ejecutar copia ahora**. La restauración se prueba mejor con una copia recién creada: pulsa **Restaurar**, confirma y espera a que la web vuelva a responder; el panel muestra el resultado.

Para probar desde fuera de la tailnet, que no va a poder llegar, usa un túnel SSH desde tu equipo:

```bash
ssh -L 3005:127.0.0.1:3005 picaderos@100.67.36.99
```

Luego abre `http://localhost:3005/pisos`. El panel de administración no funcionará por este túnel: su cookie exige HTTPS y ahí solo está disponible por Tailscale.

## Actualizar a una versión nueva

```bash
sudo bash /var/www/room-rental/deploy/setup.sh
```

El script descarga el último código, instala dependencias, genera el cliente de Prisma, aplica migraciones, ejecuta el seed y recompila. Luego reinicia el servicio y recarga NGINX.

El seed se puede ejecutar sin peligro: no borra solicitudes y no cambia la disponibilidad que ya hayas marcado en el panel.

## Cambiar la contraseña del administrador

```bash
cd /var/www/room-rental
sudo -u roomrental -H env ADMIN_PASSWORD='la-nueva-contraseña' npx tsx scripts/set-admin-password.ts
```

Mínimo 12 caracteres. Usa el email de `ADMIN_EMAIL` de `.env`.

## Copias de seguridad

El sistema se gestiona desde el panel **Copias** (`/pisos/admin/backups`), después de ejecutar `setup.sh`:

- **Destino**: en el propio servidor (`/var/backups/room-rental`) si el servidor remoto se deja vacío, o en otra máquina por **SSH/SFTP** indicando host, puerto, usuario, contraseña y carpeta remota. Las credenciales se guardan solo en el servidor (`/etc/room-rental-backup/config.json`, `600` root) y se usan para subir, listar y restaurar.
- **Programación**: frecuencia diaria, semanal (día de la semana) o mensual (día del mes), hora en `Europe/Madrid` y número de copias a conservar. Tras cada copia se borran las más antiguas que sobren.
- **Operaciones**: «Probar conexión», «Ejecutar copia ahora», lista de copias y «Restaurar» con confirmación.
- **Restauración**: descarga la copia, verifica `SHA256SUMS`, guarda un volcado previo, detiene `room-rental`, restaura la base de datos, aplica migraciones, sustituye `storage/uploads` (las fotos anteriores quedan en `storage/uploads.antes-restaurar-<fecha>`), arranca y comprueba la web. Si algo falla, intenta revertir la base de datos y las fotos al estado previo.

Cada copia contiene:

| Archivo | Contenido |
| --- | --- |
| `database.dump` | Volcado completo de PostgreSQL (`pg_dump --format=custom --no-owner --no-privileges`): pisos, habitaciones, rutas de fotos, solicitudes, administradores y migraciones. |
| `uploads.tar.gz` | Fotos subidas desde el panel (`/var/www/room-rental/storage/uploads`). |
| `manifest.json` | Fecha, host, base de datos, versión de `pg_dump`, tamaños, SHA-256 y número de fotos. |
| `SHA256SUMS` | Sumas de comprobación de los archivos. |

El `.env` no se incluye (contiene secretos). El agente es `room-rental-backup-agent.service`:

```bash
systemctl status room-rental-backup-agent
sudo journalctl -u room-rental-backup-agent -n 80 --no-pager
sudo cat /etc/room-rental-backup/config.json
sudo cat /var/lib/room-rental-backup/state.json
```

La configuración del agente (incluida la contraseña SSH) está en `/etc/room-rental-backup/config.json`; el token compartido con la aplicación está en `/etc/room-rental-backup/token` y en `BACKUP_AGENT_TOKEN` del `.env`. El antiguo timer `room-rental-backup.timer` queda desactivado y eliminado por `setup.sh`; las copias locales existentes se conservan y aparecen en la lista cuando el destino es local.

Si el destino remoto falla al subir una copia, el agente conserva una copia local de emergencia en `/var/backups/room-rental` y registra el error en el estado y en el journal.

### Restauración manual (si el panel no está disponible)

Desde el panel basta con pulsar **Restaurar** en la copia deseada. Si el panel no estuviera disponible, para una copia local:

```bash
sudo systemctl stop room-rental
sudo install -m 600 /var/backups/room-rental/room-rental-AAAA-MM-DD-HHMMSS/database.dump /tmp/room-rental-restore.dump
sudo chown postgres:postgres /tmp/room-rental-restore.dump
sudo -u postgres pg_restore --clean --if-exists --no-owner --no-privileges \
  --role=roomrental_user -d roomrental /tmp/room-rental-restore.dump
sudo rm -f /tmp/room-rental-restore.dump
sudo mv /var/www/room-rental/storage/uploads /var/www/room-rental/storage/uploads.antes-restaurar
sudo tar -xzf /var/backups/room-rental/room-rental-AAAA-MM-DD-HHMMSS/uploads.tar.gz \
  -C /var/www/room-rental/storage
sudo chown -R roomrental:roomrental /var/www/room-rental/storage/uploads
sudo chmod 750 /var/www/room-rental/storage/uploads
sudo systemctl start room-rental
sudo systemctl status room-rental
```

La carpeta de backups es privada (`700`, solo root), por eso el volcado se copia antes a `/tmp` con propietario `postgres`. El volcado no incluye propietarios ni privilegios, por eso se restaura con `--role=roomrental_user`. Si la copia está en la otra máquina, descárgala antes con `scp` o `sftp`. Para probar una copia sin tocar la base actual, restáurala en una base temporal:

```bash
sudo install -m 600 /var/backups/room-rental/room-rental-AAAA-MM-DD-HHMMSS/database.dump /tmp/room-rental-restore.dump
sudo chown postgres:postgres /tmp/room-rental-restore.dump
sudo -u postgres createdb -O roomrental_user roomrental_restore
sudo -u postgres pg_restore --no-owner --no-privileges --role=roomrental_user -d roomrental_restore \
  /tmp/room-rental-restore.dump
sudo -u postgres psql -d roomrental_restore -c 'select count(*) from leads;'
sudo -u postgres dropdb roomrental_restore
sudo rm -f /tmp/room-rental-restore.dump
```

### Copia fuera del servidor

Configura un destino remoto en el panel para dejar las copias en otra máquina. Si usas solo el destino local, `/var/backups/room-rental` está en el mismo disco que PostgreSQL; para proteger los datos frente a la pérdida del servidor, copia esa carpeta a otro equipo o disco con regularidad, por ejemplo desde tu ordenador:

```bash
rsync -a --delete picaderos@100.67.36.99:/var/backups/room-rental/ ./backups-pisos/
```

También puedes montar un disco USB en el servidor o usar otro equipo de la tailnet. En el destino remoto usa una cuenta SSH con acceso restringido a la carpeta de copias y limita el acceso por red a la tailnet o a la IP del servidor.

## Si algo falla

| Síntoma | Qué mirar |
| --- | --- |
| `setup.sh` acaba en «La aplicacion no responde» | `journalctl -u room-rental -n 50` |
| El build falla con «can't reach database» | `DATABASE_URL` en `.env` y `systemctl status postgresql` |
| Error `EROFS` en el journal | Añadir la ruta indicada a `ReadWritePaths` en `room-rental.service` y `systemctl daemon-reload`; `setup.sh` ya crea `.next/cache`, `.next/server` y `storage/uploads` |
| El panel devuelve «No autorizado» siempre | `JWT_SECRET` en `.env` (mínimo 32 caracteres) y reiniciar el servicio |
| El navegador no abre el nombre `ts.net` | Que el dispositivo esté conectado a Tailscale, `sudo nginx -t` y `sudo journalctl -u nginx -n 50` |
| `nginx -t` falla | Revisa el error que muestra; `setup.sh` restaura la configuración anterior si la nueva no valida |
| Prisma dice que falta el cliente | Ejecuta `npm run db:generate` como `roomrental`; el script ya lo hace |
| El certificado no se renueva | `sudo journalctl -u room-rental-cert -n 50`; comprueba que Tailscale esté conectado y HTTPS habilitado en la tailnet |
| El panel de copias dice que el agente no está configurado o no responde | `systemctl status room-rental-backup-agent` y `sudo journalctl -u room-rental-backup-agent -n 50`; comprueba `BACKUP_AGENT_TOKEN` en `/var/www/room-rental/.env` |
| La copia falla | Mira el mensaje en **Copias → Estado** y `sudo journalctl -u room-rental-backup-agent -n 80`; revisa que `pg_dump` y `pg_restore` estén instalados y que quede espacio en el destino |
| No aparecen copias nuevas | Revisa en **Copias** que las copias automáticas estén activadas, la hora y la próxima ejecución; `systemctl status room-rental-backup-agent` debe estar activo. Lanza una manual con **Ejecutar copia ahora** |
| No se puede conectar con el destino remoto | Revisa host, puerto, usuario, contraseña y carpeta remota con **Probar conexión**; que el usuario SSH tenga escritura y que el servidor llegue a la otra máquina |
| La restauración falla | El agente intenta revertir al estado previo; revisa `sudo journalctl -u room-rental-backup-agent -n 80` y que la copia tenga `SHA256SUMS` válidas |
