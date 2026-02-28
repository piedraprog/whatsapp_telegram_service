# PRD — Servicio de Notificaciones WhatsApp v3.0

> Documento de referencia único. Cubre arquitectura, seguridad, integración, colas, sesiones, anti-baneo y plan de desarrollo.

---

## 1. Resumen Ejecutivo

### Objetivo

Desarrollar un **microservicio independiente** que permita:

- Enviar notificaciones y logs por WhatsApp desde backends de otros productos (patrón Logger).
- Gestionar múltiples canales (multi-tenant) con sesiones aisladas por número dentro de un único proceso.
- Escalar de forma controlada con colas por canal y estrategias anti-baneo basadas en TTL variable.

El servicio es **backend-to-backend**: solo los backends de los proyectos que lo consumen se conectan a él. Cada backend obtiene su token en POST /auth, lo guarda en su env y lo envía como Bearer en cada petición; el servicio no almacena tokens. El frontend nunca se conecta directamente a este servicio.

### Alcance

- Deploy independiente: un único Dockerfile para el servicio NestJS (API + lógica Baileys + WebSocket); PostgreSQL y Redis como servicios separados en Docker Compose.
- Acceso restringido: token obtenido en POST /auth, guardado por el backend en su env, enviado como Bearer; el servicio verifica y no almacena tokens.
- Integración sin delay: el servicio expone WebSocket autenticado; el backend del producto retransmite QR y estado al frontend.
- API REST (logs, notificaciones, canales), Baileys multi-sesión en memoria, BullMQ/Redis para colas, PostgreSQL para persistencia de sesiones y metadatos.

---

## 2. Principios de Acceso y Seguridad

### 2.1 Solo backends, nunca frontend

El frontend de ningún producto se conecta a este servicio. Solo los backends autorizados (por API key) pueden consumirlo. Esto garantiza control total del acceso y evita exposición de endpoints o WebSockets a navegadores o apps cliente.

### 2.2 Token generado por el servicio; el backend lo guarda y lo envía

El backend consumidor obtiene un **token de acceso** llamando a **POST /auth** (body: `{ projectName }`). El servicio **genera** un JWT y lo devuelve; **no lo almacena** ni mantiene lista de keys en variables de entorno. El backend **guarda ese token en su propio .env** (ej. `NOTIFICATION_SERVICE_API_KEY`) y lo envía en cada petición como `Authorization: Bearer <token>`. El servicio **verifica** la firma del token con `JWT_SECRET`; no contrasta contra una lista de keys. Así escala: N backends (SaaS) obtienen su token en /auth, lo guardan y lo usan; el servicio no persiste tokens.

- Todas las llamadas REST y la conexión WebSocket deben presentar `Authorization: Bearer <JWT>`. Sin token válido → `401`.
- El payload del JWT incluye `projectName`/`sub` para identificar al backend/tenant (y derivar `companyId` si se acuerda).
- **Los límites de negocio** los gestiona el backend consumidor; el servicio solo aplica rate limits técnicos (anti-baneo, warm-up).

### 2.3 Sin almacenamiento de tokens en el servicio

- **En el servicio:** `JWT_SECRET` en `.env`. Se usa para **firmar** el token en POST /auth y para **verificar** el Bearer en cada request. No se guarda en base de datos ningún token emitido ni hay lista `VALID_API_KEYS`.
- **En cada backend consumidor:** obtiene el token una vez (POST /auth), lo guarda en su `.env` y lo envía en cada petición como Bearer.

No hay tabla de tokens ni variable con lista de keys. El servicio emite en /auth y verifica con el secret; no almacena.

### 2.4 Seguridad del QR

El QR de WhatsApp es una credencial efímera (TTL ~20 segundos) cuya intercepción permitiría vincular el número al dispositivo del atacante. Estrategia adoptada (balance seguridad/simplicidad):

