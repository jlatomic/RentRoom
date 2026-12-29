# API de Pisos

La aplicación Next.js se publica bajo el `basePath` **`/pisos`**. Todas las rutas de este documento incluyen ese prefijo. En local la base es `http://localhost:3000/pisos`; en producción, `https://<nombre-tailscale>/pisos`.

Las rutas de datos devuelven y aceptan JSON. Las subidas de fotos usan `multipart/form-data`. Los nombres de los campos coinciden con los del modelo de datos (`prisma/schema.prisma`).

## Autenticación

| Ruta | Método | Acceso | Descripción |
| --- | --- | --- | --- |
| `/pisos/api/auth/login` | POST | Público | Valida email y contraseña contra `AdminUser` (bcrypt) y crea la sesión. |
| `/pisos/api/auth/logout` | POST | Público | Borra la cookie de sesión. |
| `/pisos/api/auth/me` | GET | Administrador | Devuelve el usuario de la sesión actual. |

### Cómo funciona la sesión

- `POST /pisos/api/auth/login` firma un JWT (HS256, `JWT_SECRET`, caduca a las 8 horas) y lo devuelve de dos formas: en una cookie `admin_session` (`HttpOnly`, `Secure` en producción, `SameSite=Strict`) y en el cuerpo de la respuesta (`token`).
- Las rutas protegidas aceptan el token en la cabecera `Authorization: Bearer <token>` o, como alternativa, en la cookie. La cookie es HttpOnly, así que el JavaScript del navegador no puede leerla: el panel usa la cabecera `Bearer` justo después de iniciar sesión y la cookie en el resto de peticiones del mismo origen.
- Las páginas de `/pisos/admin/**` se protegen además con `proxy.ts` (el middleware de Next.js 16), que valida el JWT en cada petición y redirige a `/pisos/admin/login` si es inválido o ha caducado.
- Tras 8 intentos fallidos desde la misma IP, el login devuelve `429` durante 10 minutos. La IP se toma de `X-Real-IP` (la fija NGINX).

### POST /pisos/api/auth/login

Petición:

```json
{ "email": "admin@example.com", "password": "..." }
```

Respuesta `200` (con `Set-Cookie`):

```json
{ "token": "<jwt>", "user": { "id": "uuid", "email": "admin@example.com" } }
```

Errores: `400` (campos inválidos, con `fields`), `401` (credenciales incorrectas), `429` (demasiados intentos).

## Zona pública

### POST /pisos/api/leads

Crea una solicitud (`Lead`) con estado `PENDING` para una habitación con `is_available` a `true`. Si la habitación tiene una fecha `available_from` futura, la solicitud se admite igualmente: la fecha es informativa y la habitación sigue admitiendo personas interesadas. La habitación y su piso deben estar activos (`is_active: true`).

La solicitud se guarda en la base de datos y aparece en **Solicitudes** del panel. Esta ruta no envía ningún email ni notificación automática: el administrador es quien responde al interesado por email o teléfono usando los datos de la solicitud.

Petición:

```json
{
  "room_id": "uuid",
  "full_name": "Ana García",
  "email": "ana@example.com",
  "phone": "+34 600 123 456",
  "desired_move_in_date": "2027-01-15",
  "message": "Texto opcional"
}
```

Validación (servidor y cliente comparten las mismas reglas):

| Campo | Regla |
| --- | --- |
| `room_id` | UUID válido. |
| `full_name` | Obligatorio, de 2 a 100 caracteres. |
| `email` | Obligatorio, formato de email. |
| `phone` | Obligatorio, de 7 a 15 dígitos (se permiten `+`, espacios, guiones y paréntesis). |
| `desired_move_in_date` | Obligatoria, formato `AAAA-MM-DD`, hoy o posterior (hora de España). |
| `message` | Opcional, máximo 2000 caracteres. |

Respuesta `201`:

```json
{ "id": "uuid", "status": "PENDING" }
```

