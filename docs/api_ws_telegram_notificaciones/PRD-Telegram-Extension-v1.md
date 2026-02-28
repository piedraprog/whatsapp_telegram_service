# Mini-PRD — Extensión Telegram + Contingencia wa.me

## Servicio de Notificaciones — Módulo Adicional v1.0

> Complementa el PRD principal (v3.0). Define la integración del Bot de Telegram como canal secundario y el mecanismo de contingencia wa.me para cuando se alcanzan límites de envío.

---

## 1. Contexto y Alcance

Este módulo extiende el servicio de notificaciones con dos capacidades nuevas:

**Canal Telegram (Bot oficial):** permite enviar notificaciones por Telegram como alternativa a WhatsApp. El backend del producto (ej. rifaexpress) decide qué canal usar según la preferencia que el comprador eligió durante la compra. Este servicio recibe la instrucción ya con el canal definido; no gestiona preferencias de usuario.

**Contingencia wa.me:** cuando un canal WhatsApp alcanza su límite diario (warm-up o política Meta), el servicio expone un endpoint que genera links `wa.me` pre-armados con el mensaje de confirmación. El organizador ve estos links desde su panel en rifaexpress y puede enviarlos manualmente o compartirlos como recurso de contingencia rápida.

---

## 2. Módulo Telegram — Bot Oficial

### 2.1 Por qué Bot y no MTProto

El Bot de Telegram es la única opción viable para este caso de uso:

| Criterio             | Bot Oficial                        | MTProto (cuenta real)              |
| -------------------- | ---------------------------------- | ---------------------------------- |
| Costo                | Gratis                             | Gratis pero mayor complejidad      |
| Riesgo de baneo      | Muy bajo (API oficial)             | Alto (mismo riesgo que Baileys)    |
| Iniciar conversación | No puede (limitación oficial)      | Sí puede                           |
| Mantenimiento        | Estable, API versionada            | Inestable ante cambios de Telegram |
| Implementación       | `node-telegram-bot-api` o `grammy` | `tdlib` o `MTProto.js`             |

La limitación de "no puede iniciar conversación" se resuelve con el flujo de deep link descrito en la sección 2.3.

### 2.2 Configuración por Canal Telegram

Un canal Telegram en este servicio es un Bot registrado en `@BotFather`. A diferencia de WhatsApp (donde cada canal es un número físico), aquí el bot es el canal y los destinatarios se identifican por su `chat_id`.

```sql
CREATE TABLE telegram_channels (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL,
  bot_token     TEXT NOT NULL,         -- cifrado en reposo (AES-256)
  bot_username  VARCHAR(100) NOT NULL, -- ej: @RifasExpressBot
  display_name  VARCHAR(100),
  secret_token  TEXT NOT NULL,         -- token para validar webhooks de Telegram (X-Telegram-Bot-Api-Secret-Token)
  status        VARCHAR(20) DEFAULT 'ACTIVE',
  created_at    TIMESTAMP DEFAULT NOW()
);

-- Destinatarios que activaron el bot (tienen chat_id conocido)
CREATE TABLE telegram_recipients (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id    UUID NOT NULL REFERENCES telegram_channels(id),
  chat_id       BIGINT NOT NULL,       -- ID permanente del usuario en Telegram
  order_token   VARCHAR(100) NOT NULL, -- token usado en el deep link para mapear la orden
  activated_at  TIMESTAMP DEFAULT NOW(),
  UNIQUE(channel_id, chat_id)
);
```

**Seguridad del `bot_token`:** a diferencia de la API key del servicio (que vive en `.env`), el `bot_token` de cada canal es por tenant y debe persistir en base de datos. Se cifra con AES-256 usando una clave maestra que sí vive en `.env` (`ENCRYPTION_KEY`). Nunca se devuelve en texto plano en ningún endpoint.

### 2.3 Flujo de Activación: Deep Link

Este es el flujo para que un comprador pueda recibir mensajes del bot. Sin este paso, el bot no puede escribirle.