- El QR **nunca se persiste** en base de datos ni en logs. Vive únicamente en memoria durante su TTL.
- El QR se transmite solo por **WSS** (WebSocket sobre TLS). Sin TLS no hay conexión.
- Si el backend del producto no tiene el WebSocket abierto cuando se emite el QR, al reconectarse puede llamar a `GET /channels/:id/status`. Si el canal aún está esperando escaneo, Baileys genera un nuevo QR automáticamente.
- No se implementa encriptación adicional del payload del QR dado el TTL extremadamente corto y que el transporte TLS ya protege el canal.

---

## 3. Arquitectura del Sistema

### 3.1 Un único contenedor, múltiples sesiones Baileys

Baileys soporta nativamente múltiples sesiones concurrentes en un mismo proceso Node.js. Cada canal tiene su propia instancia de `makeWASocket` con su `AuthenticationState` independiente. No hay workers dockerizados por canal; toda la lógica vive en el proceso NestJS.

```
┌─────────────────────────────────────────────────────┐
│  Contenedor: whatsapp-service (NestJS)              │
│                                                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐          │
│  │ Canal A  │  │ Canal B  │  │ Canal N  │  ...      │
│  │ Baileys  │  │ Baileys  │  │ Baileys  │          │
│  │ Socket   │  │ Socket   │  │ Socket   │          │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘          │
│       └─────────────┴─────────────┘                 │
│                    │                                │
│         ChannelRegistry (Map<channelId, Socket>)    │
│                    │                                │
│  ┌─────────────────┴──────────────────────┐        │
│  │  API REST  │  WS Gateway  │  BullMQ    │        │
│  └────────────────────────────────────────┘        │
└─────────────────────────────────────────────────────┘
         │                          │
    PostgreSQL                    Redis
  (sesiones, canales,          (colas BullMQ,
   API keys, cuotas)            heartbeat)
```

**Límite práctico de sesiones por proceso:** pruebas de la comunidad indican inestabilidad con 500+ sesiones en un solo proceso con 16 GB RAM. Para el caso de uso actual (decenas a pocos cientos de canales) este modelo es suficiente. Si se escala a cientos de canales activos, se puede replicar el servicio horizontalmente con Redis compartido.

### 3.2 Persistencia de Sesiones Baileys en PostgreSQL

`useMultiFileAuthState` (archivos locales) está documentado por Baileys como **no apto para producción**. Se implementará un `AuthState` personalizado que persiste en PostgreSQL.

Estructura de la tabla `channel_auth_state`:

```sql
CREATE TABLE channel_auth_state (
  channel_id    UUID NOT NULL,
  key           VARCHAR(255) NOT NULL,
  value         JSONB NOT NULL,
  updated_at    TIMESTAMP DEFAULT NOW(),
  PRIMARY KEY (channel_id, key)
);
```

El `AuthState` de Baileys requiere implementar `state.keys.get()`, `state.keys.set()`, y `saveCreds()`. Cada vez que Baileys emite `creds.update`, se llama a `saveCreds()` que escribe en esta tabla. Al arrancar, el servicio carga el estado desde PostgreSQL para cada canal activo.

**Paquete de referencia:** `baileysauth` (npm) tiene implementación PostgreSQL lista; evaluar usarlo directamente en lugar de implementarlo desde cero.

### 3.3 ChannelRegistry

Singleton en memoria (NestJS injectable) que mantiene el mapa de sesiones activas:

```typescript
interface ChannelEntry {
  socket: WASocket;
  status: ChannelStatus; // CONNECTING | QR_PENDING | CONNECTED | DISCONNECTED
  heartbeatAt: Date;
  companyId: string;
}

class ChannelRegistry {
  private channels = new Map<string, ChannelEntry>();
  // get, set, delete, getAll, getByCompany
}
```

### 3.4 Heartbeat y Detección de Canales Caídos

Los sockets de Baileys pueden cerrarse inesperadamente sin emitir evento. Para detectarlo:

- Cada socket emite a Redis una key `heartbeat:{channelId}` con TTL de 30 segundos mediante un interval de 15 segundos.
- Un job BullMQ `heartbeat-check` corre cada 30 segundos y comprueba qué canales tienen la key vencida.
- Si la key venció, el servicio marca el canal como `DISCONNECTED` en PostgreSQL, emite evento por WebSocket al backend del producto, y lanza reconexión automática.

---