Errores: `400` con `{ "error": "...", "fields": { "email": "Escribe un email válido." } }`, `404` (la habitación no existe), `409` (la habitación no está disponible o está deshabilitada, o su piso está deshabilitado).

## Administración (requieren sesión)

| Ruta | Método | Descripción |
| --- | --- | --- |
| `/pisos/api/admin/stats` | GET | Métricas del dashboard. |
| `/pisos/api/admin/rooms` | GET / POST | Catálogo completo (incluidos pisos y habitaciones deshabilitados) o alta de una habitación. |
| `/pisos/api/admin/leads` | GET | Solicitudes, la más reciente primero, con el email y el teléfono para responder manualmente. |
| `/pisos/api/admin/properties` | POST | Crea un piso. |
| `/pisos/api/admin/properties/[id]` | PATCH / DELETE | Edita o elimina un piso. |
| `/pisos/api/admin/rooms/[id]` | PATCH / DELETE | Edita o elimina una habitación. |
| `/pisos/api/admin/properties/[id]/photos` | POST / PATCH | Sube fotos o reordena/elimina las del piso. |
| `/pisos/api/admin/rooms/[id]/photos` | POST / PATCH | Sube fotos o reordena/elimina las de la habitación. |
| `/pisos/api/rooms/[id]/availability` | PATCH | Marca o desmarca la disponibilidad de una habitación. |
| `/pisos/api/leads/[id]/status` | PATCH | Cambia el estado de una solicitud. |
| `/pisos/api/admin/backups` | GET / PUT | Estado, lista de copias y configuración de las copias de seguridad. |
| `/pisos/api/admin/backups/status` | GET | Estado del agente de copias, para sondear. |
| `/pisos/api/admin/backups/test` | POST | Prueba la conexión con el destino de copias. |
| `/pisos/api/admin/backups/run` | POST | Lanza una copia manual. |
| `/pisos/api/admin/backups/restore` | POST | Restaura una copia del destino actual. |

Todas devuelven `401` con `{ "error": "No autorizado. Vuelve a iniciar sesión." }` si el token falta, es inválido o ha caducado.

### GET /pisos/api/admin/stats

```json
{
  "total_properties": 4,
  "total_rooms": 21,
  "active_properties": 4,
  "active_rooms": 21,
  "available_rooms": 10,
  "unavailable_rooms": 11,
  "pending_leads": 2,
  "contacted_leads": 1,
  "discarded_leads": 0
}
```

`total_*` cuenta todos los registros, incluidos los deshabilitados. `active_properties` y `active_rooms` cuentan los que tienen `is_active: true` (y, en el caso de las habitaciones, cuyo piso también está activo). `available_rooms` cuenta solo habitaciones disponibles, activas y de piso activo; `unavailable_rooms` es `active_rooms - available_rooms`.

### GET /pisos/api/admin/rooms

```json
[
  {
    "id": "uuid",
    "title": "Delicias Derecha",
    "address": "Calle Ejemplo 1",
    "city": "Madrid",
    "postal_code": "28001",
    "description": "Piso exterior con seis habitaciones.",
    "common_amenities": ["Cocina equipada", "Lavadora"],
    "house_rules": "No fumar en el piso.",
    "is_active": true,
    "photos": ["/images/properties/delicias-derecha/salon.jpg"],
    "rooms": [
      {
        "id": "uuid",
        "name": "Habitación 1",
        "description": "Habitación exterior muy luminosa.",
        "monthly_price": 430,
        "size_sqm": 8,
        "features": ["Cama individual", "Exterior"],
        "is_available": true,
        "is_active": true,
        "available_from": "2027-02-01",
        "photos": ["/images/rooms/delicias-derecha/habitacion-1/1.jpg"]
      }
    ]
  }
]
```

### POST /pisos/api/admin/properties

