# Deploy de Pisos

Guía práctica para desplegar la aplicación en el servidor Ubuntu 24 (192.168.0.200) y publicarla por Tailscale.

Front y back son el mismo proceso: es una sola aplicación Next.js que sirve las páginas, la API y el panel en `127.0.0.1:3005`. Se arranca y se para con systemd, no a mano.

## Resumen del servidor

| Elemento | Estado |
| --- | --- |
| Sistema | Ubuntu 24.04.5 |
| Node.js | v20.20.2 en `/usr/bin/node` (ya instalado) |
| PostgreSQL | 18.7 en `localhost:5432` |
| Base de datos | Ya creada: rol `roomrental_user` y base `roomrental`. Las tablas se crean en el despliegue. |
| Caddy | v2.11.9 con módulo de Tailscale. Caddyfile de fábrica (solo `:80`). |
| Tailscale | Activo con HTTPS. Nombre: `picaderos-akoya-p5206-f-c015.tailf47365.ts.net` |
| Puerto de la app | 3005 (libre) |

## Qué hay que tener a mano

- La URL del repositorio git del proyecto.
- El archivo `.env.server` de tu copia local (no está en git). Contiene la contraseña de la base de datos, el `JWT_SECRET` y la contraseña inicial del administrador.
- Acceso por SSH al servidor con un usuario que pueda hacer `sudo`.

## Paso 1: subir el código a un repositorio

El proyecto todavía no está en git. Desde la carpeta del proyecto:

```bash
git init
git add .
git commit -m "Versión inicial"
git remote add origin <URL-DEL-REPO>
git push -u origin main
```

Comprueba antes que `.env` y `.env.server` no se suben; están excluidos en `.gitignore`.

## Paso 2: desplegar en el servidor

Entra por SSH y ejecuta:

```bash
ssh picaderos@192.168.0.200
```

Clona el código y coloca el `.env` antes de lanzar el script. Sube `.env.server` desde tu equipo (por ejemplo con `scp .env.server picaderos@192.168.0.200:/tmp/env.server`) y luego:

```bash
sudo git clone <URL-DEL-REPO> /var/www/room-rental
sudo cp /tmp/env.server /var/www/room-rental/.env && sudo chmod 600 /var/www/room-rental/.env && rm /tmp/env.server
sudo bash /var/www/room-rental/deploy/setup.sh <URL-DEL-REPO>
```

`setup.sh` hace todo esto y se puede repetir sin peligro:

1. Crea el usuario del sistema `roomrental`, sin shell ni privilegios.
2. Deja la base de datos como está (solo sincroniza la contraseña del rol con la de `.env`).
3. Instala dependencias con `npm ci`.
4. Crea las tablas (`prisma migrate deploy`) y carga los datos (`prisma db seed`).
5. Compila la aplicación (`npm run build`).
6. Instala y arranca el servicio `room-rental`.

Al terminar verás el estado del servicio y `Aplicacion activa en http://127.0.0.1:3005`.

### Despliegue manual (lo mismo, paso a paso)

```bash
sudo useradd --system --home-dir /var/www/room-rental --shell /usr/sbin/nologin roomrental
sudo git clone <URL-DEL-REPO> /var/www/room-rental
# coloca .env como en el paso anterior
sudo chown -R roomrental:roomrental /var/www/room-rental && sudo chmod 600 /var/www/room-rental/.env

cd /var/www/room-rental
sudo -u roomrental -H npm ci
sudo -u roomrental -H npx prisma migrate deploy
sudo -u roomrental -H npx prisma db seed
sudo -u roomrental -H npm run build

sudo install -m 644 deploy/room-rental.service /etc/systemd/system/room-rental.service
sudo systemctl daemon-reload
sudo systemctl enable --now room-rental
```

`npm ci` va completo, sin `--omit=dev`: el build y el seed se ejecutan en el servidor.

## Paso 3: publicar con Caddy y Tailscale