## 4. Colas y Manejo de Mensajes Pendientes

### 4.1 Cola por Canal (BullMQ)

Cada canal tiene una cola BullMQ dedicada con nombre `notifications:{channelId}`. Los jobs tienen la siguiente estructura:

```typescript
interface NotificationJob {
  jobId: string; // UUID generado al encolar
  companyId: string;
  channelId: string;
  recipient: string; // número E.164 normalizado
  message: string;
  messageType: "notification" | "log";
  priority: number; // 1=alta, 5=normal (default)
  createdAt: Date;
  ttlMs: number; // ver sección 4.3
}
```

### 4.2 Procesamiento: FIFO con TTL, no LIFO

Los mensajes se procesan en orden FIFO. **No se usa LIFO** porque enviar "gracias por tu compra" horas tarde en orden inverso genera confusión al usuario final. La estrategia para mensajes acumulados durante una desconexión es TTL: si el mensaje expiró, se descarta con estado `EXPIRED` y se registra.

### 4.3 TTL Variable (Anti-Baneo + Contexto)

El TTL de cada job se calcula en el momento del encolado según el tipo de mensaje y el estado del canal:

```typescript
function calculateTTL(
  messageType: string,
  channelStatus: ChannelStatus,
): number {
  if (messageType === "log") return 15 * 60 * 1000; // 15 min: logs pierden relevancia rápido
  if (channelStatus === "CONNECTED") return 24 * 60 * 60 * 1000; // 24h: canal activo
  if (channelStatus === "DISCONNECTED") return 4 * 60 * 60 * 1000; // 4h: canal caído, esperar reconexión
  return 24 * 60 * 60 * 1000; // default
}
```

Para el caso de rifas con 10.000 participantes, el TTL largo combinado con el delay variable anti-baneo significa que los mensajes se envían de forma distribuida en el tiempo. El servicio **nunca intenta enviar todos a la vez**; la cola y los retardos lo controlan.

### 4.4 Retardos Variables (Anti-Baneo)

Antes de cada `sendMessage`, el worker aplica un retardo aleatorio calculado según el estado de warm-up del canal:

```typescript
function getDelay(channel: Channel): number {
  const base = channel.isWarmedUp ? [2000, 6000] : [8000, 20000]; // [min, max] ms
  return Math.random() * (base[1] - base[0]) + base[0];
}
```

Adicionalmente, se simula "escribiendo..." (`sock.sendPresenceUpdate('composing', recipient)`) durante una fracción del retardo.

### 4.5 Respuesta al Encolado

Cuando el backend llama a `POST /notifications`, el servicio responde inmediatamente con:

```json
{
  "jobId": "uuid",
  "status": "QUEUED",
  "estimatedDelivery": "2024-01-01T12:05:00Z", // estimado basado en posición en cola y delay promedio
  "channelStatus": "CONNECTED"
}
```

El backend puede usar el `jobId` para consultar `GET /notifications/:jobId/status`.

---

## 5. Warm-Up de Números

### 5.1 Estrategia basada en datos reales

Basado en comportamiento documentado de WhatsApp para cuentas nuevas:

| Período   | Límite diario recomendado                             | Estado           |
| --------- | ----------------------------------------------------- | ---------------- |
| Días 1–7  | 20–50 mensajes únicos/día                             | `WARMUP_INITIAL` |
| Días 8–21 | 50–200 mensajes únicos/día                            | `WARMUP_GROWING` |
| Día 22+   | Sin límite artificial (confiar en anti-baneo general) | `WARMED_UP`      |

### 5.2 Modelo de datos

```sql
ALTER TABLE channels ADD COLUMN warmup_status VARCHAR(20) DEFAULT 'WARMUP_INITIAL';
ALTER TABLE channels ADD COLUMN warmup_started_at TIMESTAMP;
ALTER TABLE channels ADD COLUMN daily_sent_count INT DEFAULT 0;
ALTER TABLE channels ADD COLUMN daily_reset_at TIMESTAMP;
```

### 5.3 Lógica de avance de estado

