# SPEC — Plataforma de Mensajería Unificada v1.0

> **Estado:** Borrador para validación  
> **Proyecto:** `whatsapp-notification-api` → evolución a producto independiente  
> **Relación:** Extiende y reemplaza progresivamente [PRD-WhatsApp-Notification-Service-v3.md](./api_ws_telegram_notificaciones/PRD-WhatsApp-Notification-Service-v3.md)  
> **Última actualización:** 2026-06-27

---

## 1. Resumen ejecutivo

### 1.1 Problema

Los equipos que necesitan enviar y recibir mensajes (WhatsApp, SMS, email) hoy enfrentan:

- Múltiples integraciones (Meta, Twilio, SES) con SDKs, auth y webhooks distintos.
- APIs no oficiales (Baileys/Whatsmeow) sin capa de producto: sin webhooks HTTP, sin mensajes normalizados, sin multi-tenant robusto.
- Plataformas self-hosted (FZAP, Evolution) o SaaS (Zavu) que resuelven el problema pero no son código propio ni se adaptan al modelo de negocio deseado.

### 1.2 Visión del producto

Un **sistema aparte** que combine tres capacidades en una sola plataforma:

| Pilar | Descripción |
|-------|-------------|
| **1. Infra de mensajería** | API REST + webhooks para que otros backends integren envío/recepción sin conocer Baileys ni Meta. |
| **2. Plataforma de operación** | Gestión de instancias/canales, estado en tiempo real, logs, panel (frontend separado). |
| **3. Agregador multi-canal** | Routing y fallback entre proveedores (WhatsApp no oficial, WhatsApp Cloud, SMS, email). |

### 1.3 Decisión arquitectónica

**Monolito modular NestJS** como núcleo único en Fases 1–3. Microservicios solo cuando un límite duro lo exija (p. ej. motor de sesiones en Go con 50+ instancias WA).

```
┌─────────────────────────────────────────────────────────────────┐
│  messaging-platform (NestJS — monolito modular)                 │
│                                                                 │
│  tenants │ channels │ messaging │ webhooks │ routing │ providers│
│                                                                 │
│  providers/whatsapp-baileys  ← implementación actual            │
│  providers/whatsapp-cloud    ← Fase 3                           │
│  providers/sms | email       ← Fase 4                           │
└──────────────────────────┬──────────────────────────────────────┘
                           │
              PostgreSQL   │   Redis (colas, rate limits, estado)
```

**No objetivo de v1:** múltiples mini-APIs Nest desplegadas por dominio (auth-api, channel-api, etc.).

---

## 2. Objetivos y no-objetivos

### 2.1 Objetivos (medibles)

| # | Objetivo | Métrica de éxito |
|---|----------|------------------|
| G1 | Integración backend en &lt; 1 día | Primer mensaje enviado y webhook recibido con documentación OpenAPI |
| G2 | Bidireccional formal | 100% mensajes entrantes expuestos como `message.received` normalizado |
| G3 | Multi-tenant seguro | API key / JWT atado a `tenantId`; imposible operar canales ajenos |
| G4 | Estabilidad outbound | ≥ 99% jobs entregados (excl. EXPIRED y límites explícitos) |
| G5 | Extensibilidad de proveedores | Nuevo provider implementando `MessageProvider` sin tocar controllers |

### 2.2 No-objetivos (v1)

| # | Fuera de alcance | Motivo |
|---|------------------|--------|
| NG1 | Panel admin completo (live chat UI) | Frontend separado; v1 expone API + WS; panel en Fase 2b |
| NG2 | Integración nativa Chatwoot/Typebot | Parking lot; webhooks genéricos cubren el 80% |
| NG3 | CAPI / atribución de anuncios Meta | Producto distinto (FZAP); Fase 5+ |
| NG4 | Reescritura en Go/Whatsmeow | Solo si métricas de Node lo exigen |
| NG5 | Revender Zavu como white-label | Zavu es provider opcional, no el producto |

---

## 3. Personas y user stories

### 3.1 Personas

| Persona | Descripción |
|---------|-------------|
| **Integrador backend** | Dev que conecta su SaaS vía REST/webhooks |
| **Operador** | Usuario que vincula números, ve estado, reconecta QR |
| **Admin plataforma** | Gestiona tenants, planes, límites globales |

### 3.2 User stories (priorizadas)

**Integrador**

