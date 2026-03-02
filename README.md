# WhatsApp Notification API

Servicio independiente que expone una **API REST** para enviar notificaciones por **WhatsApp** desde uno o varios backends. Cada backend obtiene un JWT por proyecto, crea canales (uno por sesión/número de WhatsApp), vincula el canal (QR o código de vinculación) y envía mensajes mediante cola (BullMQ) con reintentos y TTL.

**Características principales:**

- **Multitenancy:** el `companyId` (UUID de la empresa) se pasa en el body de cada request a canales/notificaciones; el JWT solo identifica el proyecto origen (`projectName`).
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

Tras `bun install` se ejecuta `patch-package` (postinstall), que aplica un parche a `@whiskeysockets/baileys` para usar plataforma MACOS en lugar de WEB en el registro. Esto evita el error "Connection Failure" al generar el QR o usar código de vinculación (WhatsApp rechaza WEB en nuevos emparejamientos). Ver [docs/edge-cases.md](docs/edge-cases.md) § 10.3.

### 2. Variables de entorno

Copia `env.example` a `.env` (o `.env.development`) y rellena los valores. **Requeridos:**

| Variable | Descripción |
|----------|-------------|
| `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` | PostgreSQL |
| `REDIS_HOST`, `REDIS_PORT` | Redis (cola BullMQ) |
| `TOKEN_ISSUER_SECRET` | **Solo para el creador/mantenedor de esta API.** Se usa en `POST /auth` (header `X-Token-Issuer-Key`) para emitir JWTs a los backends. **No se comparte con los backends**. Mín. 32 caracteres. |

**Flujo de credenciales:** tú (dueño de la API) usas `TOKEN_ISSUER_SECRET` para generar JWTs con `POST /auth`. Lo que compartes con cada backend es la **API Key** (el JWT) y la URL base; los backends **no** reciben ni usan el Token Issuer Secret.

Opcionales: `PORT` (default 3000), `NODE_ENV`. Para logs: `BAILEYS_LOG_LEVEL` (`trace`|`debug`|`info`|`warn`|`error`, default `info`); `BAILEYS_DEBUG_MESSAGES=true` registra envío de mensajes a nivel debug (útil en desarrollo, desactivar en producción).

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

### 5. Docker (opcional)

La imagen usa **Bun** (en lugar de Node/npm): más ligero y rápido. Para construir lo más rápido posible, usa **BuildKit** (cache de Bun entre builds; las dependencias no se vuelven a descargar si `package.json` y `bun.lock` no cambian):

```bash
DOCKER_BUILDKIT=1 docker compose build
```

Requisitos para `docker compose up`:

- **`.env`** debe existir en la raíz (el servicio `app` usa `env_file: .env`). Si no existe, las variables no se cargarán.
- **`init.sql`** debe existir si usas el volumen de Postgres (`./init.sql:/docker-entrypoint-initdb.d/init.sql`); si falta, el arranque de Postgres puede fallar o no ejecutar el init.

Para levantar todo: `docker compose up -d`.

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
| POST | /auth | X-Token-Issuer-Key | Obtener JWT — body: `{ projectName }` |
| GET | /health | No | Health check |
| GET | /ws-info | No | Info del WebSocket |
| POST | /channels | Bearer | Crear canal — body: `{ companyId, displayName }` |
| GET | /channels | Bearer | Listar canales — query: `?companyId=uuid` (opcional, lista todos si se omite) |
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
- Tener configurado en el backend (nunca en el frontend):
  - **URL base** del servicio de notificaciones (`NOTIFICATION_SERVICE_BASE_URL`).
  - **API Key (JWT)** que te entrega el responsable de la API de notificaciones (`NOTIFICATION_SERVICE_API_KEY`). Ese JWT se obtiene con POST /auth o en un proceso de setup; **solo el creador de la API tiene el secreto para generarlo** y es quien te comparte el token, no el secreto.

### Paso 1: Obtener la API Key (JWT) para tu backend

La **API Key** es un JWT que te debe proporcionar el **responsable de la API de notificaciones**. Él la genera usando POST /auth (con un secreto que solo él maneja) o mediante un flujo de setup, y te entrega el token listo para usar.

- **Si eres el responsable de la API** y debes generar el JWT para un backend:
  - **Endpoint:** `POST {{base_url}}/auth`
  - **Headers:** `Content-Type: application/json`, `X-Token-Issuer-Key: <TOKEN_ISSUER_SECRET>` (valor de tu .env, **no compartas este secreto**).
  - **Body (JSON):** `{ "projectName": "rifaexpress-backend" }` — solo el nombre del proyecto. El `companyId` va en cada request a canales/notificaciones, no aquí.
  - **Respuesta (200):** el JWT está en `data.data`. Ese valor es lo que compartes con el backend como `NOTIFICATION_SERVICE_API_KEY`.