Un job BullMQ `warmup-check` corre diariamente. Evalúa la antigüedad del canal (`warmup_started_at`) y actualiza el estado. El servicio consulta `warmup_status` antes de procesar cada job de la cola para aplicar el límite diario correspondiente. Si se supera el límite del día, el job se reencola con delay de 1 hora (no se descarta).

---

## 6. Validación de Números de Teléfono

Todos los números entrantes se normalizan a formato E.164 sin `+` (requerido por Baileys) usando `libphonenumber-js`. Si el número es inválido, el endpoint rechaza con `400` antes de encolar.

```typescript
import { parsePhoneNumber, isValidPhoneNumber } from "libphonenumber-js";

function normalizePhone(raw: string, defaultCountry = "AR"): string {
  if (!isValidPhoneNumber(raw, defaultCountry))
    throw new BadRequestException("Número inválido");
  const parsed = parsePhoneNumber(raw, defaultCountry);
  return parsed.format("E.164").replace("+", ""); // → '5491112345678'
}
```

El `defaultCountry` puede venir como parámetro del request o configurado por canal.

---

## 7. Contrato del WebSocket

### 7.1 Conexión

```
WSS /ws
Authorization: Bearer <JWT>
```

(o token en query: `?token=<JWT>` si el cliente no puede enviar headers en el handshake). El handshake valida el JWT (mismo secret compartido). Si es inválido o expirado, cierra con código `4401`. El backend del producto abre **una sola conexión** por proyecto y recibe eventos de todos sus canales.

### 7.2 Eventos del servicio → backend

| Evento                         | Payload                                                                                                                          | Descripción                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `channel.qr`                   | `{ channelId, qr: string, expiresAt: ISO8601 }`                                                                                  | QR listo para escanear (solo WhatsApp) |
| `channel.status`               | `{ channelId, status: ChannelStatus, at: ISO8601 }`                                                                              | Cambio de estado                       |
| `channel.disconnected`         | `{ channelId, reason: string, at: ISO8601 }`                                                                                     | Canal se desconectó                    |
| `channel.reconnecting`         | `{ channelId, attempt: number }`                                                                                                 | Intento de reconexión                  |
| `channel.limit_reached`        | `{ channelId, limitType: 'daily_warmup' \| 'meta_policy', pendingJobs: number, resetsAt: ISO8601, contingencyEndpoint: string }` | Canal WhatsApp alcanzó límite diario   |
| `notification.delivered`       | `{ jobId, channelId, at: ISO8601 }`                                                                                              | Mensaje entregado                      |
| `notification.failed`          | `{ jobId, channelId, error: string }`                                                                                            | Mensaje falló definitivamente          |
| `telegram.recipient.activated` | `{ channelId, orderToken: string, chatId: number }`                                                                              | Comprador activó el bot de Telegram    |

### 7.3 Suscripción por canal

El backend puede suscribirse a canales específicos para filtrar eventos:

```json
// Enviar al conectarse (o en cualquier momento):
{ "event": "subscribe", "channelIds": ["uuid-canal-1", "uuid-canal-2"] }
// Sin suscripción explícita → recibe eventos de todos los canales del proyecto
```

### 7.4 Ping/Pong

El servicio envía `ping` cada 30 segundos. El backend debe responder `pong`. Si no hay respuesta en 10 segundos, la conexión se cierra y el backend debe reconectarse.

---

## 8. API REST — Endpoints

Todos los endpoints requieren `Authorization: Bearer <JWT>`. El token se obtiene en POST /auth (el servicio lo genera); el backend lo guarda y lo envía en cada petición; el servicio verifica la firma y no almacena tokens.

### Canales

```
POST   /channels                    → Crear canal, retorna channelId + QR inicial vía WS
GET    /channels                    → Listar canales del proyecto
GET    /channels/:id/status         → Estado actual del canal
DELETE /channels/:id                → Desconectar y eliminar canal
POST   /channels/:id/reconnect      → Forzar reconexión
```

### Notificaciones

```
POST   /notifications               → Encolar notificación (WhatsApp o Telegram según channelType)
GET    /notifications/:jobId/status  → Estado de un job
PATCH  /notifications/:jobId/status  → Marcar como enviado manualmente (contingencia wa.me)
```