```
1. Comprador elige "Telegram" como canal durante la compra en rifaexpress.
2. rifaexpress llama: POST /telegram/activation-link
   Body: { channelId, orderToken: "uuid-unico-por-orden" }
   Respuesta: { activationLink: "https://t.me/RifasExpressBot?start=ORDER_TOKEN" }

3. rifaexpress muestra ese link al comprador ("Activar notificaciones por Telegram →").

4. Comprador hace click → se abre Telegram → presiona "Start".

5. Telegram envía al webhook del servicio:
   { message: { from: { id: 123456789 }, text: "/start ORDER_TOKEN" } }

6. El servicio mapea: ORDER_TOKEN → chat_id 123456789 → guarda en telegram_recipients.

7. A partir de aquí el bot puede enviarle mensajes.
   El servicio notifica a rifaexpress: POST al webhook configurado o evento WS:
   { event: "telegram.recipient.activated", orderToken, chatId }
```

### 2.4 Webhook del Bot

Telegram envía eventos al servicio via HTTP POST. El servicio debe registrar el webhook al iniciar:

```
POST https://api.telegram.org/bot{token}/setWebhook
Body: { url: "https://tu-servicio.com/telegram/webhook/{channelId}" }
```

El endpoint del servicio:

```
POST /telegram/webhook/:channelId
```

Este endpoint es **público** (Telegram no puede enviar API key), pero se valida mediante el `secret_token` que Telegram incluye en el header `X-Telegram-Bot-Api-Secret-Token`. Se configura al registrar el webhook y se guarda en la tabla `telegram_channels`.

### 2.5 Envío de Mensajes

El backend del producto llama exactamente igual que para WhatsApp, solo cambia el `channelType`:

```
POST /notifications
X-API-Key: <key>

{
  "channelId": "uuid-del-canal-telegram",
  "channelType": "telegram",
  "recipient": "123456789",   // chat_id como string
  "message": "Tu boleto #42 fue confirmado. ¡Buena suerte!"
}
```

El servicio verifica que el `chat_id` esté en `telegram_recipients` (que el usuario activó el bot). Si no está, rechaza con `422` y mensaje claro: `"El destinatario no ha activado el bot de Telegram. Generar activation link."`.

### 2.6 Colas BullMQ para Telegram

Aunque la API oficial de Telegram tiene límites generosos (1.000 mensajes/minuto global, 1 mensaje/segundo por chat individual) y el riesgo de baneo es muy bajo, el módulo Telegram **sí usa BullMQ** para mantener consistencia arquitectónica con WhatsApp y simplificar el tracking de jobs:

- Cada canal Telegram tiene una cola BullMQ dedicada: `notifications:{channelId}` (mismo patrón que WhatsApp).
- La cola se configura con **concurrencia > 1** (hasta 15 jobs simultáneos) para aprovechar que Telegram permite envío paralelo respetando el rate global de 1.000/min.
- Se aplica un rate limiter en el worker: máximo 15 mensajes/segundo (para respetar el global de 1.000/min con margen).
- Retry de 3 intentos con backoff exponencial para mensajes fallidos.
- **No se implementa warm-up ni retardos anti-baneo** para Telegram (solo aplican a WhatsApp).

**Ventajas de usar BullMQ también para Telegram:**

1. Se genera `jobId` al encolar → la response de `POST /notifications` es idéntica independientemente del canal.
2. El registro en `notification_jobs` se crea inmediatamente → `GET /notifications/:jobId/status` funciona para ambos canales.
3. Consistencia: un solo procesador puede evaluar `channel_type` y delegar al servicio correspondiente.

### 2.7 Límites Oficiales de la API de Telegram

| Límite                           | Valor            |
| -------------------------------- | ---------------- |
| Mensajes al mismo usuario        | 1/segundo        |
| Mensajes broadcast (grupos)      | 30/segundo       |
| Mensajes por minuto (bot global) | 1.000/minuto     |
| Tamaño máximo del mensaje        | 4.096 caracteres |