- Como integrador, quiero enviar un mensaje con `POST /v1/messages` para no depender de colas internas ni de Baileys.
- Como integrador, quiero recibir `message.received` por webhook HTTP firmado para no mantener WebSocket 24/7.
- Como integrador, quiero elegir `channel: "whatsapp"` o `channel: "auto"` para delegar routing futuro.
- Como integrador, quiero consultar estado de un mensaje por `messageId` para correlacionar con mi CRM.

**Operador**

- Como operador, quiero crear una instancia y obtener QR por API/WS para vincular un número.
- Como operador, quiero ver logs de conexión y errores por instancia para diagnosticar desconexiones.

**Admin**

- Como admin, quiero emitir API keys por tenant con scopes (`messages:send`, `channels:manage`) para revender el servicio.
- Como admin, quiero que un tenant solo acceda a sus canales aunque conozca UUIDs ajenos.

---

## 4. Estado actual (baseline)

Código existente reutilizable:

| Módulo actual | Reutilización |
|---------------|---------------|
| `channels` + `BaileysSessionService` | Provider `whatsapp-baileys`; QR, pairing, reconnect |
| `notifications` + BullMQ processor | Outbound con anti-ban, warmup, spintax, TTL |
| `auth` + JWT | Base; **requiere evolución** (tenant binding) |
| `events.gateway` (Socket.IO) | Eventos tiempo real; complementa webhooks |
| `contingency` | wa.me links; se mantiene para outbound |
| `channel_auth_state` (PG) | Persistencia sesiones Baileys |

Gaps críticos respecto a esta SPEC:

- Entrantes: eventos Baileys crudos (`channel.incoming_event`), sin normalización.
- Sin webhooks HTTP hacia clientes.
- Sin `POST /v1/messages` unificado (solo `POST /notifications` encolado).
- `companyId` en body sin validación contra JWT (`projectName` solo).
- Sin abstracción `MessageProvider`.
- Sin SMS/email/Cloud API.

---

## 5. Arquitectura de módulos (objetivo)

```
src/modules/
├── tenants/                    # NUEVO — Fase 1
│   ├── domain/                 # Tenant, ApiKey, Plan
│   └── application/            # CRUD keys, scopes, límites
│
├── channels/                   # EXISTENTE — refactor
│   ├── domain/                 # Channel, ChannelType, ProviderType
│   └── infrastructure/
│       └── providers/          # Mueve lógica Baileys aquí como adapter
│
├── messaging/                  # NUEVO — Fase 1
│   ├── domain/                 # Message, MessageDirection, MessageStatus
│   ├── application/            # SendMessage, NormalizeInbound, GetMessage
│   └── infrastructure/http/    # MessagesController (/v1/messages)
│
├── webhooks/                   # NUEVO — Fase 1
│   ├── domain/                 # WebhookEndpoint, WebhookDelivery
│   ├── application/            # Dispatch, Retry, Sign (HMAC)
│   └── infrastructure/queue/   # BullMQ webhook-outbound
│
├── routing/                    # NUEVO — Fase 3
│   └── application/            # ChannelSelector, FallbackChain
│
├── providers/                  # NUEVO — Fase 1 (interface) / Fase 3 (impl)
│   ├── message-provider.interface.ts
│   ├── whatsapp-baileys.provider.ts
│   ├── whatsapp-cloud.provider.ts   # Fase 3
│   ├── sms.provider.ts              # Fase 4
│   └── email.provider.ts            # Fase 4
│
├── notifications/              # EXISTENTE — deprecar hacia messaging
├── auth/                       # EXISTENTE — extender
├── contingency/                # EXISTENTE
└── health/                     # EXISTENTE
```

### 5.1 Reglas de dependencia

- `messaging` → `providers`, `channels`, `webhooks`, `routing`
- `providers` → **no** importa `messaging` ni `notifications`
- `channels` → `providers` (instancia el provider según `providerType`)
- `notifications` (legacy) → delega a `messaging` en Fase 2; se mantiene alias `/notifications` por compatibilidad

### 5.2 Cuándo extraer microservicio

| Condición | Acción |
|-----------|--------|
| &lt; 30 sesiones WA activas | Monolito Nest |
| 30–100 sesiones, RAM &gt; 70% | Evaluar worker de sesiones |
| &gt; 100 sesiones o crashes OOM | Extraer `session-worker` (Go/Whatsmeow o Node dedicado) |
| Panel con mucho tráfico admin | Frontend + BFF opcional; no partir API pública |