### Contingencia (WhatsApp)

```
GET    /channels/:channelId/contingency-links  → Links wa.me de jobs pendientes (cuando canal alcanza límite)
```

### Logs

```
POST   /logs                        → Encolar mensaje de log (atajo con level/metadata)
```

#### Body de `POST /notifications`

```typescript
class SendNotificationDto {
  @IsUUID() channelId: string;
  @IsEnum(["whatsapp", "telegram"]) channelType: "whatsapp" | "telegram"; // tipo de canal
  @IsString() @MaxLength(20) recipient: string; // E.164 para WhatsApp, chat_id como string para Telegram
  @IsString() @MaxLength(4096) message: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) priority?: number; // default 5
  @IsOptional() @IsInt() @Min(0) customTtlMs?: number;
}
```

#### Body de `POST /logs`

```typescript
class SendLogDto {
  @IsUUID() channelId: string;
  @IsString() @MaxLength(20) recipient: string;
  @IsEnum(["INFO", "WARN", "ERROR", "DEBUG"]) level: LogLevel;
  @IsString() @MaxLength(2048) message: string;
  @IsOptional() metadata?: Record<string, unknown>;
  @IsOptional() timestamp?: string;
}
```

---

## 9. Modelo de Datos (PostgreSQL)

```sql
-- Canales WhatsApp por empresa
CREATE TABLE channels (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  phone_number      VARCHAR(20),
  display_name      VARCHAR(100),
  status            VARCHAR(20) NOT NULL DEFAULT 'CONNECTING',
  warmup_status     VARCHAR(20) NOT NULL DEFAULT 'WARMUP_INITIAL',
  warmup_started_at TIMESTAMP,
  daily_sent_count  INT DEFAULT 0,
  daily_reset_at    TIMESTAMP,
  last_heartbeat_at TIMESTAMP,
  created_at        TIMESTAMP DEFAULT NOW(),
  updated_at        TIMESTAMP DEFAULT NOW()
);

-- Estado de autenticación Baileys por canal
CREATE TABLE channel_auth_state (
  channel_id  UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  key         VARCHAR(255) NOT NULL,
  value       JSONB NOT NULL,
  updated_at  TIMESTAMP DEFAULT NOW(),
  PRIMARY KEY (channel_id, key)
);

-- Registro de jobs (estado de notificaciones)
-- status: QUEUED | PROCESSING | DELIVERED | FAILED | EXPIRED | MANUALLY_SENT
CREATE TABLE notification_jobs (
  id            UUID PRIMARY KEY,
  company_id    UUID NOT NULL,
  channel_id    UUID NOT NULL REFERENCES channels(id),
  channel_type  VARCHAR(20) NOT NULL DEFAULT 'whatsapp',  -- 'whatsapp' | 'telegram'
  recipient     VARCHAR(20) NOT NULL,
  message       TEXT NOT NULL,
  type          VARCHAR(20) NOT NULL DEFAULT 'notification',
  priority      INT NOT NULL DEFAULT 5,
  status        VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
  ttl_ms        INT NOT NULL,
  expires_at    TIMESTAMP NOT NULL,
  queued_at     TIMESTAMP DEFAULT NOW(),
  delivered_at  TIMESTAMP,
  error         TEXT,
  bull_job_id   VARCHAR(100)
);
```

---

## 10. Rate Limiting

El rate limiting en el servicio es exclusivamente **técnico/anti-baneo**, no de negocio. Se implementa con `@nestjs/throttler` y store en Redis:

- **Por canal por destinatario:** máximo 2 mensajes por destinatario cada 24 horas (respeta política Meta 2024 de máximo 2 mensajes de marketing/día/usuario).
- **Global por canal:** respeta límites de warm-up (sección 5).
- **Anti-flood básico:** protección contra rafagas excesivas de requests (configurable, ej. 200 requests/min) para proteger la estabilidad del servicio.

Si se excede, responde `429` con header `Retry-After`.

> **Nota:** Los límites de negocio (máximo de canales, mensajes mensuales por plan, etc.) son responsabilidad del backend consumidor. Este servicio no los conoce ni los aplica.