Crea un piso. Mismos campos que el `PATCH` de un piso; `title` es obligatorio e `is_active` también (booleano; normalmente `true`). El piso se crea sin fotos.

Respuesta `201`: `{ "id": "uuid" }`. Errores: `400` con `fields`, `401`.

### DELETE /pisos/api/admin/properties/[id]

Elimina un piso y sus habitaciones. Si alguna solicitud (`Lead`) del piso existe, responde `409` y no borra nada: en ese caso hay que deshabilitar el piso con `PATCH` (`is_active: false`).

Respuesta `200`: `{ "id": "uuid" }`. Errores: `401`, `404`, `409`.

### PATCH /pisos/api/admin/properties/[id]

Actualiza los datos del piso. Campos obligatorios: `title` e `is_active` (booleano). Campos opcionales: `address`, `city`, `postal_code`, `description`, `common_amenities` (array de strings, máximo 30) y `house_rules`.

Petición:

```json
{
  "title": "Delicias Derecha",
  "address": "Calle Ejemplo 1",
  "city": "Madrid",
  "postal_code": "28001",
  "description": "Piso exterior con seis habitaciones.",
  "common_amenities": ["Cocina equipada", "Lavadora"],
  "house_rules": "No fumar en el piso.",
  "is_active": true
}
```

Respuesta `200`: `{ "id": "uuid" }`. Errores: `400` con `fields`, `404`.

Con `is_active: false` el piso y todas sus habitaciones dejan de mostrarse en la web pública y de admitir solicitudes, sin borrar ningún dato.

### POST /pisos/api/admin/rooms

Crea una habitación dentro de un piso. Campos: `property_id` (UUID del piso), `name`, `monthly_price`, `size_sqm`, `features` (array), `is_available`, `available_from` (`AAAA-MM-DD` o `null`) e `is_active` (booleano). La habitación se crea sin fotos.

```json
{
  "property_id": "uuid-del-piso",
  "name": "Habitación 8",
  "description": "Habitación exterior.",
  "monthly_price": 450,
  "size_sqm": 10,
  "features": ["Cama doble", "Exterior"],
  "is_available": true,
  "is_active": true,
  "available_from": null
}
```

Respuesta `201`: `{ "id": "uuid" }`. Errores: `400` con `fields`, `404` si el piso no existe.

### PATCH /pisos/api/admin/rooms/[id]

Actualiza una habitación. Campos: `name`, `description`, `monthly_price`, `size_sqm`, `features` (array de strings, máximo 30), `is_available`, `available_from` (`AAAA-MM-DD` o `null`) e `is_active` (booleano, obligatorio).

```json
{
  "name": "Habitación 1",
  "description": "Habitación exterior muy luminosa.",
  "monthly_price": 430,
  "size_sqm": 8,
  "features": ["Cama individual", "Exterior"],
  "is_available": true,
  "is_active": true,
  "available_from": "2027-02-01"
}
```

`available_from` se muestra en la web como «Disponible desde». Si la habitación tiene `is_available` a `true`, se puede solicitar aunque la fecha sea futura.

Con `is_active: false` la habitación deja de mostrarse en la web pública y de admitir solicitudes, sin borrar ningún dato. El piso sigue visible con el resto de habitaciones.

Respuesta `200`: `{ "id": "uuid" }`. Errores: `400` con `fields` (precio, superficie, fecha, etc.), `404`.

### DELETE /pisos/api/admin/rooms/[id]

Elimina una habitación y sus fotos subidas. Si la habitación tiene solicitudes (`Lead`), responde `409` y no borra nada: hay que deshabilitarla con `PATCH` (`is_active: false`).

Respuesta `200`: `{ "id": "uuid" }`. Errores: `401`, `404`, `409`.

### Fotos de pisos y habitaciones

`POST /pisos/api/admin/properties/[id]/photos` y `POST /pisos/api/admin/rooms/[id]/photos`