**Estrategia de envío masivo:** Para el caso de rifas con 10.000 participantes, el servicio procesa la cola con concurrencia de ~15 workers simultáneos respetando el rate global de 1.000/min. Esto permite enviar 10.000 mensajes en **~10 minutos** (vs. ~3 horas en modo serial). Si se quiere más throughput, se pueden usar múltiples bots (uno por canal/tenant), lo cual ya está contemplado en el modelo de datos.

---

## 3. Contingencia wa.me

### 3.1 Qué es y cuándo aplica

Cuando un canal WhatsApp alcanza su límite diario de envío (por warm-up o por la política de 2 mensajes/día de Meta), los jobs se acumulan en cola. Como medida de contingencia rápida, el organizador puede desde su panel en rifaexpress ver un listado de números pendientes con links `wa.me` pre-armados para enviarlos manualmente desde su propio teléfono.

Este mecanismo no es automatizado; es una herramienta de gestión para el organizador, no para el sistema.

### 3.2 Endpoint

```
GET /channels/:channelId/contingency-links?status=QUEUED&limit=50
X-API-Key: <key>
```

Respuesta:

```json
{
  "channelId": "uuid",
  "channelStatus": "LIMIT_REACHED",
  "dailyLimitReached": true,
  "pendingCount": 312,
  "links": [
    {
      "jobId": "uuid",
      "recipient": "5491112345678",
      "waLink": "https://wa.me/5491112345678?text=Tu%20boleto%20%2342%20fue%20confirmado...",
      "message": "Tu boleto #42 fue confirmado. ¡Buena suerte!",
      "queuedAt": "2024-01-01T10:00:00Z"
    }
  ],
  "generatedAt": "2024-01-01T14:00:00Z"
}
```

El campo `waLink` abre WhatsApp Web/app directamente con el número y el mensaje pre-escrito. El organizador solo tiene que enviar.

### 3.3 Marcado de enviados manualmente

El organizador puede marcar jobs como enviados manualmente para que no se reenvíen cuando el canal se recupere:

```
PATCH /notifications/:jobId/status
X-API-Key: <key>
Body: { "status": "MANUALLY_SENT", "note": "Enviado vía wa.me contingencia" }
```

Esto evita que el usuario reciba el mismo mensaje dos veces.

### 3.4 Evento WS cuando se alcanza el límite

Cuando el canal WhatsApp llega al límite diario, el servicio emite automáticamente:

```json
{
  "event": "channel.limit_reached",
  "channelId": "uuid",
  "limitType": "daily_warmup" | "meta_policy",
  "pendingJobs": 312,
  "resetsAt": "2024-01-02T00:00:00Z",
  "contingencyEndpoint": "/channels/uuid/contingency-links"
}
```

Rifaexpress recibe este evento y puede mostrar un aviso proactivo al organizador en su panel.

---

## 4. Impacto en la Arquitectura del PRD v3.0

### 4.1 Cambios al modelo de notificaciones

El campo `channelType` se agrega al DTO de `POST /notifications` (ya incluido en v3.0 §8) y la columna `channel_type` a `notification_jobs` (ya incluida en v3.0 §9).

El procesador BullMQ evalúa `channel_type` del job y delega al `WhatsappService` o al `TelegramService` según corresponda. La configuración de la cola difiere: WhatsApp procesa 1 job a la vez con retardos anti-baneo; Telegram procesa hasta 15 jobs simultáneos con rate limiter de 1.000/min.

### 4.2 Estructura de código adicional

```
src/
├── telegram/
│   ├── telegram.module.ts
│   ├── telegram.controller.ts       # POST /telegram/webhook/:channelId
│   │                                # POST /telegram/activation-link
│   ├── telegram.service.ts          # envío, retry, registro de chat_id
│   ├── telegram-channel.service.ts  # CRUD canales Telegram
│   └── dto/
├── contingency/
│   ├── contingency.module.ts
│   ├── contingency.controller.ts    # GET /channels/:id/contingency-links
│   │                                # PATCH /notifications/:jobId/status
│   └── contingency.service.ts       # generación de wa.me links, marcado manual
```

