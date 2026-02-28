# Tarea 22: Telegram Channel & Activation

> **Fase:** T1 — Telegram Bot
> **Depende de:** Tareas 10, 21
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el módulo Telegram con: (1) registro de bot Telegram como canal en el servicio, (2) webhook para recibir updates de Telegram, y (3) flujo de activación de destinatarios vía deep link.

## Archivos a Crear

| Archivo                                     | Propósito                |
| ------------------------------------------- | ------------------------ |
| `src/telegram/telegram.module.ts`           | Módulo Telegram          |
| `src/telegram/telegram.controller.ts`       | Endpoints REST y webhook |
| `src/telegram/telegram-channel.service.ts`  | CRUD de canales Telegram |
| `src/telegram/dto/register-telegram.dto.ts` | DTO para registrar bot   |

## Archivos a Modificar

| Archivo                            | Cambio                                                          |
| ---------------------------------- | --------------------------------------------------------------- |
| `src/channels/channels.service.ts` | Delegar a `TelegramChannelService` cuando `type === 'telegram'` |
| `src/app.module.ts`                | Importar `TelegramModule`                                       |

## Dependencias de Código

- **Usa:** `Repository<TelegramChannel>` de Tarea 21
- **Usa:** `Repository<TelegramRecipient>` de Tarea 21
- **Usa:** `encrypt()` / `decrypt()` de `src/common/encryption.util.ts` (Tarea 06)
- **Usa:** `ConfigService` para `ENCRYPTION_KEY`
- **Emite:** `EventEmitter2` evento `telegram.recipient.activated`

## Instrucciones

### 1. Registro de Bot Telegram (dentro del flujo `POST /channels`)

Cuando `ChannelsService` recibe un `CreateChannelDto` con `type === 'telegram'`:

1. Validar que `botToken` y `botUsername` están presentes
2. Verificar el token con la API de Telegram: `GET https://api.telegram.org/bot{token}/getMe`
3. Cifrar `botToken` con `encrypt(botToken, encryptionKey)`
4. Generar `secretToken` aleatorio (32 chars hexadecimal)
5. Registrar webhook en Telegram:
   ```
   POST https://api.telegram.org/bot{token}/setWebhook
   Body: {
     url: "https://{BASE_URL}/telegram/webhook/{channelId}",
     secret_token: secretToken
   }
   ```
6. Crear registro en `channels` (parent) con `status: 'CONNECTED'`
7. Crear registro en `telegram_channels`
8. Crear worker BullMQ para este canal (Tarea 11, con concurrencia 15)
9. Retornar `{ channelId, status: 'CONNECTED', botUsername }`

### 2. Webhook endpoint

```typescript
@Public() // No requiere API key (viene de Telegram)
@Post('telegram/webhook/:channelId')
async handleWebhook(
  @Param('channelId') channelId: string,
  @Headers('x-telegram-bot-api-secret-token') secretToken: string,
  @Body() update: TelegramUpdate,
) {
  // 1. Validar secretToken contra el guardado en telegram_channels
  // 2. Procesar el update según el tipo
}
```

### 3. Procesar updates del webhook

Solo manejar mensajes de tipo `/start {payload}`:

```typescript
if (update.message?.text?.startsWith("/start ")) {
  const payload = update.message.text.split(" ")[1]; // base64 del externalId
  const externalId = Buffer.from(payload, "base64").toString();
  const chatId = update.message.chat.id;

  // Buscar recipient en telegram_recipients por (channelId, externalId)
  // Si existe y no está activado:
  //   - Actualizar chatId y activated=true, activatedAt=now
  //   - Emitir evento telegram.recipient.activated
  //   - Responder al usuario: "✅ Activación exitosa. Recibirás notificaciones aquí."
  // Si ya está activado:
  //   - Responder: "Ya estás registrado."
  // Si no existe:
  //   - Responder: "Link de activación inválido."
}
```

### 4. Endpoint de generación de link de activación

```typescript
@Post('telegram/activation-link')
async generateActivationLink(@Body() dto: GenerateActivationLinkDto) {
  // dto: { channelId, externalId }

  // 1. Verificar canal Telegram existe
  // 2. Buscar o crear TelegramRecipient (channelId, externalId)
  // 3. Obtener botUsername del canal
  // 4. Generar deep link:
  const payload = Buffer.from(dto.externalId).toString('base64');
  const link = `https://t.me/${botUsername}?start=${payload}`;

  return { activationLink: link, externalId: dto.externalId };
}
```

### 5. DTO

```typescript
export class GenerateActivationLinkDto {
  @IsUUID() channelId: string;
  @IsString() @MaxLength(50) externalId: string;
}
```

### Flujo completo del usuario final

1. Backend cliente llama `POST /telegram/activation-link` → obtiene deep link
2. Backend muestra el link al usuario final (en UI del pago, email, etc.)
3. Usuario abre link → abre Telegram → ve botón "START"
4. Usuario presiona START → Telegram manda `/start {payload}` al webhook
5. El servicio activa al recipient → emite evento WS `telegram.recipient.activated`
6. A partir de ahora, las notificaciones con `channelType: 'telegram'` a ese `externalId` se envían a Telegram

## Criterios de Aceptación

- [ ] `POST /channels` con `type: 'telegram'` registra webhook y crea canal
- [ ] Webhook valida `secretToken` y rechaza requests inválidos
- [ ] `/start {payload}` activa el recipient y guarda `chatId`
- [ ] `POST /telegram/activation-link` genera deep link correcto
- [ ] Evento `telegram.recipient.activated` se emite por WS
- [ ] `botToken` nunca aparece en texto plano en responses ni logs