- **Si integras un backend:** pide al responsable de la API la **API Key (JWT)** y la URL base; configúralas como `NOTIFICATION_SERVICE_API_KEY` y `NOTIFICATION_SERVICE_BASE_URL`. Usa el JWT en `Authorization: Bearer <token>` en todas las peticiones protegidas. No necesitas ni debes tener el Token Issuer Secret.

### Paso 2: Crear un canal

- **Endpoint:** `POST {{base_url}}/channels`
- **Headers:**
  - `Content-Type: application/json`
  - `Authorization: Bearer <token>` (el obtenido en el paso 1).
- **Body (JSON):**
  - `companyId` (string, UUID v4, **obligatorio**): identifica la empresa/tenant dueña del canal. El backend que usa el servicio es responsable de gestionar la relación entre empresa y canal.
  - `displayName` (string, **obligatorio**, máx. 100 caracteres): nombre del canal (ej. "Ventas", "Soporte").
- **Respuesta exitosa (201):** `data` contiene:
  - `channelId` (string, UUID): **único identificador global del canal**. Guárdalo en tu base de datos; se usa en todas las operaciones sobre ese canal (QR, pairing, status, notificaciones).
  - `status` (string): p. ej. `CONNECTING`.
  - `message` (string): texto descriptivo.

> **Diseño:** el servicio actúa como conector puro. La lógica de negocio (cuántos canales por empresa, nombres únicos, etc.) es responsabilidad del backend que lo integra. El servicio no valida unicidad de `displayName` por empresa.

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

| Variable | Descripción |
|----------|-------------|
| `NOTIFICATION_SERVICE_BASE_URL` | URL base del servicio (ej. `http://localhost:3000` o `https://notifications.midominio.com`). |
| `NOTIFICATION_SERVICE_API_KEY` | **JWT** que te entrega el responsable de la API (obtenido por él vía POST /auth o setup). Se envía como `Authorization: Bearer <NOTIFICATION_SERVICE_API_KEY>` en todos los endpoints protegidos. **Este es el valor que se comparte con los backends.** |
| `NOTIFICATION_SERVICE_COMPANY_ID` | UUID v4 de la empresa. Se envía en el body de `POST /channels` y `POST /notifications`. El JWT no lo lleva — el `companyId` identifica la empresa en cada operación concreta. |

**Importante:** el **Token Issuer Secret** (`TOKEN_ISSUER_SECRET` en el .env de la API) es **solo para el creador de la API de notificaciones**; no se comparte con los backends. Los backends solo reciben y usan `NOTIFICATION_SERVICE_API_KEY` (el JWT). No expongas la API Key al frontend.

### Errores habituales y cómo interpretarlos

- **401 Unauthorized:** token faltante, expirado o inválido; o en POST /auth, `X-Token-Issuer-Key` incorrecto. Revisar que el token sea el de `data.data` y que el header sea `Authorization: Bearer <token>`.
- **403 Forbidden:** el recurso (canal) no pertenece al `companyId` enviado en el body, o el proyecto no tiene acceso.
- **404 Not Found:** recurso inexistente (canal, job) o QR no disponible (canal ya conectado o sin QR pendiente).
- **400 Bad Request:** validación fallida (body con campos faltantes, tipos incorrectos, UUID inválido, etc.). Revisar el mensaje en el cuerpo de la respuesta.

### Caso: canal desconectado y Reconnect “no da QR” (sesión eliminada en el teléfono)

Cuando el usuario eliminó la sesión del dispositivo en WhatsApp por error, el canal puede seguir registrado pero en `DISCONNECTED`. Al pulsar "Reconectar" (POST /channels/:id/reconnect) la reconexión puede fallar y GET /channels/:id/qr devuelve 404 (no hay QR). El sistema, al detectar que la sesión no se puede revalidar, **borra la información de sesión** (no el canal) para permitir generar un QR nuevo.

**Pasos a implementar en el frontend:**

