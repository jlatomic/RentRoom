# Pisos · Habitaciones en alquiler

Aplicación web para un propietario particular: una zona pública con los pisos y sus habitaciones, un formulario de solicitud de información por habitación y un panel de administración para dar de alta y de baja pisos y habitaciones, deshabilitarlos, editar sus datos, gestionar fotografías, precios, fechas de disponibilidad y solicitudes.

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
- [Copias de seguridad](#copias-de-seguridad)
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
    (panel)/rooms/               Alta, baja y edición de pisos, habitaciones y fotos
    (panel)/leads/               Solicitudes
    (panel)/backups/             Copias de seguridad y restauración
  uploads/[file]/route.ts        Sirve las fotos subidas desde el panel
  api/
    auth/login, auth/logout, auth/me
    leads/                       POST /pisos/api/leads
    rooms/[id]/availability      PATCH
    leads/[id]/status            PATCH
    admin/stats, admin/rooms, admin/leads
    admin/properties             POST (crear piso)
    admin/properties/[id]        PATCH y DELETE
    admin/rooms                  POST (crear habitación)
    admin/rooms/[id]             PATCH y DELETE
    admin/rooms/[id]/photos      POST y PATCH
    admin/properties/[id]/photos POST y PATCH
    admin/backups                GET/PUT, status, test, run y restore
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
  backup-agent.ts                Cliente del agente local de copias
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
  room-rental-backup-agent.cjs   Agente de copias y restauración (systemd)
  room-rental-backup-schedule.cjs  Horarios, frecuencias y validación
  room-rental-backup-agent.service  Servicio del agente de copias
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
- `/pisos/admin/rooms`: alta, baja, deshabilitado y edición de pisos y habitaciones. Con **Nuevo piso** se crea un piso (después se le añaden habitaciones y fotos) y con **Nueva habitación** se añade una habitación a un piso. Cada piso permite cambiar título, dirección, ciudad, código postal, descripción, servicios y normas, además de sus fotos. Cada habitación permite cambiar nombre, descripción, precio mensual, superficie, características, disponibilidad, fecha `Disponible desde` y fotos.
- `/pisos/admin/leads`: solicitudes recibidas, con filtro por estado, desplegable para pasarlas a Pendiente, Contactada o Descartada y enlaces para responder por email o llamar por teléfono. La aplicación no envía avisos ni confirmaciones automáticas por correo: la solicitud se guarda aquí y el administrador responde manualmente al interesado desde su propio correo. El formulario público indica que se responderá por email o teléfono.
- `/pisos/admin/backups`: copias de seguridad. Permite configurar el destino (en el propio servidor o en otra máquina por SSH, con sus credenciales), la hora, la frecuencia (diaria, semanal o mensual), el número de copias a conservar, probar la conexión, lanzar una copia, ver las copias disponibles y restaurarlas. Ver [Copias de seguridad](#copias-de-seguridad).

### Alta, baja y deshabilitado

- **Nuevo piso** crea el piso con los datos básicos y lo muestra en la web si está marcado **Visible en la web**.
- **Nueva habitación** crea la habitación dentro de un piso. El nombre, precio y superficie son obligatorios.
- El check **Visible en la web** de cada piso y de cada habitación es el que permite *deshabilitarlos* sin borrar datos. Un piso deshabilitado oculta también todas sus habitaciones. Una habitación deshabilitada no aparece en la home, ni en la ficha del piso, ni admite solicitudes.
- **Eliminar piso** y **Eliminar habitación** borran el registro y las fotos subidas asociadas. Si el piso o la habitación tienen solicitudes (`Lead`), la API responde `409` y el panel pide deshabilitar en su lugar: así no se pierde el historial de solicitudes.
- Al eliminar un piso se eliminan en cascada sus habitaciones (solo si ninguna tiene solicitudes).
- La web pública filtra siempre por `is_active`: la home solo lista pisos y habitaciones activos, la ficha del piso devuelve `404` si el piso está deshabilitado y `POST /pisos/api/leads` rechaza habitaciones o pisos deshabilitados.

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

`storage/uploads` debe ser escribible por el usuario `roomrental`. `deploy/setup.sh` crea la carpeta con los permisos correctos y `deploy/room-rental.service` la incluye en `ReadWritePaths`. Las copias de seguridad incluyen esta carpeta además de PostgreSQL (ver [Copias de seguridad](#copias-de-seguridad)).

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

NGINX termina TLS en el hostname de Tailscale. El WordPress de staging se publica en `/odon`, Lilians en `/lilians` (la raíz `/` redirige a `/lilians`) y Pisos se publica bajo `/pisos`; NGINX solo reenvía `/pisos` y `/pisos/...` a Next.js. La aplicación sigue escuchando solo en loopback, de modo que no es accesible directamente por IP ni por red local. El tráfico de los dispositivos de la tailnet llega a NGINX a través de Tailscale y el certificado se obtiene con `tailscale cert` para el nombre de la propia máquina.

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
10. Instala y arranca el agente de copias (`room-rental-backup-agent.service`, `/usr/local/sbin/room-rental-backup-agent.cjs` y su módulo de planificación), crea `/etc/room-rental-backup` con un token y la configuración por defecto (copia diaria a las 03:30, 30 copias, destino local), añade `BACKUP_AGENT_TOKEN` al `.env` de la aplicación, retira el antiguo timer `room-rental-backup.timer` si existía y comprueba que el agente responde en `127.0.0.1:3010`.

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

Ese nombre es el de la máquina en Tailscale (`tailscale status` lo muestra). Tailscale solo emite certificados para el nombre de la propia máquina, así que no se puede usar un nombre inventado como `habitaciones.<tailnet>.ts.net`. El WordPress de staging está en `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net/odon/`, Lilians en `/lilians` y la raíz redirige a `/lilians`.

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

El panel **Copias** (`/pisos/admin/backups`) gestiona las copias de la base de datos y de las fotos subidas, su programación, el destino (incluida otra máquina por SSH) y la restauración. `setup.sh` instala el agente que lo hace posible; no hay que editar archivos a mano.

#### Qué se guarda y dónde

Contenido de cada copia:

| Archivo | Contenido |
| --- | --- |
| `database.dump` | Volcado completo de PostgreSQL con `pg_dump --format=custom`: pisos, habitaciones, rutas de fotos, solicitudes, administradores y migraciones. |
| `uploads.tar.gz` | Fotos subidas desde el panel (`storage/uploads`). Las fotos originales de `public/images` están en git. |
| `manifest.json` | Fecha, host, base de datos, versión de `pg_dump`, tamaños, SHA-256 y número de fotos. |
| `SHA256SUMS` | Sumas de comprobación de los archivos anteriores. |

El destino se configura en el propio panel:

- **Sin servidor remoto** (campo vacío): las copias se guardan en `/var/backups/room-rental/room-rental-AAAA-MM-DD-HHMMSS/`, en el propio servidor. Es el destino por defecto.
- **Con servidor remoto**: se copian por **SSH/SFTP** a la máquina indicada, en la carpeta remota elegida, usando el usuario y la contraseña que se guardan en el panel. El panel usa esas mismas credenciales para listar y restaurar las copias.

En ambos casos la carpeta de cada copia es privada (`700`) y los archivos `600`; una copia se construye y verifica en una carpeta temporal y solo entonces se publica con su nombre final, así que nunca aparece una copia incompleta como válida. El `.env` no se incluye (contiene secretos): guarda una copia de ese archivo por separado. Si el destino remoto falla al subir, se conserva una copia local de emergencia en `/var/backups/room-rental` y el error queda registrado.

#### Programación y retención

En **Copias → Programación** se configura:

- **Activar copias automáticas**: si se desmarca, solo se ejecutan las copias lanzadas a mano.
- **Frecuencia**: cada día, cada semana (eligiendo el día de la semana) o cada mes (eligiendo el día del mes; si el mes es más corto, se hace el último día).
- **Hora del backup**: en hora de España (`Europe/Madrid`).
- **Copias a conservar**: número de copias que se mantienen en el destino. Tras cada copia nueva se borran las más antiguas que sobren.

Si el servidor estaba apagado a la hora prevista, la copia se recupera al arrancar el agente. Valor inicial: diaria a las 03:30, 30 copias, destino local.

El agente (`room-rental-backup-agent.service`) es un servicio systemd independiente que escucha solo en `127.0.0.1:3010`, con un token compartido con la aplicación. Se instala con `setup.sh`. Configuración y estado:

- `/etc/room-rental-backup/config.json`: programación, retención y destino, incluida la contraseña SSH. Solo root (`600`).
- `/etc/room-rental-backup/token`: token del agente.
- `/var/lib/room-rental-backup/state.json`: última copia, última restauración y estado en curso.

La contraseña SSH nunca se devuelve al navegador: la API solo indica si hay una guardada y, al guardar, dejarla en blanco conserva la actual. La conexión es SSH con contraseña y no se fija una huella de host concreta; usa una máquina y una red de confianza. La copia de versiones anteriores basada en `room-rental-backup.timer` se sustituye por este agente; las copias locales existentes se conservan y aparecen en la lista cuando el destino es local.

#### Ejecutar, listar y restaurar desde el panel

- **Ejecutar copia ahora**: lanza una copia inmediata (manual) sin esperar a la programación. El estado y el progreso se actualizan en la propia página.
- **Probar conexión**: comprueba las credenciales y la carpeta remota sin guardar la configuración (en local comprueba que el directorio es escribible).
- **Copias disponibles**: lista las copias del destino actual con fecha, tamaño y número de fotos.
- **Restaurar** (en cada copia): pide confirmación y ejecuta la restauración completa:
  1. Descarga la copia del destino y verifica `SHA256SUMS`.
  2. Guarda un volcado de seguridad del estado actual de la base de datos.
  3. Detiene `room-rental`, restaura la base de datos con `pg_restore --clean --if-exists --role=roomrental_user` y aplica las migraciones pendientes con `prisma migrate deploy`.
  4. Sustituye `storage/uploads` por el contenido de la copia; las fotos anteriores se conservan en `storage/uploads.antes-restaurar-<fecha>` (puedes borrarlas cuando compruebes la restauración).
  5. Arranca `room-rental` y comprueba que responde.
  6. Si algo falla antes de terminar, intenta revertir la base de datos y las fotos al estado previo y vuelve a arrancar la aplicación.

La web deja de responder unos segundos durante la restauración; la página del panel reintenta automáticamente y muestra el resultado al recuperar la conexión. Los cambios posteriores a la copia restaurada se pierden.

También se puede ver el estado del agente y sus logs:

```bash
systemctl status room-rental-backup-agent
sudo journalctl -u room-rental-backup-agent -n 50 --no-pager
```

Verificar una copia local:

```bash
sudo bash -c 'cd /var/backups/room-rental/room-rental-AAAA-MM-DD-HHMMSS && sha256sum -c SHA256SUMS && pg_restore --list database.dump | head'
```

Restauración manual (si el panel no estuviera disponible). Para una copia local:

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

Si la copia está en la otra máquina, descárgala antes con `scp` o `sftp` y aplica los mismos pasos. Para probar una copia sin tocar la base actual, restáurala en una base temporal con `createdb -O roomrental_user roomrental_restore` y `pg_restore --no-owner --no-privileges --role=roomrental_user -d roomrental_restore`.

#### Copia fuera del servidor

Configurar un destino remoto es la forma recomendada de tener una copia fuera del servidor: si el servidor se pierde, la copia está en la otra máquina. Si usas solo el destino local, `/var/backups/room-rental` está en el mismo disco que la base de datos y no protege frente a la pérdida del servidor; copia esa carpeta a otro equipo con regularidad, por ejemplo desde tu ordenador:

```bash
rsync -a --delete picaderos@100.67.36.99:/var/backups/room-rental/ ./backups-pisos/
```

En el destino remoto, la carpeta remota se crea si no existe. Usa una cuenta SSH con acceso restringido a esa carpeta (por ejemplo, un usuario dedicado o una contraseña específica) y limita el acceso por red a la tailnet o a la IP del servidor.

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
| El panel de copias dice que el agente no está configurado o no responde | `systemctl status room-rental-backup-agent` y `sudo journalctl -u room-rental-backup-agent -n 50`; comprueba que `BACKUP_AGENT_TOKEN` está en `/var/www/room-rental/.env` y reinicia `room-rental` y el agente. |
| La copia falla | Mira el mensaje en **Copias → Estado** y `sudo journalctl -u room-rental-backup-agent -n 80`; comprueba que `pg_dump` y `pg_restore` estén instalados y que quede espacio en `/var/backups/room-rental` o en el destino remoto. |
| No aparecen copias nuevas | En **Copias** revisa que las copias automáticas estén activadas, la hora (Europe/Madrid) y la próxima ejecución; `systemctl status room-rental-backup-agent` debe estar activo. Lanza una copia manual con **Ejecutar copia ahora**. |
| No se puede conectar con el destino remoto | Revisa servidor, puerto, usuario, contraseña y carpeta remota con **Probar conexión**; que el usuario SSH tenga escritura en esa ruta y que el servidor llegue a la otra máquina. La contraseña guardada no se muestra: si cambió, escríbela de nuevo. |
| `pg_restore` falla al restaurar | El agente intenta revertir al estado previo. Revisa `sudo journalctl -u room-rental-backup-agent -n 80`; comprueba que exista el rol `roomrental_user` y que la copia tenga `SHA256SUMS` válidas. |
