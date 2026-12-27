# Pisos · Habitaciones en alquiler

Aplicación web para un propietario particular: una zona pública con los pisos y sus habitaciones, un formulario de solicitud de información por habitación y un panel de administración para editar pisos y habitaciones, gestionar fotografías, precios, fechas de disponibilidad y solicitudes.

## Índice

- [Stack](#stack)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Ejecución local](#ejecución-local)
- [Variables de entorno](#variables-de-entorno)
- [Datos: qué carga el seed y qué tienes que revisar](#datos-qué-carga-el-seed-y-qué-tienes-que-revisar)
- [Panel de administración](#panel-de-administración)
- [Fotografías](#fotografías)
- [API](#api)
- [Despliegue en Ubuntu 24](#despliegue-en-ubuntu-24)
- [Actualizaciones y mantenimiento](#actualizaciones-y-mantenimiento)
- [Solución de problemas](#solución-de-problemas)

## Stack

| Capa | Tecnología |
| --- | --- |
| Frontend | Next.js 16 (App Router) + Tailwind CSS 4 |
| Renderizado | Home con ISR (`revalidate = 60`), detalle del piso con SSR, panel de administración con CSR |
| Backend | API Routes de Next.js (Node.js) |
| Base de datos | PostgreSQL |
| ORM | Prisma 7 (cliente TypeScript + `@prisma/adapter-pg`) |
| Autenticación | JWT (HS256, `jose`) en cookie HttpOnly; contraseña con bcrypt (`bcryptjs`) |
| Imágenes | `next/image` (WebP) sobre `/public/images` y fotos subidas en `storage/uploads` |
| Despliegue | systemd + NGINX + Tailscale, sin Docker ni PM2 |

## Estructura del proyecto

```
app/
  (public)/                      Zona pública
    page.tsx                     Home (ISR, revalidate = 60)
    properties/[id]/page.tsx     Detalle del piso (SSR)
  admin/
    (auth)/login/page.tsx        Login
    (panel)/dashboard/           Métricas
    (panel)/rooms/               Edición de pisos, habitaciones y fotos
    (panel)/leads/               Solicitudes
  uploads/[file]/route.ts        Sirve las fotos subidas desde el panel
  api/
    auth/login, auth/logout, auth/me
    leads/                       POST /pisos/api/leads
    rooms/[id]/availability      PATCH
    leads/[id]/status            PATCH
    admin/stats, admin/rooms, admin/leads
    admin/rooms/[id]             PATCH
    admin/properties/[id]        PATCH
    admin/rooms/[id]/photos      POST y PATCH
    admin/properties/[id]/photos POST y PATCH
  error.tsx, not-found.tsx, robots.ts, icon.svg
components/
  public/                        Tarjetas, galería, formulario de solicitud
  admin/                         Vistas, editores y gestor de fotos del panel
  ui/                            Botones, campos, insignias, iconos
lib/
  prisma.ts, queries.ts          Acceso a datos
  auth.ts                        Firma y verificación del JWT
  validation.ts                  Validación compartida (cliente y servidor)
  admin-api.ts                   Cliente fetch del panel
  uploads.ts                     Guardado y lectura de fotos subidas
  admin-photos.ts                Altas, orden, portada y borrado de fotos
prisma/
  schema.prisma                  Property, Room, Lead, AdminUser
  seed.ts, seed-data.ts          Datos iniciales
  migrations/
proxy.ts                         Middleware: protege /pisos/admin/**
deploy/
  setup.sh                       Instalación/actualización completa en el servidor
  room-rental.service            Unidad systemd de la aplicación
  nginx-locations.conf.template  Bloques location /pisos que usa setup.sh
  nginx-locations.conf.example   Ejemplo de los bloques location
  nginx-server.conf.template     Server propio si no existe uno para el hostname
  nginx-include.mjs              Inserta el include en el server existente
  room-rental-cert.sh            Renovación del certificado de Tailscale
  room-rental-cert.service/.timer  Timer diario de renovación
docs/API.md                      Endpoints de la API
public/images/
  properties/<piso>/             Fotos y plano de cada piso
  rooms/<piso>/habitacion-N/     Fotos de cada habitación
storage/uploads/                 Fotos subidas desde el panel (no está en git)
scripts/set-admin-password.ts    Cambia la contraseña del administrador
```

## Ejecución local

Requisitos: Node.js 20.19 o superior (Next.js 16 y Prisma 7 lo exigen) y PostgreSQL 14 o superior en local.

1. Instalar dependencias y configurar el entorno:

   ```bash
   npm install
   cp .env.example .env
   ```

   Edita `.env` con tu base de datos (ver [Variables de entorno](#variables-de-entorno)).

2. Crear el rol y la base de datos. Para `prisma migrate dev` el usuario necesita poder crear la base de datos temporal (*shadow database*), por eso se le concede `CREATEDB` solo en local:

   ```bash
   sudo -u postgres psql
   ```

   ```sql
   CREATE ROLE roomrental_user LOGIN PASSWORD 'roomrental_password' CREATEDB;
   CREATE DATABASE roomrental OWNER roomrental_user ENCODING 'UTF8' TEMPLATE template0;
   ```

3. Generar el cliente de Prisma, crear las tablas, cargar los datos y arrancar:

   ```bash
   npm run db:generate
   npx prisma migrate dev
   npx prisma db seed
   npm run dev
   ```

   El cliente de Prisma se genera en `lib/generated/prisma`, que no está en git. Hay que ejecutar `npm run db:generate` después de una instalación limpia o de un cambio de esquema; `prisma migrate deploy` no lo genera.

La aplicación se publica bajo el `basePath` `/pisos` (configurado en `next.config.ts` y usado también por NGINX en producción). Abre <http://localhost:3000/pisos>. El panel está en <http://localhost:3000/pisos/admin/login>.

Scripts útiles:

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` y `npm start` | Build de producción y arranque. |
| `npm run lint` | ESLint. |
| `npm run typecheck` | Comprobación de tipos. |
| `npm run db:generate` | Genera el cliente de Prisma en `lib/generated/prisma`. |
| `npm run db:deploy` | Aplica las migraciones pendientes (`prisma migrate deploy`). |
| `npm run db:seed` | Vuelve a ejecutar el seed (se puede repetir sin borrar nada). |
| `npm run db:studio` | Prisma Studio para ver la base de datos. |
| `npm run admin:password` | Cambia la contraseña del administrador (ver [Panel](#panel-de-administración)). |

> En Windows PowerShell, para ejecutar un comando con una variable de entorno: `$env:ADMIN_PASSWORD = '...'; npm run admin:password`.

## Variables de entorno

Defínelas en `.env` (copia `.env.example`). Nunca uses el prefijo `NEXT_PUBLIC_`: son secretos de servidor.

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `DATABASE_URL` | Sí | `postgresql://roomrental_user:contraseña@localhost:5432/roomrental` |
| `JWT_SECRET` | Sí | Secreto para firmar el JWT. Mínimo 32 caracteres. Genera uno con `openssl rand -base64 48`. |
| `ADMIN_EMAIL` | Opcional | Email del administrador que crea el seed (por defecto `admin@example.com`). |
| `ADMIN_PASSWORD` | Opcional | Contraseña inicial de ese administrador, mínimo 12 caracteres. Si no se define se usa `ChangeMe123!`, válida solo para desarrollo. |

`JWT_SECRET` se valida al usarse: si falta o es más corto de 32 caracteres, el login y el panel devuelven un error que lo indica.

En `DATABASE_URL` usa una contraseña URL-safe (letras, números, `-`, `_`); si incluyes caracteres especiales deben ir codificados con `%XX`. `deploy/setup.sh` genera contraseñas aleatorias seguras y sincroniza la contraseña del rol con la de `.env`.

## Datos: qué carga el seed y qué tienes que revisar

`prisma/seed.ts` lee `prisma/seed-data.ts` y crea:

- El administrador (`AdminUser`).
- Tus 4 pisos y sus 21 habitaciones: **Delicias Izquierda** (6), **Delicias Derecha** (6), **Antracita** (7) y **Cartagena** (2). Hay 10 habitaciones marcadas como disponibles y 11 como no disponibles, a modo de estado inicial.

El seed es repetible y solo crea lo que falta: no borra solicitudes, no sobrescribe la contraseña de un administrador que ya existe y no modifica los pisos ni las habitaciones que ya están en la base de datos. Los cambios que hagas desde el panel se conservan.

**Revisa estos datos antes de publicar**, porque son valores de ejemplo redactados a partir de los planos y las fotos:

| Qué | Dónde | Estado |
| --- | --- | --- |
| Dirección y código postal | `address`, `postal_code` | Vacíos a propósito, por privacidad. Rellena solo lo que quieras publicar. |
| Ciudad | `city` | `Madrid` en los cuatro pisos. Confirma los de Antracita y Cartagena. |
| Precios | `monthly_price` | Estimaciones. Pon el precio real de cada habitación. |
| Tamaño | `size_sqm` | Estimaciones a partir de los planos. |
| Descripciones y características | `description`, `features` | Redactadas a partir de las fotos. Antracita y Cartagena se han descrito solo con el plano, porque no tienen fotos. |
| Normas de la casa | `house_rules` | Texto genérico. Adáptalo a tus normas. |
| Disponibilidad inicial | `is_available` | Solo se aplica la primera vez; luego se gestiona desde el panel. |
| Fecha de disponibilidad | `available_from` | Vacía inicialmente; se define desde el panel. |

Cambios y avisos sobre el material original:

- Las fotos de **Habitación 5 y Habitación 6 de Delicias Izquierda son los mismos tres archivos**, y el material original de `DeliciasIzquierda/Images/Room6` también coincide con el de la Habitación 5. Si tienes las fotos correctas de la Habitación 6, sustitúyelas en `public/images/rooms/delicias-izquierda/habitacion-6/`; no hace falta tocar la base de datos.
- Las carpetas `Antracita/`, `Cartagena/`, `DeliciasDerecha/` y `DeliciasIzquierda/` del raíz son el material original. Su contenido ya está copiado y renombrado en `public/images`, y están excluidas de git.

Los datos ya existentes se editan desde el panel (`/pisos/admin/rooms`). Cambiar `prisma/seed-data.ts` solo afecta a una instalación nueva o a registros que todavía no existan.

## Panel de administración

- `/pisos/admin/login`: email y contraseña. El middleware (`proxy.ts`) valida el JWT en cada petición a `/pisos/admin/**` y redirige aquí si es inválido o ha caducado (la sesión dura 8 horas).
- `/pisos/admin/dashboard`: pisos, habitaciones totales, disponibles y solicitudes pendientes.
- `/pisos/admin/rooms`: edición de pisos y habitaciones. Cada piso permite cambiar título, dirección, ciudad, código postal, descripción, servicios y normas, además de sus fotos. Cada habitación permite cambiar nombre, descripción, precio mensual, superficie, características, disponibilidad, fecha `Disponible desde` y fotos.
- `/pisos/admin/leads`: solicitudes con filtro por estado y desplegable para pasarlas a Pendiente, Contactada o Descartada.

### Fotos y foto de portada

Las fotos se gestionan desde la sección **Pisos y habitaciones**:

- Se pueden subir fotos JPG, PNG o WebP (máximo 10 MB por foto y 10 fotos por subida).
- El snippet de NGINX admite hasta 120 MB por petición para las subidas de `/pisos/`.
- La primera foto de cada piso o habitación es la **foto de portada o perfil**. Se puede cambiar con **Usar como portada** o reordenando las fotos.
- Cada foto se puede sustituir por otra o eliminar. Los cambios de fotos se guardan al momento.
- Las fotos subidas se guardan en `storage/uploads` y se sirven bajo `/pisos/uploads/...`; no se guardan en git.
- Las fotos originales de `public/images` siguen siendo archivos estáticos. Si se quitan de una ficha, el archivo original no se borra.

Cambiar la contraseña: define `ADMIN_PASSWORD` con la nueva contraseña (mínimo 12 caracteres) y ejecuta el script. Conserva en `.env` el email del administrador en `ADMIN_EMAIL`:

```bash
ADMIN_PASSWORD='mi-nueva-contraseña' npm run admin:password
```

Las sesiones que ya estuvieran abiertas siguen siendo válidas hasta que caduquen.

## Fotografías

Hay dos orígenes:

```
public/images/properties/<piso>/          fotos del piso y plano.jpg
public/images/rooms/<piso>/habitacion-N/  fotos de la habitación (1.jpg, 2.jpg...)
storage/uploads/                          fotos subidas desde el panel (nombre UUID)
```

Las rutas se guardan en `photos` de cada piso y habitación. La primera es la portada: en la home se usa la del piso. Las fotos subidas se sirven mediante la ruta `/pisos/uploads/[file]` y `next/image` las entrega optimizadas en WebP con carga diferida.

`storage/uploads` debe ser escribible por el usuario `roomrental`. `deploy/setup.sh` crea la carpeta con los permisos correctos y `deploy/room-rental.service` la incluye en `ReadWritePaths`. Para copias de seguridad, incluye también esta carpeta además de PostgreSQL.

## API

Endpoints, cuerpos de petición, respuestas y códigos de error en [docs/API.md](docs/API.md).

## Despliegue en Ubuntu 24

Objetivo: la app escucha solo en `127.0.0.1:3005`, gestionada por systemd; NGINX es el único punto de entrada HTTPS en el nombre de la máquina dentro de la tailnet y PostgreSQL es la instancia nativa del servidor. No se usan Docker ni PM2.

### Arquitectura

```
dispositivo de la tailnet
        │ HTTPS (443)
        ▼
      NGINX  ── proxy inverso ──►  Next.js en 127.0.0.1:3005 (systemd)
        │                              │
   certificado Tailscale               ▼
   (/etc/ssl/tailscale)          PostgreSQL local (5432)
```

NGINX termina TLS en el hostname de Tailscale. El WordPress de staging se publica en `/odon` y la raíz `/` redirige allí; Pisos se publica bajo `/pisos` y NGINX solo reenvía `/pisos` y `/pisos/...` a Next.js. La aplicación sigue escuchando solo en loopback, de modo que no es accesible directamente por IP ni por red local. El tráfico de los dispositivos de la tailnet llega a NGINX a través de Tailscale y el certificado se obtiene con `tailscale cert` para el nombre de la propia máquina.

### Requisitos del servidor

- Ubuntu 24.04.
- Node.js 20.19 o superior en `/usr/bin/node` (Next.js 16 y Prisma 7; el servidor de ejemplo usa 20.20).
- PostgreSQL activo en `localhost:5432`.
- NGINX instalado y gestionado por systemd.
- Tailscale conectado, con MagicDNS y certificados HTTPS habilitados en la tailnet.
- `git`, `curl` y `openssl` instalados.
- Acceso SSH con un usuario que pueda usar `sudo`.
- Los puertos 80 y 443 libres o ya en manos de NGINX. Si Caddy u otro proxy los ocupa, desactívalo antes: `setup.sh` se niega a continuar si detecta otro proceso en esos puertos.
- Si ya existe un `server` de NGINX en el 443 para el hostname (por ejemplo, el del WordPress de staging en `/odon`), `setup.sh` añade un `include` con los `location` de `/pisos` dentro de ese mismo `server`; si no existe, crea `/etc/nginx/sites-available/room-rental.conf`. En ambos casos valida con `nginx -t` y restaura la configuración anterior si la validación falla.

Comprueba el estado con:

```bash
node --version
systemctl status postgresql
systemctl status nginx
tailscale status
```

### Instalación

En tu copia local tienes `.env.server` (no está en git) con la contraseña real de la base de datos, un `JWT_SECRET` y la contraseña inicial del administrador. Súbelo al servidor y clona el repositorio:

```bash
scp .env.server picaderos@100.67.36.99:/tmp/env.server
ssh picaderos@100.67.36.99
```

Ya en el servidor:

```bash
sudo git clone <URL-DEL-REPO> /var/www/room-rental
sudo cp /tmp/env.server /var/www/room-rental/.env
sudo chmod 600 /var/www/room-rental/.env
rm /tmp/env.server
sudo bash /var/www/room-rental/deploy/setup.sh
```

El argumento de URL del repositorio solo es necesario si la carpeta `/var/www/room-rental` no existe todavía como repositorio git; si ya está clonada, `setup.sh` detecta el `.git` y no hace falta pasarlo.

`deploy/setup.sh` es idempotente (se puede repetir sin peligro) y hace todo esto:

1. Crea el usuario del sistema `roomrental`, sin shell ni privilegios.
2. Clona el repositorio o actualiza el existente (`git pull --ff-only`).
3. Prepara `.env`: si no existe, lo crea con contraseñas aleatorias para la base de datos, `JWT_SECRET` y el administrador. Si ya existe, lo respeta.
4. Crea el rol y la base de datos de PostgreSQL si no existen y sincroniza la contraseña del rol con la de `DATABASE_URL`. En producción el rol se crea sin `CREATEDB`.
5. Instala dependencias (`npm ci --legacy-peer-deps`), genera el cliente de Prisma (`prisma generate`), aplica migraciones (`prisma migrate deploy`), ejecuta el seed, compila (`npm run build`) y prepara `storage/uploads` para las fotos subidas, todo como usuario `roomrental`.
6. Instala y arranca el servicio systemd `room-rental` y comprueba que `http://127.0.0.1:3005/pisos` responde.
7. Obtiene el nombre de la máquina en Tailscale con `tailscale status --json`. Si el certificado TLS existente `/etc/ssl/tailscale/<hostname>.crt` y `.key` falta o caduca en menos de 30 días, lo solicita con `tailscale cert`; si ya es válido, lo reutiliza. En este servidor ya existe un certificado válido para el hostname, compartido con WordPress.
8. Instala `/etc/nginx/snippets/room-rental-locations.conf` con los `location` de `/pisos`. Si encuentra un `server` HTTPS para el hostname, le inserta el `include` (de forma idempotente y con copia de seguridad); si no existe, crea un `server` propio. Valida con `nginx -t` y recarga NGINX. El resto de sitios de NGINX no se toca.
9. Instala y activa el timer `room-rental-cert.timer`, que comprueba cada día el certificado y lo renueva con `tailscale cert` cuando le quedan menos de 30 días.

Al terminar verás la URL pública y cómo consultar la contraseña inicial del administrador:

```bash
sudo grep '^ADMIN_PASSWORD=' /var/www/room-rental/.env
```

Cámbiala tras el primer inicio de sesión (ver [mantenimiento](#cambiar-la-contraseña-del-administrador)). Si partiste de `.env.server`, la contraseña inicial es la que ya traía ese archivo.

### Acceso

Abre desde un dispositivo conectado a Tailscale:

```
https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/pisos
```

Ese nombre es el de la máquina en Tailscale (`tailscale status` lo muestra). Tailscale solo emite certificados para el nombre de la propia máquina, así que no se puede usar un nombre inventado como `habitaciones.<tailnet>.ts.net`. El WordPress de staging está en `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/odon/` y la raíz redirige allí.

El panel está en `https://<nombre-tailscale>/pisos/admin/login`. Todas las rutas de la aplicación (páginas, API, assets e imágenes) llevan el prefijo `/pisos`.

### NGINX

El script instala `/etc/nginx/snippets/room-rental-locations.conf` y lo incluye dentro del `server` HTTPS del hostname. Si ya existe un sitio para ese hostname (el WordPress de staging), edita su fichero solo para añadir una línea `include`; no sustituye el sitio ni sus `location` de WordPress. En este servidor el fichero afectado es `/etc/nginx/sites-available/wordpress-staging.conf`.

Para ver la configuración instalada:

```bash
sudo nano /etc/nginx/snippets/room-rental-locations.conf
sudo nano /etc/nginx/sites-available/wordpress-staging.conf
sudo nginx -t
sudo systemctl reload nginx
```

El contenido de referencia está en `deploy/nginx-locations.conf.example`. Lo importante de los bloques es:

- `location = /pisos` y `location ^~ /pisos/`: solo esas rutas se envían a la aplicación. `^~` evita que la regex de PHP de WordPress capture rutas de la aplicación.
- `proxy_pass http://127.0.0.1:3005;` conservando el prefijo `/pisos`.
- `X-Forwarded-For` y `X-Real-IP` se sobrescriben con `$remote_addr`. La aplicación usa esa IP para limitar los intentos de login; si NGINX reenviara el valor que manda el cliente, se podría falsear.

Si no existe ningún `server` para el hostname, `setup.sh` crea uno propio a partir de `deploy/nginx-server.conf.template` con el certificado de Tailscale y un `include` de los `location` de `/pisos`.

Si cambias el puerto de la aplicación, actualiza `deploy/room-rental.service`, `deploy/setup.sh` y `deploy/nginx-locations.conf.template` y vuelve a ejecutar el script. El `basePath` `/pisos` se define en `next.config.ts` y también en `lib/site.ts`; si se cambia, hay que cambiar ambos y la plantilla de NGINX.

### Certificado y renovación

El certificado lo emite Let's Encrypt a través de Tailscale y caduca a los 90 días. Se guarda en `/etc/ssl/tailscale/<hostname>.crt` y `.key`; es el mismo fichero que usa el WordPress de staging. `setup.sh` lo reutiliza si es válido y el timer `room-rental-cert.timer` lo revisa a diario; si quedan menos de 30 días, lo renueva con `tailscale cert` y recarga NGINX. Para forzar una renovación:

```bash
sudo systemctl start room-rental-cert.service
sudo journalctl -u room-rental-cert -n 20
```

Para ver el estado del timer:

```bash
systemctl list-timers room-rental-cert.timer
```

Si Tailscale no está conectado o HTTPS no está habilitado en la tailnet, `tailscale cert` falla. Habilítalo en la consola de Tailscale (DNS → HTTPS Certificates) y vuelve a ejecutar el script.

### Si prefieres hacerlo a mano

Los pasos manuales equivalentes están en [Deploy.md](Deploy.md): usuario, `.env`, base de datos, dependencias, migraciones, build, systemd, certificado y NGINX.

## Actualizaciones y mantenimiento

Actualizar a la última versión del repositorio:

```bash
sudo bash /var/www/room-rental/deploy/setup.sh
```

El script actualiza el código, instala dependencias, regenera el cliente de Prisma, aplica migraciones, ejecuta el seed (sin borrar solicitudes ni cambiar la disponibilidad ya marcada), recompila, reinicia el servicio y vuelve a validar y recargar NGINX.

Si quieres hacerlo a mano:

```bash
cd /var/www/room-rental
sudo -u roomrental -H git pull --ff-only
sudo -u roomrental -H npm ci --legacy-peer-deps
sudo -u roomrental -H npx prisma generate
sudo -u roomrental -H npx prisma migrate deploy
sudo -u roomrental -H npm run build
sudo systemctl restart room-rental
```

Logs y estado:

```bash
journalctl -u room-rental -f         # logs de la aplicación en vivo
journalctl -u room-rental -n 100
sudo systemctl restart room-rental
sudo systemctl status nginx
sudo journalctl -u nginx -n 50
```

### Cambiar la contraseña del administrador

```bash
cd /var/www/room-rental
sudo -u roomrental -H env ADMIN_PASSWORD='la-nueva-contraseña' npx tsx scripts/set-admin-password.ts
```

Mínimo 12 caracteres. Usa el email de `ADMIN_EMAIL` de `.env`. Las sesiones abiertas siguen siendo válidas hasta que caduquen.

### Copias de seguridad

Los datos (pisos, habitaciones, solicitudes) están en PostgreSQL:

```bash
sudo -u postgres pg_dump --data-only roomrental > solicitudes.sql
```

Una copia completa de la base de datos:

```bash
sudo -u postgres pg_dump roomrental > roomrental-$(date +%F).sql
```

Los datos de pisos y habitaciones ya editados están en PostgreSQL. Las fotos subidas desde el panel están en `storage/uploads`; incluye esa carpeta en las copias de seguridad:

```bash
sudo tar -C /var/www/room-rental -czf storage-uploads-$(date +%F).tar.gz storage/uploads
```

### Añadir otra aplicación al mismo servidor

Cada aplicación debe usar su propio usuario, su propio puerto libre en `127.0.0.1` y su propia unidad systemd. Como Tailscale solo da certificado al nombre de la máquina, las aplicaciones comparten hostname y se separan por ruta (o se publican con otro servidor de NGINX si se necesita otro subdominio de la tailnet). Un ejemplo de ruta extra en NGINX:

```nginx
location /otra-app/ {
    proxy_pass http://127.0.0.1:3006/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Antes de elegir un puerto, comprueba que esté libre con `ss -tlnp`.

## Solución de problemas

| Síntoma | Qué mirar |
| --- | --- |
| `setup.sh` acaba en «La aplicacion no responde» | `journalctl -u room-rental -n 50`; revisa `.env` y el puerto 3005. |
| El build falla con «can't reach database» | `DATABASE_URL` en `/var/www/room-rental/.env` y `systemctl status postgresql`. |
| Error `EROFS` en el journal | Añade la ruta afectada a `ReadWritePaths` en `room-rental.service` y ejecuta `systemctl daemon-reload`; `setup.sh` ya crea `.next/cache`, `.next/server` y `storage/uploads`. |
| El panel devuelve «No autorizado» siempre | `JWT_SECRET` en `.env` (mínimo 32 caracteres) y reinicia `room-rental`. |
| El navegador no abre `https://<nombre>.ts.net` | Que el dispositivo esté conectado a Tailscale, `tailscale status`, `sudo nginx -t`, `systemctl status nginx` y `sudo journalctl -u nginx -n 50`. |
| `nginx -t` falla al ejecutar `setup.sh` | Revisa el error que muestra; el script restaura la configuración anterior y no recarga. |
| El certificado no se renueva | `sudo journalctl -u room-rental-cert -n 50` y que HTTPS esté habilitado en Tailscale. |
| `tailscale cert` falla | `tailscale status` debe estar conectado y el nombre debe ser el de la máquina. Revisa que HTTPS Certificates esté activado en la consola de Tailscale. |
| Prisma dice que falta el cliente | Ejecuta `npm run db:generate` como `roomrental` (el script ya lo hace). |
