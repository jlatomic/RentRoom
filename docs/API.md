# API de Pisos

Todas las rutas devuelven y aceptan JSON. Los nombres de los campos coinciden con los del modelo de datos (`prisma/schema.prisma`).

## Autenticación

| Ruta | Método | Acceso | Descripción |
| --- | --- | --- | --- |
| `/api/auth/login` | POST | Público | Valida email y contraseña contra `AdminUser` (bcrypt) y crea la sesión. |
| `/api/auth/logout` | POST | Público | Borra la cookie de sesión. |
| `/api/auth/me` | GET | Administrador | Devuelve el usuario de la sesión actual. |

### Cómo funciona la sesión

- `POST /api/auth/login` firma un JWT (HS256, `JWT_SECRET`, caduca a las 8 horas) y lo devuelve de dos formas: en una cookie `admin_session` (`HttpOnly`, `Secure` en producción, `SameSite=Strict`) y en el cuerpo de la respuesta (`token`).
- Las rutas protegidas aceptan el token en la cabecera `Authorization: Bearer <token>` o, como alternativa, en la cookie. La cookie es HttpOnly, así que el JavaScript del navegador no puede leerla: el panel usa la cabecera `Bearer` justo después de iniciar sesión y la cookie en el resto de peticiones del mismo origen.
- Las páginas de `/admin/**` se protegen además con `proxy.ts` (el middleware de Next.js 16), que valida el JWT en cada petición y redirige a `/admin/login` si es inválido o ha caducado.
- Tras 8 intentos fallidos desde la misma IP, el login devuelve `429` durante 10 minutos.

### POST /api/auth/login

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

### POST /api/leads

Crea una solicitud (`Lead`) con estado `PENDING` para una habitación disponible.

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

Errores: `400` con `{ "error": "...", "fields": { "email": "Escribe un email válido." } }`, `404` (la habitación no existe), `409` (la habitación no está disponible).

## Administración (requieren sesión)

| Ruta | Método | Descripción |
| --- | --- | --- |
| `/api/admin/stats` | GET | Métricas del dashboard. |
| `/api/admin/rooms` | GET | Habitaciones agrupadas por piso. |
| `/api/admin/leads` | GET | Solicitudes, la más reciente primero. |
| `/api/rooms/[id]/availability` | PATCH | Marca o desmarca la disponibilidad de una habitación. |
| `/api/leads/[id]/status` | PATCH | Cambia el estado de una solicitud. |

Todas devuelven `401` con `{ "error": "No autorizado. Vuelve a iniciar sesión." }` si el token falta, es inválido o ha caducado.

### GET /api/admin/stats

```json
{
  "total_properties": 4,
  "total_rooms": 21,
  "available_rooms": 10,
  "unavailable_rooms": 11,
  "pending_leads": 2,
  "contacted_leads": 1,
  "discarded_leads": 0
}
```

### GET /api/admin/rooms

```json
[
  {
    "id": "uuid",
    "title": "Delicias Derecha",
    "city": "Madrid",
    "rooms": [
      { "id": "uuid", "name": "Habitación 1", "monthly_price": 430, "size_sqm": 8, "is_available": true }
    ]
  }
]
```

### GET /api/admin/leads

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

### PATCH /api/rooms/[id]/availability

Petición: `{ "is_available": false }`
Respuesta `200`: `{ "id": "uuid", "is_available": false }`
Errores: `400` (falta `is_available` o no es booleano), `404` (habitación no encontrada).

Tras guardar, se revalida la caché de la página de inicio para que el contador de habitaciones disponibles se actualice al instante (además de la revalidación automática cada 60 segundos).

### PATCH /api/leads/[id]/status

Petición: `{ "status": "CONTACTED" }` (valores: `PENDING`, `CONTACTED`, `DISCARDED`)
Respuesta `200`: `{ "id": "uuid", "status": "CONTACTED" }`
Errores: `400` (estado inválido), `404` (solicitud no encontrada).

## Ejemplos con curl

```bash
# Iniciar sesión y guardar la cookie
curl -i -c cookies.txt -X POST http://127.0.0.1:3005/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"tu-contraseña"}'

# Métricas con la cabecera Bearer
curl http://127.0.0.1:3005/api/admin/stats -H "Authorization: Bearer $TOKEN"

# Marcar una habitación como no disponible (con la cookie)
curl -b cookies.txt -X PATCH http://127.0.0.1:3005/api/rooms/<uuid>/availability \
  -H 'Content-Type: application/json' -d '{"is_available":false}'

# Enviar una solicitud
curl -X POST http://127.0.0.1:3005/api/leads \
  -H 'Content-Type: application/json' \
  -d '{"room_id":"<uuid>","full_name":"Ana García","email":"ana@example.com","phone":"600123456","desired_move_in_date":"2027-01-15"}'
```