Sube una o varias fotos mediante `multipart/form-data` con el campo `files`. Formatos admitidos: JPG, PNG y WebP, máximo 10 MB por foto y 10 fotos por petición. La respuesta es `{ "photos": ["/uploads/uuid.jpg"] }`, con las fotos nuevas añadidas al final.

`PATCH /pisos/api/admin/properties/[id]/photos` y `PATCH /pisos/api/admin/rooms/[id]/photos`

Recibe `{ "photos": ["/images/...", "/uploads/uuid.jpg"] }`. Solo se permiten rutas que ya pertenezcan a la ficha. Sirve para reordenar, eliminar y definir la portada: **la primera foto de la lista es la foto de portada o perfil**. Las fotos subidas que se quitan de la lista se borran de `storage/uploads`; las fotos originales de `public/images` no se borran del disco.

Respuesta `200`: `{ "photos": [...] }`. Errores: `400` (lista inválida, archivo no permitido o demasiado grande), `401`, `404`.

Las fotos subidas se sirven públicamente en `/pisos/uploads/[file]`.

### GET /pisos/api/admin/leads

```json
[
  {
    "id": "uuid",
    "full_name": "Ana García",
    "email": "ana@example.com",
    "phone": "+34 600 123 456",
    "desired_move_in_date": "2027-01-15",
    "message": null,
    "status": "PENDING",
    "created_at": "2026-12-12T10:30:00.000Z",
    "room_name": "Habitación 1",
    "property_title": "Delicias Derecha"
  }
]
```

### PATCH /pisos/api/rooms/[id]/availability

Petición: `{ "is_available": false }`
Respuesta `200`: `{ "id": "uuid", "is_available": false }`
Errores: `400` (falta `is_available` o no es booleano), `404` (habitación no encontrada).

Tras guardar, se revalida la caché de la página de inicio para que el contador de habitaciones disponibles se actualice al instante (además de la revalidación automática cada 60 segundos).

### PATCH /pisos/api/leads/[id]/status

Petición: `{ "status": "CONTACTED" }` (valores: `PENDING`, `CONTACTED`, `DISCARDED`)
Respuesta `200`: `{ "id": "uuid", "status": "CONTACTED" }`
Errores: `400` (estado inválido), `404` (solicitud no encontrada).

### Copias de seguridad

Estas rutas hablan con el agente local `room-rental-backup-agent` (`127.0.0.1:3010`), que es quien ejecuta las copias y las restauraciones. Si el agente no está configurado o no responde, devuelven `503`; si ya hay una copia o restauración en curso, `409`.

#### GET /pisos/api/admin/backups

Devuelve el estado (`config`, `state`, `next_run_at`, `timezone`, `mode`, `storage`) y la lista de copias del destino actual:

```json
{
  "config": {
    "schedule": { "enabled": true, "frequency": "daily", "time": "03:30", "weekday": 1, "day_of_month": 1 },
    "retention": 30,
    "destination": { "host": "", "port": 22, "user": "", "remote_dir": "", "password_set": false }
  },
  "state": {
    "running": null,
    "progress": "",
    "lastBackup": {
      "at": "2026-12-29T11:22:06.059Z",
      "ok": true,
      "message": "Copia completada: ...",
      "backup": "room-rental-20261229-122206",
      "trigger": "programada"
    },
    "lastRestore": null
  },
  "next_run_at": "2026-12-30T02:30:00.000Z",
  "timezone": "Europe/Madrid",
  "mode": "local",
  "storage": "/var/backups/room-rental (local)",
  "server_time": "2026-12-29T11:22:26.000Z",
  "backups": [
    {
      "name": "room-rental-20261229-122206",
      "created_at": "2026-12-29T11:22:06.059Z",
      "size_bytes": 416434359,
      "uploaded_files": 134,
      "source": "local"
    }
  ],
  "backups_error": null
}
```

