# Tarea 17: Anti-Ban Delays & Composing

> **Fase:** 5 — Anti-Ban & Production
> **Depende de:** Tarea 13
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Integrar delays variables y simulación de "composing" (typing indicator) en el procesador de notificaciones WhatsApp para evadir la detección de bots por parte de WhatsApp.

## Archivos a Crear

| Archivo                         | Propósito                      |
| ------------------------------- | ------------------------------ |
| `src/whatsapp/anti-ban.util.ts` | Funciones de delay y composing |

## Archivos a Modificar

| Archivo                                        | Cambio                                       |
| ---------------------------------------------- | -------------------------------------------- |
| `src/notifications/notifications.processor.ts` | Integrar delays antes de cada envío WhatsApp |

## Instrucciones

### 1. `anti-ban.util.ts`

```typescript
/**
 * Calcula un delay aleatorio entre min y max milisegundos.
 * Para WhatsApp, usar rangos de 3-8 segundos entre mensajes normales
 * y 8-15 segundos entre mensajes a números nuevos.
 */
export function randomDelay(minMs: number, maxMs: number): number {
  return Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
}

/**
 * Envía indicador de "typing" (presenceUpdate) por una duración aleatoria
 * antes de enviar el mensaje real.
 */
export async function simulateTyping(
  socket: WASocket,
  recipientJid: string,
  durationMs?: number,
): Promise<void> {
  const typeDuration = durationMs || randomDelay(1500, 4000);
  await socket.presenceSubscribe(recipientJid);
  await socket.sendPresenceUpdate("composing", recipientJid);
  await new Promise((resolve) => setTimeout(resolve, typeDuration));
  await socket.sendPresenceUpdate("paused", recipientJid);
}
```

### 2. Integrar en el Processor

Antes de cada `sendMessage()` para WhatsApp:

```typescript
// 1. Delay entre mensajes (anti-flood)
const delay = randomDelay(3000, 8000); // 3-8 segundos
await new Promise((resolve) => setTimeout(resolve, delay));

// 2. Simular typing (anti-bot detection)
await simulateTyping(socket, recipientJid);

// 3. Ahora sí enviar
await socket.sendMessage(recipientJid, { text: resolvedMessage });
```

### 3. No aplicar a Telegram

Estos delays y composing **solo aplican a WhatsApp**. Telegram no tiene este tipo de detección anti-bot. El processor debe condicionar:

```typescript
if (channelType === "whatsapp") {
  await this.applyAntiBanMeasures(socket, recipientJid);
}
// enviar mensaje...
```

## Criterios de Aceptación

- [ ] Entre cada mensaje WhatsApp hay un delay aleatorio de 3-8 segundos
- [ ] Antes de cada mensaje WhatsApp se envía "composing" por 1.5-4 segundos
- [ ] Los delays no aplican a mensajes Telegram
- [ ] Los delays NO retardan la verificación de TTL (se verifica ANTES del delay)
