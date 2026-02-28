# Tarea 23: Telegram Send & Processor Integration

> **Fase:** T1 — Telegram Bot
> **Depende de:** Tareas 13, 22
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el servicio de envío de mensajes por Telegram y conectarlo al processor de notificaciones para que los jobs con `channelType: 'telegram'` se envíen correctamente.

## Archivos a Crear

| Archivo                                 | Propósito                              |
| --------------------------------------- | -------------------------------------- |
| `src/telegram/telegram-send.service.ts` | Envío de mensajes vía Telegram Bot API |

## Archivos a Modificar

| Archivo                                        | Cambio                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `src/notifications/notifications.processor.ts` | Integrar `TelegramSendService` para `channelType === 'telegram'` |
| `src/telegram/telegram.module.ts`              | Agregar y exportar `TelegramSendService`                         |

## Dependencias de Código

- **Usa:** `Repository<TelegramChannel>` de Tarea 21 (para obtener botToken descifrado)
- **Usa:** `Repository<TelegramRecipient>` de Tarea 21 (para resolver externalId → chatId)
- **Usa:** `decrypt()` de `src/common/encryption.util.ts` (Tarea 06)
- **Usa:** `ConfigService` para `ENCRYPTION_KEY`

## Instrucciones

### 1. `TelegramSendService`

```typescript
@Injectable()
export class TelegramSendService {
  /**
   * Envía un mensaje a un recipient por Telegram.
   * @param channelId UUID del canal Telegram
   * @param recipient externalId del destinatario (busca chatId en telegram_recipients)
   * @param message texto del mensaje
   */
  async sendMessage(
    channelId: string,
    recipient: string,
    message: string,
  ): Promise<void> {
    // 1. Obtener TelegramChannel → descifrar botToken
    const channel = await this.telegramChannelRepo.findOne({
      where: { id: channelId },
    });
    if (!channel) throw new NotFoundException("Canal Telegram no encontrado");

    const botToken = decrypt(channel.botToken, this.encryptionKey);

    // 2. Resolver recipient (externalId) → chatId
    const recipientRecord = await this.telegramRecipientRepo.findOne({
      where: { channelId, externalId: recipient },
    });

    if (
      !recipientRecord ||
      !recipientRecord.activated ||
      !recipientRecord.chatId
    ) {
      throw new BadRequestException(
        `Recipient ${recipient} no está activado en Telegram para el canal ${channelId}`,
      );
    }

    // 3. Enviar mensaje vía Telegram Bot API
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: recipientRecord.chatId,
        text: message,
        parse_mode: "Markdown",
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      // Si error 429 (rate limited by Telegram): retry_after
      if (error.error_code === 429) {
        const retryAfter = error.parameters?.retry_after || 5;
        throw new Error(`TELEGRAM_RATE_LIMITED:${retryAfter}`);
      }
      throw new Error(`Telegram API error: ${error.description}`);
    }
  }
}
```

### 2. Integrar en Processor

Modificar `processJob()` en `notifications.processor.ts`:

```typescript
// En processJob(), después de verificar TTL y resolver spintax:
if (job.data.channelType === "telegram") {
  await this.telegramSendService.sendMessage(
    job.data.channelId,
    job.data.recipient,
    resolvedMessage,
  );
} else {
  // WhatsApp flow existente con anti-ban delays
  await this.applyAntiBanMeasures(socket, recipientJid);
  await socket.sendMessage(recipientJid, { text: resolvedMessage });
}
```

### 3. Manejo de rate limits de Telegram

Si `TelegramSendService` lanza error `TELEGRAM_RATE_LIMITED:{seconds}`:

- El processor debe **re-encolar el job** con delay de `seconds * 1000` ms
- No marcar como FAILED
- BullMQ soporta esto con: `throw new DelayedError({ delay: seconds * 1000 })`

### 4. Anti-ban NO aplica a Telegram

Los delays y "composing" de la Tarea 17 **no se ejecutan** para mensajes Telegram. Solo para WhatsApp.

### 5. Concurrencia del Worker Telegram

Recordar que en Tarea 13 se definió concurrencia 15 para canales Telegram (vs 1 para WhatsApp), ya que Telegram permite ~30 msgs/segundo a diferentes chats.

## Criterios de Aceptación

- [ ] Job con `channelType: 'telegram'` se envía por Telegram Bot API
- [ ] Recipient no activado → job falla con error descriptivo
- [ ] Rate limit 429 de Telegram → job se re-encola con delay
- [ ] No se aplican delays anti-ban para Telegram
- [ ] Worker Telegram procesa con concurrencia 15
- [ ] `botToken` nunca se loguea ni aparece en respuestas