- `state.running` es `null`, `"backup"` o `"restore"`.
- `backups` procede del destino configurado (`source: "local"` o `"remote"`). Si no se puede listar, `backups_error` indica el motivo.
- La contraseña SSH nunca se devuelve; `password_set` indica si hay una guardada.

#### PUT /pisos/api/admin/backups

Guarda la configuración. Acepta un objeto con la misma forma que `config` (sin `password_set`):

```json
{
  "schedule": { "enabled": true, "frequency": "weekly", "time": "04:15", "weekday": 5, "day_of_month": 1 },
  "retention": 14,
  "destination": {
    "host": "backup.example.com",
    "port": 22,
    "user": "copias",
    "password": "contraseña SSH",
    "remote_dir": "/srv/copias/pisos"
  }
}
```

- `frequency`: `daily`, `weekly` o `monthly`.
- `time`: `HH:MM` en hora de España (`Europe/Madrid`).
- `weekday`: 1 (lunes) a 7 (domingo); se usa con `weekly`.
- `day_of_month`: 1 a 31; se usa con `monthly`. Si el mes es más corto, se hace el último día.
- `retention`: número de copias a conservar, entre 1 y 365. Tras cada copia se borran las más antiguas que sobren.
- `destination.host` vacío significa destino local (`/var/backups/room-rental`); en ese caso se limpian usuario, contraseña y carpeta remota.
- Con destino remoto, `user`, `password` y `remote_dir` (ruta absoluta) son obligatorios. Si `password` se omite o va vacío, se conserva la contraseña guardada.

Respuesta `200` con el estado actualizado (igual que `GET` pero sin `backups`). Errores: `400` (validación), `409` (operación en curso), `503` (agente no disponible).

#### GET /pisos/api/admin/backups/status

Igual que `GET /api/admin/backups` pero sin la lista de copias; sirve para sondear el estado mientras se ejecuta una copia o una restauración. Respuesta `200` con `config`, `state`, `next_run_at`, `timezone`, `mode`, `storage` y `server_time`.

#### POST /pisos/api/admin/backups/test

Prueba el destino con la configuración enviada en el cuerpo (misma forma que el `PUT`; la contraseña es opcional si ya está guardada). En destino local comprueba que el directorio es escribible; en remoto conecta por SSH/SFTP, crea la carpeta si hace falta y escribe un archivo de prueba.

Respuesta `200`: `{ "ok": true, "message": "Conexión correcta con ..." }`. Errores: `400` (configuración inválida), `422` (fallo de conexión), `503`.

#### POST /pisos/api/admin/backups/run

Lanza una copia manual. Respuesta `202`: `{ "ok": true }`. El progreso se consulta con `GET /status` o `GET /backups`. Errores: `409` si ya hay una operación en curso, `503`.

#### POST /pisos/api/admin/backups/restore

Restaura una copia del destino actual. Cuerpo: `{ "backup": "room-rental-AAAA-MM-DD-HHMMSS" }`.

Respuesta `202`: `{ "ok": true }`. La operación es asíncrona: descarga y verifica la copia, guarda un volcado de seguridad, detiene `room-rental`, restaura PostgreSQL y las fotos, arranca la aplicación y deja el resultado en `state.lastRestore`. Durante la restauración la web deja de responder unos segundos y el panel reintenta automáticamente.

Errores: `400` (nombre inválido), `409` (operación en curso), `503` (agente no disponible). Una restauración fallida deja `state.lastRestore.ok` a `false`; el agente intenta revertir la base de datos y las fotos al estado previo.

## Ejemplos con curl