---

## 6. Modelo de datos (evolución)

### 6.1 Renombrado conceptual

| Actual | Objetivo v1 |
|--------|-------------|
| `companyId` | `tenantId` (alias `companyId` en API v0 deprecated) |
| `channel` | `instance` o mantener `channel` (decisión abierta — ver §12) |
| `notification_jobs` | `outbound_messages` o ampliar con `direction` |

### 6.2 Tablas nuevas (Fase 1)

```sql
-- Tenants y API keys
CREATE TABLE tenants (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(255) NOT NULL,
  plan          VARCHAR(50) NOT NULL DEFAULT 'free',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE api_keys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  key_hash      VARCHAR(255) NOT NULL,  -- nunca plaintext
  name          VARCHAR(100),
  scopes        TEXT[] NOT NULL DEFAULT '{messages:send,channels:read}',
  revoked_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Webhooks por tenant
CREATE TABLE webhook_endpoints (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  url           TEXT NOT NULL,
  secret        VARCHAR(255) NOT NULL,  -- HMAC signing
  events        TEXT[] NOT NULL,        -- ej. message.received, channel.status
  active        BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Mensajes normalizados (entrantes + salientes)
CREATE TABLE messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id),
  channel_id      UUID NOT NULL,
  external_id     VARCHAR(255),           -- key.id Baileys / id proveedor cloud
  direction       VARCHAR(10) NOT NULL,   -- inbound | outbound
  status          VARCHAR(20) NOT NULL,   -- queued | sent | delivered | failed | received
  recipient       VARCHAR(50) NOT NULL,   -- E.164 sin +
  sender          VARCHAR(50),            -- inbound: quién escribió
  body_text       TEXT,
  body_type       VARCHAR(20) NOT NULL DEFAULT 'text',  -- text | image | ...
  provider        VARCHAR(50) NOT NULL,   -- whatsapp-baileys | whatsapp-cloud | ...
  metadata        JSONB,
  quoted_message_id UUID REFERENCES messages(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at    TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_messages_dedup
  ON messages (channel_id, external_id)
  WHERE external_id IS NOT NULL;
```

### 6.3 Cambios en `channels`

```sql
ALTER TABLE channels ADD COLUMN IF NOT EXISTS provider_type VARCHAR(50) NOT NULL DEFAULT 'whatsapp-baileys';
ALTER TABLE channels ADD COLUMN IF NOT EXISTS tenant_id UUID;  -- migrar desde company_id
-- webhook_url por canal (opcional, override del tenant)
```

---

## 7. Contrato API v1

Prefijo: `/v1`. Auth: `Authorization: Bearer <JWT>` o `X-Api-Key: <key>` (decisión §12).

### 7.1 Mensajes

#### `POST /v1/messages`

Envía mensaje (sync o async según `async` flag).

**Request:**

```json
{
  "channelId": "uuid",
  "to": "+5842412345678",
  "text": "Hola",
  "channel": "whatsapp",
  "async": true,
  "priority": 3,
  "ttlMs": 3600000,
  "replyToMessageId": "uuid-opcional"
}
```

| Campo | Validación |
|-------|------------|
| `channelId` | UUID; pertenece al tenant del token |
| `to` | E.164; `libphonenumber-js`; max 20 chars |
| `text` | max 4096; requerido si `bodyType` = text |
| `channel` | `whatsapp` \| `sms` \| `email` \| `auto` (auto = Fase 3) |
| `async` | default `true`; si `false`, espera envío y devuelve resultado |
| `priority` | 1–5 |
| `ttlMs` | ≥ 0; default según plan |

**Response (async):**

```json
{
  "messageId": "uuid",
  "status": "queued",
  "channel": "whatsapp",
  "provider": "whatsapp-baileys"
}
```

**Response (sync):** `status: sent | failed` + `externalId` + `error` si aplica.

**Errores:** `400` validación, `403` canal ajeno, `404` canal, `503` desconectado, `429` rate limit.

#### `GET /v1/messages/:messageId`

Estado del mensaje. Solo del tenant autenticado.

#### `GET /v1/messages`

Listado paginado con filtros: `channelId`, `direction`, `since`, `until`.

### 7.2 Canales / instancias