1. Mostrar el canal en estado `DISCONNECTED` (por GET /channels/:id/status o evento WebSocket `channel.status`).
2. El usuario pulsa **Reconectar**. Tu backend llama **POST** `{{base_url}}/channels/{{channelId}}/reconnect` con `Authorization: Bearer <token>`.
3. La API responde 200 con `status: "CONNECTING"`. Si tras unos segundos el canal sigue en `DISCONNECTED` (por status o por evento `channel.status`), asumir que la sesión no pudo revalidarse (p. ej. fue eliminada en el teléfono).
4. Mostrar mensaje al usuario: *"No se pudo reconectar. Si eliminaste el dispositivo en WhatsApp, vuelve a pulsar **Reconectar** para generar un nuevo código QR."*
5. El usuario pulsa **Reconectar** de nuevo. La API habrá borrado la sesión antigua (automáticamente tras el fallo anterior) y esta vez iniciará una sesión sin credenciales; se generará un QR.
6. Obtener el QR con **GET** `{{base_url}}/channels/{{channelId}}/qr` (o esperar el evento WebSocket `channel.qr_available`) y mostrarlo para que el usuario escanee.
7. Opcional: ofrecer un botón **"Desvincular y mostrar QR nuevo"** que llame a **POST** `{{base_url}}/channels/{{channelId}}/unpair`; así el usuario no tiene que esperar al fallo de reconexión para obtener un QR nuevo.

Más detalle en [docs/edge-cases.md](docs/edge-cases.md) (sección 3.3).

### Resumen de flujo para implementar en código

1. **API Key:** el responsable de la API te entrega el JWT (o lo generas tú con `POST /auth` si eres el dueño). Lo guardas en `NOTIFICATION_SERVICE_API_KEY` y lo usas como `Authorization: Bearer <token>`.
2. Al dar de alta un nuevo canal: **`POST /channels`** con body `{ companyId, displayName }`; guardar `data.channelId`.
3. Para vincular WhatsApp: **`GET /channels/:channelId/qr`** o **`POST /channels/:channelId/pairing-code`**; mostrar QR o código al usuario.
4. Para enviar un mensaje: **`POST /notifications`** con `{ channelId, recipient, message, ... }`; opcionalmente guardar `data.jobId` y consultar **`GET /notifications/:jobId/status`** o **`PATCH`** para marcar como enviado manualmente.

Con esto, un desarrollador o un LLM puede implementar la integración en un backend sin depender de suposiciones sobre rutas, cuerpos o ubicación del token.

---

## WebSocket (opcional)

El servicio expone eventos en tiempo real mediante **Socket.IO** (namespace `/ws`). Es la forma recomendada de recibir cambios de estado del canal, límites alcanzados y resultado de envíos sin hacer polling a la API REST.

### Cómo conectarse

| Aspecto | Detalle |
|--------|---------|
| **URL** | `{{base_url}}/ws` (Socket.IO) |
| **Autenticación** | Al conectar, enviar el JWT en `auth.token` (objeto de handshake) o en header `Authorization: Bearer <token>`. Sin token válido la conexión se rechaza con código `4401`. |
| **Suscribirse a un canal** | Emitir evento `subscribe` con payload `{ channelId: "<uuid>" }`. Solo recibirás eventos de los canales a los que te hayas suscrito. |
| **Desuscribirse** | Emitir evento `unsubscribe` con payload `{ channelId: "<uuid>" }`. |
| **Ping / Pong** | Emitir `ping`; el servidor responde con `pong` y `{ timestamp: string }`. |

Info de conexión (pública): **GET** `{{base_url}}/ws-info`.

### Eventos que emite el servidor

Tras suscribirte a un `channelId`, el servidor emite los siguientes eventos a la sala de ese canal. Escucha estos nombres de evento en tu cliente Socket.IO.

#### Canal: QR y vinculación

| Evento | Cuándo se emite | Payload (lo que recibes) |
|--------|------------------|---------------------------|
| `channel.qr_available` | Hay un nuevo QR disponible para escanear. | `{ channelId: string }`. Para obtener la imagen: **GET** `{{base_url}}/channels/:channelId/qr`. |
| `channel.pairing_code` | Se generó un código de vinculación (pairing). | `{ channelId: string, pairingCode: string }`. |
| `channel.status` | Cambio de estado de la sesión WhatsApp (conectada, desconectada, QR pendiente). | `{ status: "CONNECTED" \| "DISCONNECTED" \| "QR_PENDING", phoneNumber?: string }`. |
| `channel.provider_switched` | El proveedor/capa del canal cambió (uso interno). | `{}`. |
| `channel.incoming_event` | Evento entrante (mensaje recibido, presencia/typing, etc.). No se usa cola Redis; solo se reenvía por WS. | `{ event: string, data: unknown }`. `event` puede ser `messages.upsert`, `messages.update`, `chats.update`, etc. |