---

## 11. Estrategia Anti-Baneo Completa

Suma de todas las capas:

1. **Retardo variable** antes de cada envío (2–6s warmed up, 8–20s warm-up inicial).
2. **Simulación "escribiendo..."** durante fracción del retardo.
3. **Procesamiento secuencial por canal** (cola FIFO, un job a la vez por canal).
4. **Límite diario por canal** según estado de warm-up.
5. **Límite por destinatario** (máx. 2 mensajes/día).
6. **Variación de mensajes (spintax):** el campo `message` soporta sintaxis `{opción1|opción2}` que se resuelve aleatoriamente antes de enviar.
7. **TTL variable:** mensajes que llevan mucho tiempo en cola se descartan en lugar de enviarse masivamente al recuperar conexión.
8. **Browser fingerprint:** configurar `browser` en Baileys para simular un browser reconocido en lugar del default.

---

## 12. Despliegue

### 12.1 Contenedores

```yaml
# docker-compose.yml (producción mínima)
services:
  app:
    build: .
    ports: ["3000:3000"]
    environment:
      - DATABASE_URL=postgresql://...
      - REDIS_URL=redis://redis:6379
      - JWT_SECRET=${JWT_SECRET}
      - NODE_ENV=production
    depends_on: [db, redis]
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  db:
    image: postgres:16-alpine
    volumes: [pgdata:/var/lib/postgresql/data]
    environment:
      POSTGRES_DB: whatsapp_service
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}

  redis:
    image: redis:7-alpine
    volumes: [redisdata:/data]
    command: redis-server --appendonly yes

volumes:
  pgdata:
  redisdata:
```

### 12.2 Dockerfile (multi-stage)

```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine AS production
WORKDIR /app
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
USER appuser
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s CMD wget -qO- http://localhost:3000/health || exit 1
CMD ["node", "dist/main.js"]
```

---

## 13. Estructura de Código

```
src/
├── channels/
│   ├── channels.module.ts
│   ├── channels.controller.ts
│   ├── channels.service.ts
│   └── dto/
├── notifications/
│   ├── notifications.module.ts
│   ├── notifications.controller.ts
│   ├── notifications.service.ts       # encola jobs
│   ├── notifications.processor.ts     # consume jobs BullMQ
│   └── dto/
├── whatsapp/
│   ├── whatsapp.module.ts
│   ├── channel-registry.service.ts    # Map<channelId, ChannelEntry>
│   ├── baileys-session.service.ts     # init socket, auth state, eventos
│   ├── baileys-auth-state.ts          # implementación AuthState → PostgreSQL
│   └── warmup.service.ts
├── gateway/
│   ├── events.gateway.ts              # WebSocket con API key
│   └── dto/
├── auth/
│   ├── api-key.guard.ts
│   └── api-key.middleware.ts
├── health/
│   └── health.controller.ts
├── common/
│   ├── phone.util.ts                  # normalización E.164
│   └── spintax.util.ts
└── config/
    └── configuration.ts
```

---

## 14. Plan de Desarrollo por Fases

### Fase 1: PoC Baileys + Auth State PostgreSQL

- Conectar un número, enviar un mensaje, persistir sesión en PostgreSQL.
- Implementar `baileys-auth-state.ts` custom o validar `baileysauth` npm.
- Reconexión automática básica.

### Fase 2: API + Colas

- NestJS con guard `X-API-Key`.
- `POST /notifications` y `POST /logs` con BullMQ.
- `GET /channels/:id/status` con estado en memoria (ChannelRegistry).
- Rate limiting básico.

### Fase 3: Multi-Sesión + WebSocket

- ChannelRegistry con múltiples instancias Baileys.
- `POST /channels` crea nueva sesión, emite QR por WS.
- WebSocket gateway con autenticación, suscripción por canal, ping/pong.
- Heartbeat a Redis y job de detección de canales caídos.

### Fase 4: Anti-Baneo + Warm-Up + Producción

