# Tarea 16: WebSocket Events & Channel Subscription

> **Fase:** 4 — WebSocket
> **Depende de:** Tarea 15
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Integrar la emisión de eventos en los servicios existentes para que el gateway los retransmita, y verificar el flujo completo end-to-end: crear canal → QR por WS → escanear → status CONNECTED por WS → enviar notificación → delivery status por WS.

## Archivos a Modificar

| Archivo                                        | Cambio                                                        |
| ---------------------------------------------- | ------------------------------------------------------------- |
| `src/whatsapp/baileys-session.service.ts`      | Agregar `EventEmitter2.emit()` en los handlers de conexión/QR |
| `src/notifications/notifications.processor.ts` | Agregar `EventEmitter2.emit()` al completar/fallar jobs       |

## Dependencias de Código

- **Usa:** `EventEmitter2` de `@nestjs/event-emitter` (instalar si no está: `npm i @nestjs/event-emitter`)
- **Emite eventos a:** `EventsGateway` de Tarea 15 (desacoplado vía EventEmitter)

## Instrucciones

### 1. Instalar EventEmitter2 (si no se hizo en Tarea 01)

```bash
npm i @nestjs/event-emitter
```

Registrar en `app.module.ts`:

```typescript
EventEmitterModule.forRoot();
```

### 2. Definir contratos de eventos

Crear `src/gateway/events/event-payloads.ts` con interfaces tipadas:

```typescript
export interface ChannelQrEvent {
  channelId: string;
  companyId: string;
  qr: string;
  expiresAt: Date;
}

export interface ChannelStatusEvent {
  channelId: string;
  companyId: string;
  status: string; // CONNECTED | DISCONNECTED | QR_PENDING
  phoneNumber?: string;
}

export interface NotificationDeliveredEvent {
  channelId: string;
  companyId: string;
  jobId: string;
  recipient: string;
  deliveredAt: Date;
}

export interface NotificationFailedEvent {
  channelId: string;
  companyId: string;
  jobId: string;
  recipient: string;
  error: string;
  reason: "EXPIRED" | "SEND_ERROR" | "CHANNEL_DISCONNECTED";
}
```

### 3. Emitir desde `BaileysSessionService`

En el handler de `connection.update`:

```typescript
this.eventEmitter.emit("channel.qr", { channelId, companyId, qr, expiresAt });
this.eventEmitter.emit("channel.status", { channelId, companyId, status });
```

### 4. Emitir desde `NotificationProcessorService`

Después de `DELIVERED`:

```typescript
this.eventEmitter.emit("notification.delivered", {
  channelId,
  companyId,
  jobId,
  recipient,
  deliveredAt,
});
```

Después de `FAILED` o `EXPIRED`:

```typescript
this.eventEmitter.emit("notification.failed", {
  channelId,
  companyId,
  jobId,
  recipient,
  error,
  reason,
});
```

## Criterios de Aceptación

- [ ] Al crear canal → cliente WS suscrito recibe evento `channel.qr`
- [ ] Al conectar canal → cliente recibe `channel.status` con status `CONNECTED`
- [ ] Al enviar notificación y entregarla → cliente recibe `notification.delivered`
- [ ] Al fallar notificación → cliente recibe `notification.failed` con el error
- [ ] Clientes no suscritos a un canal NO reciben sus eventos
