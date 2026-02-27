# WhatsApp Notification API

Servicio independiente que expone una **API REST** para enviar notificaciones por **WhatsApp** desde uno o varios backends. Cada backend obtiene un token por empresa (companyId), crea canales (uno por sesión/número de WhatsApp), vincula el canal (QR o código de vinculación) y envía mensajes mediante cola (BullMQ) con reintentos y TTL.

**Características principales:**

- **Multitenancy:** cada petición se asocia a un `companyId` (UUID) que viene en el JWT; los canales y jobs son por empresa.
- **Canales:** un canal = una sesión WhatsApp. Puedes tener varios canales por empresa.
- **Notificaciones en cola:** al enviar una notificación se encola un job; el worker procesa y reintenta en caso de fallo; opcionalmente se puede marcar como enviado manualmente.
- **Persistencia:** PostgreSQL para canales, auth state de Baileys y jobs; Redis para la cola.
- **WebSocket (opcional):** para recibir en tiempo real eventos de QR disponible y cambio de estado del canal (Socket.IO, namespace `/ws`).

---

## Prerrequisitos

- **Node.js 18+** o **Bun**
- **Docker** y **Docker Compose** (PostgreSQL, Redis, opcionalmente pgAdmin)
- **Git**

---

## Instalación y ejecución

### 1. Clonar e instalar

```bash
git clone <repository-url>
cd whatsapp-notification-api
bun install
```

### 2. Variables de entorno

Copia `env.example` a `.env` (o `.env.development`) y rellena los valores. **Requeridos:**

| Variable | Descripción |
|----------|-------------|
| `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` | PostgreSQL |
| `REDIS_HOST`, `REDIS_PORT` | Redis (cola BullMQ) |
| `JWT_SECRET` | Secreto para firmar JWTs (mín. 32 caracteres) |
| `TOKEN_ISSUER_SECRET` | Solo quien envíe este valor en `X-Token-Issuer-Key` puede pedir un token en POST /auth (mín. 32 caracteres) |
| `ENCRYPTION_KEY` | Clave de cifrado (mín. 32 caracteres) |

Opcionales: `PORT` (default 3000), `NODE_ENV`.

### 3. Base de datos y Redis

```bash
bun run db:start
# Migraciones (si aplica)
bun run migration:run
```

### 4. Arrancar la API

```bash
bun run start:dev
```

La API quedará en `http://localhost:3000` (o el `PORT` configurado).

---

## Resumen de la API

Todas las respuestas exitosas tienen esta forma (interceptor global):

```json
{
  "status": true,
  "statusCode": 200,
  "message": "Success",
  "data": { ... }
}
```

El payload útil está siempre en **`data`**. En errores (4xx/5xx), `status` es `false` y el cuerpo puede incluir `message` de validación o detalle del error.

| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| POST | /auth | X-Token-Issuer-Key | Obtener JWT (projectName, companyId) |
| GET | /health | No | Health check |
| GET | /ws-info | No | Info del WebSocket |
| POST | /channels | Bearer | Crear canal WhatsApp |
| GET | /channels | Bearer | Listar canales |
| GET | /channels/:id/qr | Bearer | Obtener QR para vincular WhatsApp |
| POST | /channels/:id/pairing-code | Bearer | Solicitar código de vinculación |
| GET | /channels/:id/status | Bearer | Estado del canal |
| GET | /channels/:id/contingency-links | Bearer | Enlaces de contingencia |
| POST | /channels/:id/reconnect | Bearer | Forzar reconexión |
| POST | /channels/:id/unpair | Bearer | Desvincular dispositivo |
| DELETE | /channels/:id | Bearer | Eliminar canal |
| POST | /notifications | Bearer | Encolar notificación |
| GET | /notifications/:jobId/status | Bearer | Estado del job |
| PATCH | /notifications/:jobId/status | Bearer | Marcar como MANUALLY_SENT |

---

## Implementación en un backend (guía para integración)

Esta sección describe **paso a paso** cómo integrar este servicio en tu backend para que un desarrollador o un LLM pueda implementarlo sin ambigüedades.

### Requisitos previos en tu backend

- Poder hacer HTTP (fetch, axios, etc.) a la URL base del servicio (ej. `https://notifications.midominio.com`).
- Tener dos secretos configurados solo en el backend (nunca en el frontend):
  - **TOKEN_ISSUER_SECRET:** el mismo valor que `TOKEN_ISSUER_SECRET` del .env del servicio de notificaciones. Se usa solo para obtener el JWT.
  - **JWT / API token:** el token que devuelve POST /auth. Se guarda en env (ej. `NOTIFICATION_SERVICE_API_KEY`) y se envía en todas las peticiones protegidas.