Edita `/etc/caddy/Caddyfile`:

1. Añade esto al principio del archivo, antes del primer bloque de sitio (solo una vez en todo el archivo):

   ```
   {
   	tailscale
   }
   ```

2. Añade esto al final:

   ```
   picaderos-akoya-p5206-f-c015.tailf47365.ts.net {
   	encode zstd gzip
   	reverse_proxy 127.0.0.1:3005
   }
   ```

3. Deja el bloque `:80` que ya existe. Valida y recarga:

   ```bash
   sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
   ```

El contenido exacto está en `deploy/Caddyfile.example`. Caddy obtiene el certificado TLS solo; no hace falta `tailscale serve`.

Abre `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net` desde un dispositivo conectado a Tailscale.

## Arrancar, parar y reiniciar

Todo se hace con `systemctl`:

```bash
sudo systemctl status room-rental      # ver estado
sudo systemctl restart room-rental     # reiniciar (después de cambiar .env o recompilar)
sudo systemctl stop room-rental        # parar
sudo systemctl start room-rental       # arrancar
sudo systemctl disable room-rental     # que no arranque con el servidor
```

El servicio arranca solo con el servidor y se reinicia solo si falla. Ejecuta:

```
/usr/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3005
```

La app escucha solo en `127.0.0.1`; no se puede abrir por IP, solo a través de Caddy.

## Ver los logs

```bash
journalctl -u room-rental -f          # en vivo
journalctl -u room-rental -n 100      # últimas 100 líneas
journalctl -u room-rental --since today
journalctl -u caddy -n 50             # si el problema es de Caddy o del certificado
```

## Probar el back

Hazlo desde el servidor, conectado por SSH. Todos los comandos van contra `127.0.0.1:3005`.

### 1. El proceso responde

```bash
curl -I http://127.0.0.1:3005/                 # HTTP/1.1 200 OK
ss -tlnp | grep 3005                           # debe escuchar solo en 127.0.0.1:3005
```

### 2. La API y la base de datos responden sin sesión

```bash
# Debe dar 401: la API de administración está protegida
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3005/api/admin/stats

# Las páginas del panel redirigen al login (307)
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3005/admin/dashboard
```

### 3. Login y rutas protegidas

```bash
# Cambia la contraseña por la de ADMIN_PASSWORD de /var/www/room-rental/.env
curl -s -c /tmp/cookies.txt -X POST http://127.0.0.1:3005/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"LA-CONTRASEÑA"}'
```

Devuelve `{"token":"...","user":{...}}` y guarda la cookie en `/tmp/cookies.txt`. Con ella:

```bash
curl -s -b /tmp/cookies.txt http://127.0.0.1:3005/api/admin/stats      # métricas
curl -s -b /tmp/cookies.txt http://127.0.0.1:3005/api/admin/rooms      # habitaciones por piso
curl -s -b /tmp/cookies.txt http://127.0.0.1:3005/api/admin/leads      # solicitudes

rm /tmp/cookies.txt
```

`stats` debe devolver 4 pisos y 21 habitaciones:

```json
{"total_properties":4,"total_rooms":21,"available_rooms":10,...}
```

### 4. Escribir datos

```bash
# Id de una habitación disponible (cógelo de /api/admin/rooms)
ROOM=<uuid-de-una-habitacion-disponible>

# Marcarla como no disponible y volver a dejarla disponible
curl -s -b /tmp/cookies.txt -X PATCH http://127.0.0.1:3005/api/rooms/$ROOM/availability \
  -H 'Content-Type: application/json' -d '{"is_available":false}'
curl -s -b /tmp/cookies.txt -X PATCH http://127.0.0.1:3005/api/rooms/$ROOM/availability \
  -H 'Content-Type: application/json' -d '{"is_available":true}'

# Enviar una solicitud de prueba (la verás en /admin/leads)
curl -s -X POST http://127.0.0.1:3005/api/leads \
  -H 'Content-Type: application/json' \
  -d "{\"room_id\":\"$ROOM\",\"full_name\":\"Prueba deploy\",\"email\":\"prueba@example.com\",\"phone\":\"600123456\",\"desired_move_in_date\":\"2027-02-01\"}"
```

