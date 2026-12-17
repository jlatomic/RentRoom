# Pisos · Habitaciones en alquiler

Aplicación web para un propietario particular: una zona pública con los pisos y sus habitaciones, un formulario de solicitud de información por habitación y un panel de administración para gestionar la disponibilidad y las solicitudes.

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

## Stack

| Capa | Tecnología |
| --- | --- |
| Frontend | Next.js 16 (App Router) + Tailwind CSS 4 |
| Renderizado | Home con ISR (`revalidate = 60`), detalle del piso con SSR, panel de administración con CSR |
| Backend | API Routes de Next.js (Node.js) |
| Base de datos | PostgreSQL |
| ORM | Prisma 7 (cliente TypeScript + `@prisma/adapter-pg`) |
| Autenticación | JWT (HS256, `jose`) en cookie HttpOnly; contraseña con bcrypt (`bcryptjs`) |
| Imágenes | `next/image` (WebP) sobre `/public/images` |
| Despliegue | systemd + Caddy + Tailscale, sin Docker ni PM2 |

## Estructura del proyecto

```
app/
  (public)/                      Zona pública
    page.tsx                     Home (ISR, revalidate = 60)
    properties/[id]/page.tsx     Detalle del piso (SSR)
  admin/
    (auth)/login/page.tsx        Login
    (panel)/dashboard/           Métricas
    (panel)/rooms/               Disponibilidad por habitación
    (panel)/leads/               Solicitudes
  api/
    auth/login, auth/logout, auth/me
    leads/                       POST /api/leads
    rooms/[id]/availability      PATCH
    leads/[id]/status            PATCH
    admin/stats, admin/rooms, admin/leads
  error.tsx, not-found.tsx, robots.ts, icon.svg
components/
  public/                        Tarjetas, galería, formulario de solicitud
  admin/                         Vistas del panel
  ui/                            Botones, campos, insignias, iconos
lib/
  prisma.ts, queries.ts          Acceso a datos
  auth.ts                        Firma y verificación del JWT
  validation.ts                  Validación compartida (cliente y servidor)
  admin-api.ts                   Cliente fetch del panel
prisma/
  schema.prisma                  Property, Room, Lead, AdminUser
  seed.ts, seed-data.ts          Datos iniciales
  migrations/
proxy.ts                         Middleware: protege /admin/**
deploy/                          systemd, Caddy y script de instalación
docs/API.md                      Endpoints de la API
public/images/
  properties/<piso>/             Fotos y plano de cada piso
  rooms/<piso>/habitacion-N/     Fotos de cada habitación
scripts/set-admin-password.ts    Cambia la contraseña del administrador
```

## Ejecución local

Requisitos: Node.js 22 o superior y PostgreSQL 14 o superior en local.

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

3. Crear las tablas, cargar los datos y arrancar:

   ```bash
   npx prisma migrate dev
   npx prisma db seed
   npm run dev
   ```

Abre <http://localhost:3000>. El panel está en <http://localhost:3000/admin/login>.