**Uso típico:** Mostrar badge verde/rojo en el admin según `channel.status` (`CONNECTED` / `DISCONNECTED`) sin refrescar la página. Escuchar `channel.incoming_event` si quieres reaccionar a mensajes entrantes o a que alguien esté escribiendo (presencia).

#### Canal: límites

| Evento | Cuándo se emite | Payload (lo que recibes) |
|--------|------------------|---------------------------|
| `channel.limit_reached` | Se alcanzó un límite de envío (warm-up diario o política Meta por destinatario). | `{ channelId: string, companyId: string, limitType: "warmup" \| "meta_policy", currentCount: number, dailyLimit: number, message: string }`. |

**Uso típico:** Avisar al admin de que no se pueden enviar más mensajes (hasta el siguiente día o hasta que se cumplan las políticas).

#### Notificaciones (envío)

| Evento | Cuándo se emite | Payload (lo que recibes) |
|--------|------------------|---------------------------|
| `notification.delivered` | Un mensaje se entregó correctamente. | `{ jobId: string, recipient: string, deliveredAt: string }`. |
| `notification.failed` | Un envío falló (expirado, rate limit, canal desconectado, error de envío). | `{ jobId: string, recipient: string, error: string, reason: "EXPIRED" \| "SEND_ERROR" \| "CHANNEL_DISCONNECTED" \| "RATE_LIMITED" }`. |

**Uso típico:** Actualizar en tiempo real el estado del job en la UI (entregado / fallido) y mostrar el motivo en errores.

### Resumen: eventos para integración (PRD / backends)

Para que un backend (p. ej. RifaExpress) propague estos eventos al frontend:

1. **Conexión:** Cliente Socket.IO a `{{NOTIFICATION_SERVICE_BASE_URL}}/ws` con el JWT en `auth.token` (o `Authorization: Bearer <token>`).
2. **Suscripción:** Por cada canal de la empresa, `socket.emit('subscribe', { channelId })`.
3. **Escucha:** Registrar listeners para `channel.status`, `channel.limit_reached`, `notification.delivered`, `notification.failed` (y opcionalmente `channel.qr_available`, `channel.pairing_code`).
4. **Propagación al frontend:** Al recibir cualquiera de estos eventos, el backend puede reenviarlos por su propio WebSocket o sistema de notificaciones internas para que el admin vea cambios en tiempo real (badge de sesión, alertas de límite, resultado de envío).

No es necesario hacer polling a **GET /health** para el estado del canal; el WebSocket ya entrega `channel.status`. El endpoint `/health` solo indica que la API responde (`status: "ok"`).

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

- **Backends**: usan un JWT (API Key) que les entrega el responsable de la API. El JWT se genera con `POST /auth` (solo el dueño de la API usa `X-Token-Issuer-Key`); los backends envían ese token como `Authorization: Bearer` en todas las peticiones.
- **REST**: crea canales, devuelve QR/pairing, encola notificaciones, consulta estado.
- **WebSocket**: opcional; para recibir en tiempo real `channel.qr_available`, `channel.status`, `channel.limit_reached`, `notification.delivered`/`failed` (ver sección WebSocket).
- **Workers**: consumen la cola (Redis); por cada job llaman a Baileys para enviar el mensaje; cooldown y rate limit por destinatario.
- **PostgreSQL**: canales, credenciales/sesión de Baileys por canal, registro de jobs.

### Flujo de integración: del token al primer mensaje

```mermaid
sequenceDiagram
  participant Owner as Responsable API
  participant Backend as Tu backend
  participant API as API REST
  participant WS as WebSocket
  participant Cola as Redis (cola)
  participant Worker as Worker
  participant Baileys as Baileys
  participant WA as WhatsApp

  Note over Owner,WA: 1. El responsable de la API genera el JWT (POST /auth) y lo entrega al backend.
  Owner->>API: POST /auth<br/>X-Token-Issuer-Key, { projectName }
  API-->>Owner: 200 { data: { data: "JWT" } }
  Owner->>Backend: Entrega JWT (NOTIFICATION_SERVICE_API_KEY)
  Note over Backend: Backend usa Bearer JWT en todas las peticiones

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

## Edge cases y situaciones límite

Para escenarios que quizá no hayas considerado (canal desconectado con mensajes en cola, WebSocket caído, expiración de jobs, rate limits, eliminación de canal con cola llena, etc.), ver **[docs/edge-cases.md](docs/edge-cases.md)**.

---

## Colección Bruno

En la carpeta **bruno** hay una colección para probar la API. Ver **bruno/README.md** para uso y variables de entorno (base_url, token_issuer_key, company_id, api_key, channel_id, job_id).