- Retardos variables, spintax, límite por destinatario.
- Modelo de warm-up con estados y job diario de avance.
- TTL variable por tipo de mensaje.
- Validación E.164 con `libphonenumber-js`.
- Dockerfile multi-stage, Docker Compose con healthchecks.
- `GET /notifications/:jobId/status`.

### Fase 5: Multi-Proveedor WhatsApp (Implementación Futura)

- Interfaz `WhatsAppProvider` con implementaciones intercambiables (`BaileysProvider`, `OfficialApiProvider`).
- Failover automático: si Baileys falla N veces consecutivas o el canal está desconectado persistentemente → switch a proveedor oficial (Meta Business API vía BSPs como Kapso, Twilio, etc.).
- **⚠️ Importante para clientes:** el proveedor oficial **cobra por mensaje** (pricing de Meta). El backend consumidor debe comunicar este costo al usuario final cuando se active el failover. El servicio debe exponer un evento WS `channel.provider_switched` para que el backend sepa cuándo se activó el proveedor de pago.
- No incluida en el alcance inicial; se implementa cuando se valide la necesidad en producción con datos reales de baneos/desconexiones.

---

## 15. Criterios de Aceptación

### Funcionales

- [ ] Un canal puede conectarse, escanear QR y enviar mensajes.
- [ ] La sesión sobrevive reinicios del contenedor (persiste en PostgreSQL).
- [ ] El WebSocket entrega eventos `channel.qr` y `channel.status` al backend del producto.
- [ ] Los mensajes se encolan y procesan en orden FIFO con retardo variable.
- [ ] Los jobs expirados por TTL se marcan como `EXPIRED` y no se envían.
- [ ] El warm-up limita el volumen diario por canal según la tabla de estados.
- [ ] Números inválidos son rechazados con `400` antes de encolar.
- [ ] Sin Bearer JWT válido → `401` en todos los endpoints y WS (token se obtiene en POST /auth; el servicio no almacena tokens).
- [ ] El servicio no aplica límites de negocio (canales, mensajes/mes); solo rate limits técnicos anti-baneo.

### Técnicos

- [ ] Dockerfile multi-stage, Alpine, usuario no root, healthcheck.
- [ ] Variables de entorno para toda la configuración; nada hardcodeado.
- [ ] Cobertura de tests unitarios > 80% en servicios críticos.

### Rendimiento

- [ ] Respuesta API REST < 500ms para encolado.
- [ ] Eventos WS entregados al backend en < 200ms desde que Baileys los emite.
- [ ] El servicio soporta al menos 50 canales concurrentes activos en un contenedor con 2 GB RAM.

---

## 16. Limitaciones y Riesgos

- **Baileys es API no oficial.** Cambios de WhatsApp pueden romper el servicio sin previo aviso. Monitorear el repo activamente.
- **Riesgo de baneo.** Las estrategias anti-baneo reducen el riesgo pero no lo eliminan. El organizador acepta este riesgo al activar el canal.
- **Escalabilidad de sesiones.** Con 200+ canales activos simultáneos, evaluar si un solo proceso es suficiente o si se necesita sharding por `companyId`.
- **WhatsApp limita mensajes de marketing a 2/usuario/día** (política Meta desde 2024). El servicio aplica este límite; el backend del producto debe comunicarlo al usuario final.
- **No se implementa UI.** El QR y el estado los sirve el backend del producto a su frontend.

---

## 17. Referencias

- [Baileys GitHub](https://github.com/WhiskeySockets/Baileys)
- [baileysauth npm — PostgreSQL auth state](https://github.com/rzkytmgr/baileysauth)
- [baileys-auth-states npm](https://socket.dev/npm/package/baileys-auth-states)
- [libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js)
- [BullMQ Docs](https://docs.bullmq.io/)
- [Docker build best practices](https://docs.docker.com/build/building/best-practices/)
- [NestJS Docs](https://docs.nestjs.com/)

---

## 18. Versión del Documento

- **Versión:** 3.0
- **Fecha:** Febrero 2026
- **Estado:** Documento base actualizado — arquitectura mono-proceso multi-sesión, auth state PostgreSQL, colas FIFO con TTL variable, warm-up, contrato WS completo, sin workers dockerizados por canal.