```bash
# Iniciar sesión y obtener el token
curl -s -X POST http://127.0.0.1:3005/pisos/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"tu-contraseña"}'

# Guardar el token en TOKEN (necesita node)
TOKEN=$(curl -s -X POST http://127.0.0.1:3005/pisos/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"tu-contraseña"}' \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{process.stdout.write(JSON.parse(s).token||"")})')

# Métricas con la cabecera Bearer
curl -s http://127.0.0.1:3005/pisos/api/admin/stats -H "Authorization: Bearer $TOKEN"

# Marcar una habitación como no disponible
curl -s -X PATCH http://127.0.0.1:3005/pisos/api/rooms/<uuid>/availability \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"is_available":false}'

# Editar una habitación y su fecha de disponibilidad
curl -s -X PATCH http://127.0.0.1:3005/pisos/api/admin/rooms/<uuid> \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Habitación 1","description":"Habitación exterior.","monthly_price":430,"size_sqm":8,"features":["Exterior"],"is_available":true,"is_active":true,"available_from":"2027-02-01"}'

# Deshabilitar una habitación (deja de mostrarse en la web)
curl -s -X PATCH http://127.0.0.1:3005/pisos/api/admin/rooms/<uuid> \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Habitación 1","description":"Habitación exterior.","monthly_price":430,"size_sqm":8,"features":["Exterior"],"is_available":true,"is_active":false,"available_from":"2027-02-01"}'

# Crear un piso y una habitación
curl -s -X POST http://127.0.0.1:3005/pisos/api/admin/properties \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Piso nuevo","address":"","city":"Madrid","postal_code":"","description":"","common_amenities":[],"house_rules":"","is_active":true}'

curl -s -X POST http://127.0.0.1:3005/pisos/api/admin/rooms \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"property_id":"<uuid-del-piso>","name":"Habitación 1","description":"","monthly_price":450,"size_sqm":10,"features":[],"is_available":true,"is_active":true,"available_from":null}'

# Eliminar una habitación o un piso sin solicitudes (con solicitudes devuelve 409)
curl -s -X DELETE http://127.0.0.1:3005/pisos/api/admin/rooms/<uuid> \
  -H "Authorization: Bearer $TOKEN"
curl -s -X DELETE http://127.0.0.1:3005/pisos/api/admin/properties/<uuid> \
  -H "Authorization: Bearer $TOKEN"

# Subir una foto
curl -s -X POST http://127.0.0.1:3005/pisos/api/admin/rooms/<uuid>/photos \
  -H "Authorization: Bearer $TOKEN" \
  -F 'files=@foto.jpg'

# Poner una foto como portada (la primera de la lista)
curl -s -X PATCH http://127.0.0.1:3005/pisos/api/admin/rooms/<uuid>/photos \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"photos":["/uploads/<archivo>.jpg","/images/rooms/.../1.jpg"]}'

# Enviar una solicitud
curl -s -X POST http://127.0.0.1:3005/pisos/api/leads \
  -H 'Content-Type: application/json' \
  -d '{"room_id":"<uuid>","full_name":"Ana García","email":"ana@example.com","phone":"600123456","desired_move_in_date":"2027-01-15"}'

# Ver el estado y las copias de seguridad
curl -s http://127.0.0.1:3005/pisos/api/admin/backups -H "Authorization: Bearer $TOKEN"

# Configurar copia semanal los viernes a las 04:15 en otra máquina
curl -s -X PUT http://127.0.0.1:3005/pisos/api/admin/backups \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"schedule":{"enabled":true,"frequency":"weekly","time":"04:15","weekday":5,"day_of_month":1},"retention":14,"destination":{"host":"backup.example.com","port":22,"user":"copias","password":"contraseña","remote_dir":"/srv/copias/pisos"}}'

# Lanzar una copia manual y restaurarla (la restauración reinicia la web)
curl -s -X POST http://127.0.0.1:3005/pisos/api/admin/backups/run -H "Authorization: Bearer $TOKEN"
curl -s -X POST http://127.0.0.1:3005/pisos/api/admin/backups/restore \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"backup":"room-rental-20261229-122206"}'
```

> La cookie de sesión es `Secure` en producción. Contra `http://127.0.0.1:3005` conviene usar el token `Bearer`; la cookie se envía sola cuando la aplicación se abre por HTTPS.