### 4.3 Nuevos endpoints (complementarios al v3.0)

```
POST   /channels                                     → Crear canal (unificado, con type: 'whatsapp' | 'telegram')
GET    /channels/:id/status                           → Estado del canal (aplica para ambos tipos)
POST   /telegram/activation-link                      → Generar deep link de activación
POST   /telegram/webhook/:channelId                   → Webhook de Telegram (público + secret_token)
GET    /channels/:channelId/contingency-links          → Links wa.me de jobs pendientes
PATCH  /notifications/:jobId/status                    → Marcar como enviado manualmente
```

> **Nota sobre `POST /channels`:** El endpoint es unificado. El body incluye un campo `type: 'whatsapp' | 'telegram'`. Para WhatsApp se espera la conexión WS para recibir el QR. Para Telegram se envía `botToken`, `botUsername` y el servicio registra el webhook automáticamente.

---

## 5. Lo que este servicio NO hace (límite de responsabilidades)

Para mantener el scope claro:

- **No gestiona la preferencia de canal del comprador.** Eso lo guarda y decide rifaexpress. Este servicio recibe el canal ya elegido en cada request.
- **No muestra el panel de contingencia.** El panel vive en rifaexpress; este servicio solo expone el endpoint con los datos.
- **No envía los mensajes wa.me.** Son links que el organizador usa manualmente desde su teléfono.
- **No valida si el comprador tiene Telegram instalado.** Si el comprador eligió Telegram y no activó el bot, el servicio rechaza con `422` y rifaexpress debe gestionar el fallback (ej. ofrecer correo).

---

## 6. Plan de Desarrollo — Fases del Módulo

### Fase T1: Bot Telegram básico

- Registro de canal Telegram con `bot_token` cifrado.
- Webhook funcional, validación `secret_token`.
- `POST /notifications` con `channelType: telegram` → envío directo con retry.
- `POST /telegram/activation-link` + flujo `/start ORDER_TOKEN` → guarda `chat_id`.

### Fase T2: Contingencia wa.me

- `GET /channels/:id/contingency-links` con generación de links `wa.me`.
- `PATCH /notifications/:jobId/status` para marcado manual.
- Evento WS `channel.limit_reached` con referencia al endpoint de contingencia.

### Fase T3: Integración con Warm-Up y Límites

- El evento `channel.limit_reached` diferencia entre límite de warm-up y límite Meta.
- Los jobs expirados por TTL en WhatsApp sugieren automáticamente el canal Telegram como alternativa en el evento WS (si el tenant tiene un canal Telegram configurado).

---

## 7. Riesgos y Consideraciones

- **El bot no puede escribir primero.** Si el comprador no completó el flujo de activación (click en deep link + Start), el bot no puede notificarle. Rifaexpress debe manejar este caso mostrando el link de activación de nuevo o ofreciendo fallback a correo.
- **El `bot_token` es una credencial crítica.** Si se filtra, cualquiera puede enviar mensajes en nombre del bot. Cifrado en reposo obligatorio; nunca expuesto en logs ni en respuestas API.
- **Los links wa.me son solo de WhatsApp Web/app.** No son mensajes enviados por el servicio; el organizador los usa manualmente. Si el organizador no actúa, los compradores no reciben nada. Debe haber un aviso claro en el panel de rifaexpress.
- **Límite de 1 msg/seg de Telegram por usuario.** Para 10.000 destinatarios son ~3 horas de envío. Comunicar esta expectativa al organizador en el panel.

---

## 8. Versión del Documento

- **Versión:** 1.0
- **Fecha:** Febrero 2026
- **Estado:** Mini-PRD complementario al PRD principal v3.0 — Bot Telegram oficial, deep link de activación, contingencia wa.me, sin gestión de preferencias de usuario en este servicio.