Mantener endpoints actuales con alias; evolucionar hacia:

| Método | Ruta | Notas |
|--------|------|-------|
| POST | `/v1/channels` | `tenantId` del token; no en body |
| GET | `/v1/channels` | Lista del tenant |
| GET | `/v1/channels/:id/qr` | Sin cambio |
| POST | `/v1/channels/:id/reconnect` | Sin cambio |
| POST | `/v1/channels/:id/pairing-code` | Sin cambio |
| DELETE | `/v1/channels/:id` | Sin cambio |

### 7.3 Webhooks (configuración)

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/v1/webhooks` | Registrar endpoint |
| GET | `/v1/webhooks` | Listar |
| PATCH | `/v1/webhooks/:id` | Activar/desactivar, eventos |
| DELETE | `/v1/webhooks/:id` | Eliminar |
| POST | `/v1/webhooks/:id/test` | Evento de prueba |

### 7.4 Legacy (compatibilidad)

| Endpoint legacy | Comportamiento |
|-----------------|----------------|
| `POST /notifications` | Proxy a `POST /v1/messages` con `async: true` |
| `POST /logs` | Igual con formatter de logs |
| Socket.IO `/ws` | Se mantiene; eventos duplican webhooks donde aplique |

---

## 8. Eventos

### 8.1 Webhooks salientes (hacia cliente)

Header: `X-Webhook-Signature: sha256=<hmac>` sobre body raw con `secret` del endpoint.

| Evento | Cuándo | Payload mínimo |
|--------|--------|----------------|
| `message.received` | Mensaje entrante normalizado | §8.3 |
| `message.sent` | Outbound enviado al proveedor | `messageId`, `externalId`, `channelId` |
| `message.delivered` | ACK/recibo (si disponible) | `messageId`, `deliveredAt` |
| `message.failed` | Fallo envío | `messageId`, `error`, `reason` |
| `channel.status` | Cambio conexión | `channelId`, `status`, `phoneNumber?` |
| `channel.qr_available` | QR listo | `channelId` (QR por GET, no en payload) |

**Retry:** 3 intentos con backoff 1s, 10s, 60s. Dead letter en tabla `webhook_deliveries`.

### 8.2 Socket.IO (tiempo real)

Mismos eventos que webhooks + `subscribe`/`unsubscribe` por `channelId`. JWT obligatorio.

Evento legacy `channel.incoming_event` → **deprecated**; sustituido por `message.received` normalizado.

### 8.3 DTO `message.received`

```json
{
  "event": "message.received",
  "timestamp": "2026-06-27T12:00:00.000Z",
  "tenantId": "uuid",
  "data": {
    "messageId": "uuid-interno",
    "externalId": "BAE5...",
    "channelId": "uuid",
    "from": "5842412345678",
    "to": "5841298765432",
    "body": {
      "type": "text",
      "text": "Hola"
    },
    "isGroup": false,
    "quotedMessageId": null,
    "provider": "whatsapp-baileys",
    "receivedAt": "2026-06-27T12:00:00.000Z"
  }
}
```

### 8.4 Filtros inbound (Baileys)

| Regla | Default |
|-------|---------|
| Ignorar `fromMe === true` | sí |
| Ignorar `status@broadcast` | sí |
| Ignorar grupos (`@g.us`) | sí (configurable por canal) |
| Dedup por `externalId` | sí |
| Persistir en `messages` | sí |

---

## 9. Interfaz `MessageProvider`

```typescript
export interface SendMessageInput {
  channelId: string;
  to: string;           // E.164 sin +
  text?: string;
  mediaUrl?: string;
  replyToExternalId?: string;
}

export interface SendMessageResult {
  externalId: string;
  status: 'sent' | 'queued';
  raw?: unknown;
}

export interface NormalizedInboundMessage {
  externalId: string;
  from: string;
  to: string;
  body: { type: 'text' | 'image' | 'audio' | 'document' | 'unknown'; text?: string };
  isGroup: boolean;
  quotedExternalId?: string;
  timestamp: Date;
  raw?: unknown;
}

export interface MessageProvider {
  readonly type: string;  // whatsapp-baileys | whatsapp-cloud | sms | email

  connect(channelId: string): Promise<void>;
  disconnect(channelId: string): Promise<void>;
  getStatus(channelId: string): Promise<ChannelConnectionStatus>;

