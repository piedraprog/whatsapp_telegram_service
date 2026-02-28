# Tarea 25: Limit Events & Integration

> **Fase:** T2 — Contingencia wa.me
> **Depende de:** Tareas 15, 18
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Conectar los eventos de límite alcanzado con el WebSocket gateway para que el backend consumidor sepa cuándo activar la contingencia. Además, diferenciar el tipo de límite (warm-up vs política Meta).

## Archivos a Modificar

| Archivo                                | Cambio                                          |
| -------------------------------------- | ----------------------------------------------- |
| `src/whatsapp/warmup.service.ts`       | Emitir evento con `limitType` diferenciado      |
| `src/gateway/events.gateway.ts`        | Escuchar y retransmitir `channel.limit_reached` |
| `src/gateway/events/event-payloads.ts` | Agregar interfaz `ChannelLimitReachedEvent`     |

## Dependencias de Código

- **Usa:** `EventEmitter2` para emitir/escuchar eventos
- **Modifica:** `WarmupService` de Tarea 18
- **Modifica:** `EventsGateway` de Tarea 15

## Instrucciones

### 1. Definir payload del evento

En `src/gateway/events/event-payloads.ts`:

```typescript
export interface ChannelLimitReachedEvent {
  channelId: string;
  companyId: string;
  limitType: "warmup" | "meta_policy";
  // warmup: límite diario por warm-up del canal (25/100/500)
  // meta_policy: límite de 2 msgs/día por destinatario
  currentCount: number;
  dailyLimit: number;
  message: string; // descripción legible
}
```

### 2. Emitir desde `WarmupService`

Cuando `incrementAndCheck()` detecta que se alcanzó el límite:

```typescript
this.eventEmitter.emit("channel.limit_reached", {
  channelId,
  companyId: channel.companyId,
  limitType: "warmup",
  currentCount: channel.dailySentCount,
  dailyLimit: this.getDailyLimit(channel),
  message: `Canal ${channelId} alcanzó el límite de warm-up: ${channel.dailySentCount}/${this.getDailyLimit(channel)} msgs/día`,
});
```

### 3. Emitir desde `RateLimiterService` (Tarea 19)

Cuando `canSendTo()` retorna false (2 msgs/día a mismo destinatario):

```typescript
this.eventEmitter.emit("channel.limit_reached", {
  channelId,
  companyId,
  limitType: "meta_policy",
  currentCount: 2,
  dailyLimit: 2,
  message: `Destinatario ${recipient} ya recibió 2 mensajes hoy (política Meta)`,
});
```

### 4. Escuchar en `EventsGateway`

```typescript
@OnEvent('channel.limit_reached')
handleLimitReached(payload: ChannelLimitReachedEvent) {
  this.server.to(`channel:${payload.channelId}`).emit('channel.limit_reached', payload);
}
```

### 5. Sugerencia de Telegram como alternativa

Cuando se emite `channel.limit_reached` con `limitType: 'warmup'`, el backend consumidor puede:

- Ofrecer al usuario final recibir por Telegram (si tiene activación)
- Mostrar los links wa.me de contingencia (Tarea 24)

**Esto se implementa en el backend consumidor**, no en este servicio. Este servicio solo emite el evento con toda la información necesaria para que el consumidor tome la decisión.

## Criterios de Aceptación

- [ ] Evento `channel.limit_reached` se emite por WS cuando se alcanza límite de warm-up
- [ ] Evento `channel.limit_reached` se emite por WS cuando se alcanza límite de 2/día por destinatario
- [ ] El payload incluye `limitType` para diferenciar
- [ ] El payload incluye `currentCount` y `dailyLimit` para que el consumidor muestre info al usuario
- [ ] Solo los clientes WS suscritos al canal reciben el evento