Scripts útiles:

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` y `npm start` | Build de producción y arranque. |
| `npm run lint` | ESLint. |
| `npm run typecheck` | Comprobación de tipos. |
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

## Datos: qué carga el seed y qué tienes que revisar

`prisma/seed.ts` lee `prisma/seed-data.ts` y crea:

- El administrador (`AdminUser`).
- Tus 4 pisos y sus 21 habitaciones: **Delicias Izquierda** (6), **Delicias Derecha** (6), **Antracita** (7) y **Cartagena** (2). Hay 10 habitaciones marcadas como disponibles y 11 como no disponibles, a modo de estado inicial.

El enunciado pedía 2 pisos y 6 habitaciones de ejemplo. Como el repositorio ya contenía los datos y las fotos de tus cuatro pisos, el seed carga directamente los reales. Si quieres el catálogo de ejemplo, deja solo dos pisos en `seed-data.ts` y ejecuta `npm run db:seed` tras vaciar las tablas.

El seed es repetible: no borra solicitudes, no sobrescribe la contraseña de un administrador que ya existe y no cambia la disponibilidad de habitaciones que ya están en la base de datos (la que marques en el panel se conserva).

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

Cambios y avisos sobre el material original:

- Las fotos de **Habitación 5 y Habitación 6 de Delicias Izquierda son los mismos tres archivos** (posible error al copiar). Revisa la carpeta `public/images/rooms/delicias-izquierda/habitacion-6/` y sustituye los archivos por las fotos correctas; no hace falta tocar la base de datos.
- Las carpetas `Antracita/`, `Cartagena/`, `DeliciasDerecha/` y `DeliciasIzquierda/` del raíz son el material original. Su contenido ya está copiado y renombrado en `public/images`, y están excluidas de git.

Para cambiar un dato, edita `prisma/seed-data.ts` y ejecuta `npm run db:seed`.

## Panel de administración

- `/admin/login`: email y contraseña. El middleware (`proxy.ts`) valida el JWT en cada petición a `/admin/**` y redirige aquí si es inválido o ha caducado (la sesión dura 8 horas).
- `/admin/dashboard`: pisos, habitaciones totales, disponibles y solicitudes pendientes.
- `/admin/rooms`: habitaciones agrupadas por piso, con un interruptor por habitación.
- `/admin/leads`: solicitudes con filtro por estado y desplegable para pasarlas a Pendiente, Contactada o Descartada.

Cambiar la contraseña: define `ADMIN_PASSWORD` con la nueva contraseña (mínimo 12 caracteres) y ejecuta el script. Conserva en `.env` el email del administrador en `ADMIN_EMAIL`:

```bash
ADMIN_PASSWORD='mi-nueva-contraseña' npm run admin:password
```

Las sesiones que ya estuvieran abiertas siguen siendo válidas hasta que caduquen.

## Fotografías

No hay subida desde el panel: las imágenes son archivos estáticos.

```
public/images/properties/<piso>/          fotos del piso y plano.jpg
public/images/rooms/<piso>/habitacion-N/  fotos de la habitación (1.jpg, 2.jpg...)
```

Las rutas están en `photos` dentro de `prisma/seed-data.ts`. La primera foto de un piso es la que aparece en la tarjeta de la home. Si sustituyes un archivo por otro con el mismo nombre no necesitas tocar la base de datos; si añades fotos nuevas, añade su ruta al seed y ejecuta `npm run db:seed`. `next/image` las sirve optimizadas en WebP y con carga diferida.

## API

Endpoints, cuerpos de petición, respuestas y códigos de error en [docs/API.md](docs/API.md).

## Despliegue en Ubuntu 24

Objetivo: la app escucha solo en `127.0.0.1:3005`, gestionada por systemd; Caddy es el único punto de entrada HTTPS en un subdominio de la tailnet y PostgreSQL es la instancia nativa del servidor.

### 0. Estado del servidor (192.168.0.200, comprobado el 2026-12-12)

| Elemento | Estado |
| --- | --- |
| Sistema | Ubuntu 24.04.5, 4 núcleos, 12 GB de RAM |
| Node.js | v20.20.2 en `/usr/bin/node` (sirve tal cual; no hace falta instalar nada) |
| PostgreSQL | 18.7 activo en `localhost:5432` |
| Base de datos | **Ya creada**: rol `roomrental_user` (sin `CREATEDB`) y base `roomrental`, en UTF-8. Sin tablas todavía. |
| Caddy | v2.11.9, con el módulo de Tailscale. Su Caddyfile es todavía el de fábrica (solo `:80`). |
| Tailscale | Activo, HTTPS habilitado. Nombre de la máquina: `picaderos-akoya-p5206-f-c015.tailf47365.ts.net` |
| Puerto 3005 | Libre |

### 1. Preparativos

```bash
sudo apt update && sudo apt install -y git curl
systemctl status postgresql          # debe estar activo
command -v node                      # /usr/bin/node
```

Node.js 20.9 o superior es requisito de Next.js 16. En otro servidor sin esa versión, instala la 22 LTS (el binario queda en `/usr/bin/node`, la ruta que usa el servicio):

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

### 2. Opción A: instalación automática (recomendada)

En tu copia local del proyecto tienes `.env.server`, generado para este servidor: contiene la contraseña real de la base de datos, un `JWT_SECRET` y la contraseña inicial del administrador. No está en git. Súbelo como `.env` justo después de clonar:

```bash
sudo git clone https://github.com/usuario/pisos.git /var/www/room-rental
sudo cp .env.server /var/www/room-rental/.env && sudo chmod 600 /var/www/room-rental/.env
sudo bash deploy/setup.sh https://github.com/usuario/pisos.git
```

El script es idempotente: detecta el código y el `.env`, deja la base de datos como está (solo sincroniza la contraseña del rol con la de `DATABASE_URL`), instala dependencias, ejecuta migraciones y seed, compila e instala el servicio. Si no hubiera `.env`, generaría uno nuevo con contraseñas aleatorias.

La contraseña inicial del administrador es el valor de `ADMIN_PASSWORD` del `.env`. Cámbiala tras el primer inicio de sesión.

Si prefieres hacerlo a mano, sigue los pasos 3 a 7.

### 3. Base de datos

Ya está creada (ver [estado del servidor](#0-estado-del-servidor-1921680200-comprobado-el-2026-12-12)). En otro servidor se crearía así:

```bash
sudo -u postgres psql
```

```sql
CREATE ROLE roomrental_user LOGIN PASSWORD 'una-contraseña-larga';
CREATE DATABASE roomrental OWNER roomrental_user ENCODING 'UTF8' TEMPLATE template0;
```

En producción el rol **no** necesita `CREATEDB` (solo se usa en local para `prisma migrate dev`).

### 4. Usuario, código y entorno

```bash
sudo useradd --system --home-dir /var/www/room-rental --shell /usr/sbin/nologin roomrental
sudo git clone https://github.com/usuario/pisos.git /var/www/room-rental
sudo chown -R roomrental:roomrental /var/www/room-rental
```

Crea `/var/www/room-rental/.env` con `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL` y `ADMIN_PASSWORD`, y protégelo:

```bash
sudo nano /var/www/room-rental/.env
sudo chown roomrental:roomrental /var/www/room-rental/.env && sudo chmod 600 /var/www/room-rental/.env
openssl rand -base64 48            # valor para JWT_SECRET
```

### 5. Comprobar que el puerto 3005 está libre

```bash
ss -tlnp | grep ':3005 '           # no debe devolver nada
ss -tlnp                           # lista completa de puertos en escucha
```

Si 3005 ya lo usa otra aplicación, cambia el puerto en `deploy/room-rental.service` (`-p`) y en el `Caddyfile`, y elige un puerto que no aparezca en esa lista.

### 6. Dependencias, base de datos y build

```bash
cd /var/www/room-rental
sudo -u roomrental -H npm ci                 # completo, sin --omit=dev: el build y el seed se ejecutan en el servidor
sudo -u roomrental -H npx prisma migrate deploy   # crea las tablas y genera el cliente Prisma
sudo -u roomrental -H npx prisma db seed
sudo -u roomrental -H npm run build           # necesita DATABASE_URL: prerenderiza la home
```

`npm ci` instala las dependencias del proyecto; no requiere compiladores nativos.

### 7. Servicio systemd

```bash
sudo install -m 644 /var/www/room-rental/deploy/room-rental.service /etc/systemd/system/room-rental.service
sudo systemctl daemon-reload
sudo systemctl enable --now room-rental
systemctl status room-rental
curl -I http://127.0.0.1:3005/       # HTTP/1.1 200 OK
```

Comprueba el aislamiento:

```bash
ss -tlnp | grep 3005                # debe escuchar solo en 127.0.0.1:3005
```

La unidad incluye hardening básico (sin privilegios nuevos, sistema de archivos de solo lectura salvo `.next/cache` y `.next/server`, sin capabilities, solo tráfico de loopback). Si el journal muestra errores de escritura (`EROFS`), añade la ruta afectada a `ReadWritePaths`.

### 8. Caddy como proxy inverso

En este servidor ya están Tailscale (con HTTPS habilitado) y Caddy con el módulo de Tailscale. `deploy/Caddyfile.example` está ya preparado con los datos reales.

1. Edita `/etc/caddy/Caddyfile`. Añade la opción global `{ tailscale }` al principio del archivo, antes del primer bloque de sitio, y el bloque de sitio de la aplicación al final. Deja el sitio `:80` que ya existe.
2. Valida y recarga:

   ```bash
   sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
   ```

Caddy obtiene y renueva el certificado TLS automáticamente, sin Let's Encrypt ni certificados manuales. No hace falta `tailscale serve`: solo los dispositivos de la tailnet llegan a ese nombre, y `room-rental` no interfiere con los demás servicios.

Abre <https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net> desde un dispositivo conectado a Tailscale.

Tailscale solo emite certificados para el nombre de la propia máquina, así que no se puede usar un nombre inventado como `habitaciones.<tailnet>.ts.net`. Las aplicaciones futuras de este servidor se distinguen por ruta (hay una plantilla en `Caddyfile.example`).

## Actualizaciones y mantenimiento

Logs y estado:

```bash
journalctl -u room-rental -f         # logs en vivo
journalctl -u room-rental -n 100
sudo systemctl restart room-rental
```

Actualizar el código (vuelve a ejecutar los pasos 6 y 7; o el script completo, que también sirve para actualizar):

```bash
cd /var/www/room-rental && sudo -u roomrental -H git pull
sudo -u roomrental -H npm ci && sudo -u roomrental -H npx prisma migrate deploy && sudo -u roomrental -H npm run build
sudo systemctl restart room-rental
```

Copias de seguridad de las solicitudes:

```bash
sudo -u postgres pg_dump --data-only roomrental > solicitudes.sql
```

Añadir otra aplicación a este servidor: repite el patrón (usuario propio, app en `127.0.0.1:<puerto libre>` que no aparezca en `ss -tlnp`, unidad systemd propia) y sirve detrás del mismo nombre de Tailscale, separando por ruta:

```
picaderos-akoya-p5206-f-c015.tailf47365.ts.net {
	handle_path /otra-app/* {
		reverse_proxy 127.0.0.1:<puerto>
	}
	handle {
		reverse_proxy 127.0.0.1:3005
	}
}
```


# Despliegue BDs
He preparado la base de datos en el servidor y he comprobado por SSH que el despliegue previsto encaja; no he desplegado la aplicación ni he tocado Caddy ni systemd.

## Hecho en el servidor (192.168.0.200)
- **Base de datos creada**: rol `roomrental_user` (sin `CREATEDB`, como corresponde en producción) y base `roomrental` en UTF-8, en el PostgreSQL 18.7. Verifiqué que se puede conectar con ese usuario; las tablas aún no existen, las crea el despliegue.
- **`.env.server` en tu copia local**: contiene la contraseña real de esa base de datos, un `JWT_SECRET` y la contraseña inicial del administrador. Está excluido de git; es el archivo que subes al servidor como `.env`.

## Lo que encontré al mirar el servidor
- **Node.js 20.20.2 ya instalado** en `/usr/bin/node`, que es la versión mínima que pide Next.js 16; no hay que instalar nada.
- **El puerto 3005 está libre.**
- **Tailscale está activo y con HTTPS habilitado.**
- **El hostname no puede ser `habitaciones.<tailnet>.ts.net`.** Tailscale solo emite certificados para el nombre de la propia máquina, así que la web se publicará en `https://picaderos-akoya-p5206-f-c015.tailf47365.ts.net`. Para las aplicaciones futuras de ese servidor hay que separar por ruta.
- **El Caddyfile es el de fábrica** (solo un `:80` con `file_server`), no uno con otras aplicaciones. Caddy sí trae el módulo de Tailscale, pero hay que añadirle la opción global `{ tailscale }`.

Con esto ajusté `deploy/Caddyfile.example` con los datos reales y la sección de despliegue del `README.md`.

## Lo que queda por hacer
1. Subir el proyecto a un repositorio git, que ahora mismo no existe.
2. En el servidor, clonar, copiar `.env.server` como `/var/www/room-rental/.env` y ejecutar `sudo bash deploy/setup.sh <url-del-repo>`. Los comandos exactos están en el README.
3. Añadir al `/etc/caddy/Caddyfile` la opción global `{ tailscale }` al principio y el bloque de sitio de la aplicación, y recargar Caddy.

`deploy/setup.sh` solo está revisado sintácticamente; la primera vez que se ejecute de verdad será en ese paso 2.

También quité del final del `README.md` mi mensaje anterior, que estaba pegado ahí.

Las contraseles que me has pasado están solo en este chat; no las he escrito en ningún archivo del proyecto.