El último comando debe devolver `201` con `{"id":"...","status":"PENDING"}`.

### 5. Validación y errores esperados

| Petición | Respuesta correcta |
| --- | --- |
| `POST /api/leads` con un campo vacío | `400` con un mensaje por campo |
| `POST /api/leads` a una habitación no disponible | `409` |
| `PATCH /api/leads/<id>/status` con `{"status":"BORRADO"}` | `400` |
| Cualquier ruta de administración sin cookie ni token | `401` |
| Login con contraseña incorrecta | `401` (tras 8 fallos, `429` durante 10 minutos) |

Ejemplo:

```bash
curl -s -X POST http://127.0.0.1:3005/api/leads -H 'Content-Type: application/json' -d '{"room_id":"x"}'
```

La lista completa de endpoints está en `docs/API.md`.

## Probar el front

1. Abre `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net`: la home tiene que mostrar los 4 pisos y el número de habitaciones disponibles.
2. Entra en un piso y pulsa **Solicitar información** en una habitación disponible; rellena el formulario. Tiene que aparecer «Hemos recibido tu solicitud. Nos pondremos en contacto contigo pronto.»
3. Abre `/admin/login`, inicia sesión con el email y la contraseña de `.env` y comprueba que la solicitud aparece en **Solicitudes**.
4. En **Habitaciones**, cambia un interruptor y recarga la home: el contador se actualiza.

Para probar desde fuera de la tailnet, que no va a poder llegar, usa un túnel SSH desde tu equipo:

```bash
ssh -L 3005:127.0.0.1:3005 picaderos@192.168.0.200
```

Luego abre `http://localhost:3005`. El panel de administración no funcionará por este túnel: su cookie exige HTTPS y ahí solo está disponible por Tailscale.

## Actualizar a una versión nueva

```bash
sudo bash /var/www/room-rental/deploy/setup.sh <URL-DEL-REPO>
```

El script descarga el último código, instala dependencias, aplica migraciones, ejecuta el seed y recompila. Luego reinicia el servicio.

El seed se puede ejecutar sin peligro: no borra solicitudes y no cambia la disponibilidad que ya hayas marcado en el panel.

## Cambiar la contraseña del administrador

```bash
cd /var/www/room-rental
sudo -u roomrental -H env ADMIN_PASSWORD='la-nueva-contraseña' npx tsx scripts/set-admin-password.ts
```

Mínimo 12 caracteres. Usa el email de `ADMIN_EMAIL` de `.env`.

## Copias de seguridad

Las solicitudes están en PostgreSQL:

```bash
sudo -u postgres pg_dump roomrental > roomrental-$(date +%F).sql
```

El resto de los datos (pisos, habitaciones, fotos) está en el código, así que se recupera desde git y el seed.

## Si algo falla

| Síntoma | Qué mirar |
| --- | --- |
| `setup.sh` acaba en «La aplicacion no responde» | `journalctl -u room-rental -n 50` |
| El build falla con «can't reach database» | `DATABASE_URL` en `.env` y `systemctl status postgresql` |
| Error `EROFS` en el journal | Añadir la ruta indicada a `ReadWritePaths` en `room-rental.service` y `systemctl daemon-reload` |
| El panel devuelve «No autorizado» siempre | `JWT_SECRET` en `.env` (mínimo 32 caracteres) y reiniciar el servicio |
| El navegador no abre el nombre `ts.net` | Que el dispositivo esté conectado a Tailscale, y `journalctl -u caddy -n 50` |
| `caddy validate` falla | Que `{ tailscale }` esté al principio del archivo y solo una vez |