  send(input: SendMessageInput): Promise<SendMessageResult>;

  /** Registra callback; provider emite mensajes normalizados */
  onInbound(channelId: string, handler: (msg: NormalizedInboundMessage) => void): void;
}
```

Implementación `whatsapp-baileys`: refactor de `BaileysSessionService` + `registerIncomingEventHandlers` → normalizer.

---

## 10. Autenticación y tenancy

### 10.1 Modelo objetivo

| Mecanismo | Uso |
|-----------|-----|
| JWT (`POST /auth`) | Backends legacy; payload incluye `tenantId` + `scopes` |
| API Key (`X-Api-Key`) | Integraciones nuevas; hash en BD |

### 10.2 Reglas

- `tenantId` **solo** del token/key; prohibido en body para operaciones sensibles.
- `channelId` siempre validado: `channel.tenantId === token.tenantId`.
- Scopes: `messages:send`, `messages:read`, `channels:manage`, `webhooks:manage`.
- Sin scope → `403`.

### 10.3 Migración desde JWT actual

1. Crear tabla `tenants`; un tenant por cada `projectName` existente.
2. JWT nuevo incluye `tenantId`; mapeo `projectName` → `tenantId` durante transición.
3. Deprecar `companyId` en body (6 meses); log warning si se envía.

---

## 11. Routing y fallback (Fase 3)

### 11.1 `channel: "auto"`

```
1. Resolver contacto (¿tiene WA? último canal exitoso)
2. Intentar whatsapp-cloud si WABA conectado
3. Fallback whatsapp-baileys si instancia conectada
4. Fallback SMS si configurado y WA falla
5. Fallback email si configurado
```

Contexto preservado en `messages.metadata.fallbackChain`.

### 11.2 Providers externos como adapters

| Provider | Integración |
|----------|-------------|
| Meta Cloud API | Directo o vía BSP |
| Zavu | `ZavuProvider` implementa `MessageProvider` |
| Twilio SMS | `SmsTwilioProvider` |
| SES / Resend | `EmailProvider` |

FZAP **no** es provider embebido; es producto competidor. Referencia de features, no dependencia.

---

## 12. Fases de implementación

### Fase 1 — Bidireccional + webhooks (MVP producto)

**Duración estimada:** 4–6 semanas

| ID | Entregable | Criterios de aceptación |
|----|------------|-------------------------|
| F1.1 | Módulo `tenants` + API keys | Key generada; revocación efectiva en &lt; 1 min |
| F1.2 | JWT con `tenantId` | Request con canal ajeno → 403 |
| F1.3 | `MessageProvider` + refactor Baileys | Tests unitarios del normalizer |
| F1.4 | `POST /v1/messages` | async + sync; reutiliza anti-ban del processor |
| F1.5 | Persistencia `messages` + dedup inbound | Duplicado Baileys no crea dos filas |
| F1.6 | Módulo `webhooks` | `message.received` entregado con HMAC; 3 retries |
| F1.7 | Evento WS `message.received` | Paridad con webhook payload |
| F1.8 | OpenAPI `/v1` | Swagger publicado |

### Fase 2 — Operaciones y compatibilidad

**Duración estimada:** 3–4 semanas

| ID | Entregable | Criterios |
|----|------------|-----------|
| F2.1 | Alias legacy `/notifications` → `/v1/messages` | Sin breaking change |
| F2.2 | `GET /v1/messages` + filtros | Paginación cursor-based |
| F2.3 | Logs por canal en API | Últimos N errores de conexión |
| F2.4 | Panel admin (MVP) | SPA: listar canales, QR, estado (fuera de este repo o `apps/admin`) |
| F2.5 | Reply con cita | `replyToMessageId` en Baileys |

### Fase 3 — Multi-proveedor WA oficial

**Duración estimada:** 4–6 semanas

| ID | Entregable | Criterios |
|----|------------|-----------|
| F3.1 | `whatsapp-cloud` provider | WABA embedded signup o token manual |
| F3.2 | Plantillas Meta | Envío fuera de ventana 24h |
| F3.3 | Módulo `routing` + `channel: auto` | Fallback WA cloud → baileys documentado |
| F3.4 | `ZavuProvider` (opcional) | POC envío + webhook entrante |

### Fase 4 — SMS y email

**Duración estimada:** 3–4 semanas

| ID | Entregable | Criterios |
|----|------------|-----------|
| F4.1 | `sms` provider (Twilio o similar) | Envío + webhook status |
| F4.2 | `email` provider | Envío transaccional |
| F4.3 | Fallback WA → SMS en routing | Un solo `POST /v1/messages` |

### Fase 5 — Escala (condicional)

| ID | Entregable | Trigger |
|----|------------|---------|
| F5.1 | `session-worker` Go/Whatsmeow | OOM o &gt; 50 sesiones inestables |
| F5.2 | Réplicas Nest stateless + Redis | API CPU bound |
| F5.3 | Official API failover automático | SLA enterprise |

---

## 13. Requisitos no funcionales

| Área | Requisito |
|------|-----------|
| Latencia webhook | p95 &lt; 500 ms desde recepción Baileys hasta dispatch HTTP |
| Disponibilidad API | 99.5% (excl. mantenimiento anunciado) |
| Seguridad | TLS obligatorio; secrets no en logs; QR no persistido |
| Observabilidad | Correlation ID por mensaje; métricas Prometheus (futuro) |
| Anti-ban outbound | Warmup, spintax, cooldown, rate limit — aplican a **todos** los envíos v1/messages |

---

## 14. Métricas de éxito

### Leading (semanas 1–4 post-MVP)

- ≥ 3 integraciones externas activas (no productos propios)
- ≥ 95% webhooks entregados en primer intento
- 0 incidentes de cross-tenant (canal ajeno accedido)

### Lagging (meses 2–6)

- Tiempo medio de integración &lt; 4 horas (encuesta integradores)
- ≥ 2 proveedores activos en producción (baileys + cloud o sms)
- Churn técnico: &lt; 1 breaking change mayor por trimestre

---

## 15. Riesgos

| Riesgo | Mitigación |
|--------|------------|
| Ban WhatsApp (Baileys) | Cloud provider en Fase 3; límites anti-ban; docs de riesgo |
| Cambios protocolo Baileys | `patch-package`; monitoreo upstream; provider abstraction |
| Scope creep (panel FZAP-like) | Non-goals explícitos; webhooks primero |
| JWT débil actual | Fase 1 bloqueante: tenant binding |
| RAM con muchas sesiones | Métricas; plan F5.1 |

---

## 16. Preguntas abiertas

| # | Pregunta | Responsable | Bloqueante |
|---|----------|-------------|------------|
| Q1 | ¿`companyId` → `tenantId` con breaking change o alias indefinido? | Producto | F1 |
| Q2 | ¿API Key vs JWT como auth principal v1? | Producto / Eng | F1 |
| Q3 | ¿Panel admin en monorepo (`apps/admin`) o repo separado? | Eng | F2 |
| Q4 | ¿Persistir contenido completo de mensajes o solo metadata (GDPR)? | Legal / Producto | F1 |
| Q5 | ¿Grupos WA habilitados por defecto en algún plan? | Producto | F1 |
| Q6 | ¿Proveedor SMS/email preferido (Twilio, Resend, Zavu)? | Producto | F4 |
| Q7 | ¿Nombre comercial del producto (rebrand del repo)? | Producto | — |

---

## 17. Referencias

- [PRD WhatsApp Notification Service v3](./api_ws_telegram_notificaciones/PRD-WhatsApp-Notification-Service-v3.md) — baseline implementado
- [Edge cases](./edge-cases.md) — desconexiones, TTL, reconexión
- [Baileys](https://github.com/WhiskeySockets/Baileys) — provider no oficial actual
- [FZAP](https://flouds.com.br/produtos/fzap) — referencia producto self-hosted (Whatsmeow)
- [Zavu](https://www.zavu.dev/en) — referencia agregador SaaS multi-canal

---

## 18. Checklist de validación de SPEC

Antes de implementar Fase 1, confirmar:

- [ ] Visión triple (infra + operación + agregador) aprobada
- [ ] Monolito modular Nest confirmado vs microservicios
- [ ] Respuestas a Q1, Q2, Q4 (bloqueantes)
- [ ] Prioridad Fase 3 (Cloud) vs Fase 4 (SMS) acordada
- [ ] Compatibilidad legacy `/notifications` requerida por clientes existentes

---

*Documento generado para validación. Tras aprobación, descomponer Fase 1 en tasks en `docs/tasks/` siguiendo el patrón de `tasks/00-index.md`.*