### Paso 1: Obtener el token (una vez por proyecto/empresa)

- **Endpoint:** `POST {{base_url}}/auth`
- **Headers obligatorios:**
  - `Content-Type: application/json`
  - `X-Token-Issuer-Key: <TOKEN_ISSUER_SECRET>` (el valor de tu variable de entorno, no el JWT).
- **Body (JSON):**
  - `projectName` (string, obligatorio): identificador legible del backend (ej. `"rifaexpress-backend"`).
  - `companyId` (string, obligatorio): UUID v4 de la empresa/tenant (ej. `"550e8400-e29b-41d4-a716-446655440000"`). Este mismo ID se usará como dueño de canales y notificaciones.
- **Respuesta exitosa (200):** el cuerpo está envuelto en `{ status, statusCode, message, data }`. El **JWT está en `data.data`** (string). Es decir: `response.body.data.data` es el token.
- **Qué hacer:** guardar ese string en una variable de entorno del backend (ej. `NOTIFICATION_SERVICE_API_KEY`). Ese token se usará en el header `Authorization: Bearer <token>` en todos los endpoints siguientes. No hace falta llamar a /auth en cada request; el token puede renovarse solo cuando se despliegue de nuevo o se invalide.

Si recibes **401**: comprueba que `X-Token-Issuer-Key` coincide exactamente con `TOKEN_ISSUER_SECRET` del servicio.

### Paso 2: Crear un canal

- **Endpoint:** `POST {{base_url}}/channels`
- **Headers:**
  - `Content-Type: application/json`
  - `Authorization: Bearer <token>` (el obtenido en el paso 1).
- **Body (JSON):**
  - `displayName` (string, opcional): nombre legible del canal.
- **Respuesta exitosa (201):** `data` contiene al menos:
  - `channelId` (string, UUID): usar este ID en todas las operaciones sobre este canal (QR, pairing, status, notificaciones).
  - `status` (string): p. ej. `CONNECTING`, `QR_PENDING`, `CONNECTED`.
  - `message` (string): texto descriptivo.

Guarda **`data.channelId`** en tu base de datos o configuración por canal; lo necesitarás para obtener el QR, pedir pairing code y enviar notificaciones.

### Paso 3: Vincular el canal (WhatsApp)

Para WhatsApp hay dos formas de vincular:

**Opción A – QR**

- **Endpoint:** `GET {{base_url}}/channels/{{channelId}}/qr`
- **Headers:** `Authorization: Bearer <token>`
- **Respuesta exitosa (200):** `data.qr` (string, base64 de la imagen del QR), `data.expiresAt` (ISO string). Si el canal ya está conectado o no hay QR disponible, el servicio puede devolver 404.
- **Implementación:** exponer en tu backend una ruta que llame a este endpoint y devuelva el QR (o la URL de la imagen) para mostrarla en tu frontend; renovar cuando expire (consultar de nuevo /qr o usar WebSocket si implementas cliente Socket.IO para el evento `channel.qr_available`).

**Opción B – Código de vinculación**

- **Endpoint:** `POST {{base_url}}/channels/{{channelId}}/pairing-code`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer <token>`
- **Body (JSON):** `phoneNumber` (string, 10–16 dígitos, con código de país, ej. `"584125501208"`).
- **Respuesta exitosa (200):** `data.pairingCode` (string). El usuario introduce ese código en WhatsApp > Dispositivos vinculados > Vincular con número.

Para saber cuándo el canal está listo: **GET** `{{base_url}}/channels/{{channelId}}/status` (en `data.status` verás `CONNECTED`) o suscribirte al WebSocket y escuchar el evento de estado.

### Paso 4: Enviar una notificación

- **Endpoint:** `POST {{base_url}}/notifications`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer <token>`
- **Body (JSON):**
  - `channelId` (string, UUID, obligatorio): el ID del canal creado en el paso 2.
  - `recipient` (string, obligatorio): número con código de país (máx. 20 caracteres).
  - `message` (string, obligatorio): texto del mensaje (máx. 4096 caracteres).
  - `priority` (número, opcional): 1–5.
  - `customTtlMs` (número, opcional): TTL en ms.
- **Respuesta exitosa (201):** `data` incluye al menos:
  - `jobId` (string, UUID): para consultar el estado del envío.
  - `status`, `channelStatus`, `ttlMs`, `expiresAt`.

Guarda **`data.jobId`** si quieres mostrar el estado del envío al usuario o reintentar/marcar manualmente.

### Paso 5 (opcional): Consultar estado del job y marcar como enviado manualmente

- **Estado del job:** `GET {{base_url}}/notifications/{{jobId}}/status` con `Authorization: Bearer <token>`. En `data` obtienes `jobId`, `status`, `channelType`, `recipient`, `queuedAt`, `deliveredAt`, `expiresAt`, `error`.
- **Marcar como enviado manualmente:** si el job sigue en `QUEUED` y lo enviaste por otro medio, puedes hacer `PATCH {{base_url}}/notifications/{{jobId}}/status` con body `{ "status": "MANUALLY_SENT" }` y `Authorization: Bearer <token>`.

### Variables de entorno que debe tener tu backend

- `NOTIFICATION_SERVICE_BASE_URL`: URL base del servicio (ej. `https://notifications.midominio.com`).
- `NOTIFICATION_SERVICE_TOKEN_ISSUER_SECRET`: secreto para POST /auth (mismo valor que `TOKEN_ISSUER_SECRET` del servicio).
- `NOTIFICATION_SERVICE_API_KEY`: JWT devuelto por POST /auth; se envía como `Authorization: Bearer <NOTIFICATION_SERVICE_API_KEY>` en todos los endpoints protegidos.
- `NOTIFICATION_SERVICE_COMPANY_ID`: UUID v4 de la empresa; se envía en el body de POST /auth como `companyId`.

No expongas nunca `NOTIFICATION_SERVICE_TOKEN_ISSUER_SECRET` ni `NOTIFICATION_SERVICE_API_KEY` al frontend.

### Errores habituales y cómo interpretarlos

- **401 Unauthorized:** token faltante, expirado o inválido; o en POST /auth, `X-Token-Issuer-Key` incorrecto. Revisar que el token sea el de `data.data` y que el header sea `Authorization: Bearer <token>`.
- **403 Forbidden:** el recurso (p. ej. canal) no pertenece al `companyId` del token. El `sub` del JWT debe coincidir con el companyId del canal.
- **404 Not Found:** recurso inexistente (canal, job) o QR no disponible (canal ya conectado o sin QR pendiente).
- **400 Bad Request:** validación fallida (body con campos faltantes, tipos incorrectos, UUID inválido, etc.). Revisar el mensaje en el cuerpo de la respuesta.

### Resumen de flujo para implementar en código

1. Al desplegar o al iniciar el backend (o en un job periódico de refresco): llamar a **POST /auth** con `X-Token-Issuer-Key` y body `{ projectName, companyId }`; guardar `response.body.data.data` como API key.
2. Al dar de alta un nuevo canal en tu app: llamar a **POST /channels** con body `{ type, displayName?, ... }`; guardar `response.body.data.channelId`.
3. Para vincular WhatsApp: llamar a **GET /channels/:channelId/qr** o **POST /channels/:channelId/pairing-code** según el flujo; mostrar QR o código al usuario.
4. Para enviar un mensaje: llamar a **POST /notifications** con `{ channelId, recipient, message, ... }`; opcionalmente guardar `response.body.data.jobId` y consultar **GET /notifications/:jobId/status** o usar **PATCH** para marcar como enviado manualmente.

Con esto, un desarrollador o un LLM puede implementar la integración en un backend sin depender de suposiciones sobre rutas, cuerpos o ubicación del token.

---

## WebSocket (opcional)

Para recibir en tiempo real el QR y los cambios de estado del canal:

- **URL:** `{{base_url}}/ws` (Socket.IO).
- **Autenticación:** al conectar, enviar el JWT en `auth.token` o en header `Authorization: Bearer <token>`.
- **Suscribirse a un canal:** emitir evento `subscribe` con payload `{ channelId: "<uuid>" }`.
- **Eventos que emite el servidor:** `channel.qr_available` (cuando hay QR), `channel.status` (cambios de estado), `channel.pairing_code` (código de vinculación).

Detalles adicionales: **GET** `{{base_url}}/ws-info` (ruta pública).

---

## Base de datos y cola

- **PostgreSQL:** canales, auth state de Baileys por canal, jobs de notificación (TypeORM).
- **Redis:** cola BullMQ para el procesamiento de notificaciones con reintentos.

Comandos: `bun run db:start`, `bun run db:stop`, `bun run db:reset` (reset borra datos).

---

## WhatsApp / Baileys

- Se usa **@whiskeysockets/baileys@6.6.0**. La sesión se persiste en PostgreSQL (no en archivos).
- Tras escanear el QR, WhatsApp puede cerrar con **515 (restart required)**; el servicio reconecta automáticamente.
- Para evitar problemas tras reconexión (p. ej. "No session record"), se recomienda usar como destinatario el **número de teléfono** (con código de país) en lugar de identificadores LID cuando sea posible.
- Este servicio usa una librería no oficial (Baileys). Úsalo respetando los términos de uso de WhatsApp.

---

## Testing y scripts

```bash
bun run test          # Tests unitarios
bun run test:cov      # Con cobertura
bun run test:e2e      # E2E
bun run lint          # Linter
bun run build         # Compilar para producción
bun run start:prod    # Ejecutar producción
```

---

## Diagramas

### Arquitectura: quién se conecta y qué hay dentro

```mermaid
flowchart TB
  subgraph clientes["Clientes (tus backends)"]
    B1[Backend A<br/>rifaexpress]
    B2[Backend B<br/>otro proyecto]
  end

  subgraph api["WhatsApp Notification API"]
    REST[REST API<br/>/auth, /channels, /notifications]
    WS[WebSocket<br/>/ws - eventos en tiempo real]
    Workers[Workers BullMQ<br/>un worker por canal]
    Baileys[Baileys<br/>sesión WhatsApp por canal]
  end

  subgraph persistencia["Persistencia"]
    PG[(PostgreSQL<br/>canales, auth state, jobs)]
    Redis[(Redis<br/>cola de notificaciones)]
  end

  B1 -->|"Bearer JWT"| REST
  B1 -.->|"opcional: auth.token"| WS
  B2 -->|"Bearer JWT"| REST

  REST --> PG
  REST --> Redis
  Workers --> Redis
  Workers --> Baileys
  Workers --> PG
  Baileys --> PG
  WS --> REST

  Baileys <-->|"Web/WhatsApp"| WA[Servidores WhatsApp]
```

- **Backends**: obtienen un JWT con `POST /auth` (header `X-Token-Issuer-Key` + body `projectName`, `companyId`) y usan ese token como `Authorization: Bearer` en el resto de peticiones.
- **REST**: crea canales, devuelve QR/pairing, encola notificaciones, consulta estado.
- **WebSocket**: opcional; para recibir `channel.qr_available`, `channel.status`, `notification.delivered`/`failed`.
- **Workers**: consumen la cola (Redis); por cada job llaman a Baileys para enviar el mensaje; cooldown y rate limit por destinatario.
- **PostgreSQL**: canales, credenciales/sesión de Baileys por canal, registro de jobs.

### Flujo de integración: del token al primer mensaje

```mermaid
sequenceDiagram
  participant Backend as Tu backend
  participant API as API REST
  participant WS as WebSocket
  participant Cola as Redis (cola)
  participant Worker as Worker
  participant Baileys as Baileys
  participant WA as WhatsApp

  Note over Backend,WA: 1. Obtener token (una vez por proyecto)
  Backend->>API: POST /auth<br/>X-Token-Issuer-Key, { projectName, companyId }
  API-->>Backend: 200 { data: { data: "JWT" } }
  Note over Backend: Guardar JWT en env (Bearer para todo)

  Note over Backend,WA: 2. Crear canal y vincular WhatsApp
  Backend->>API: POST /channels { displayName? }<br/>Authorization: Bearer JWT
  API-->>Backend: 201 { channelId, status, message }
  Backend->>API: GET /channels/:id/qr<br/>Bearer JWT
  API-->>Backend: 200 { qr, expiresAt }
  Backend->>Backend: Mostrar QR al usuario
  Backend->>WA: Usuario escanea QR en WhatsApp
  WA->>Baileys: Conexión vinculada
  Baileys->>API: connection open

  Note over Backend,WA: 3. Enviar notificación
  Backend->>API: POST /notifications<br/>{ channelId, recipient, message }
  API->>Cola: encolar job
  API-->>Backend: 201 { jobId, status, ... }
  Cola->>Worker: job disponible
  Worker->>Worker: cooldown / rate limit
  Worker->>Baileys: sendMessage(jid, text)
  Baileys->>WA: enviar mensaje
  WA-->>Baileys: OK
  Worker->>API: actualizar job DELIVERED
  Backend->>API: GET /notifications/:jobId/status
  API-->>Backend: 200 { status: "DELIVERED", ... }
```

Orden típico: **token** → **crear canal** → **obtener QR** (o pairing code) → usuario vincula el número en WhatsApp → cuando el canal está **CONNECTED**, el backend hace **POST /notifications**; el job se procesa en segundo plano y puede consultarse con **GET /notifications/:jobId/status**.

---

## Colección Bruno

En la carpeta **bruno** hay una colección para probar la API. Ver **bruno/README.md** para uso y variables de entorno (base_url, token_issuer_key, company_id, api_key, channel_id, job_id).
