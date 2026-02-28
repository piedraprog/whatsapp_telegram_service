# Tarea 15: WebSocket Gateway

> **Fase:** 4 — WebSocket
> **Depende de:** Tareas 05, 09
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el WebSocket gateway con autenticación por JWT Bearer (mismo enfoque que REST: el servicio solo verifica; el backend envía el token que genera con el secret compartido), suscripción a canales, y ping/pong keepalive.

## Archivos a Crear

| Archivo                         | Propósito                   |
| ------------------------------- | --------------------------- |
| `src/gateway/events.gateway.ts` | WebSocket gateway principal |
| `src/gateway/gateway.module.ts` | Módulo del gateway          |

## Archivos a Modificar

| Archivo             | Cambio                   |
| ------------------- | ------------------------ |
| `src/app.module.ts` | Importar `GatewayModule` |

## Dependencias de Código

- **Usa:** `JwtService` (y `JWT_SECRET`) para verificar Bearer token en conexión
- **Escucha:** eventos de `EventEmitter2` emitidos por `BaileysSessionService` (Tarea 09) y `NotificationProcessorService` (Tarea 13)
- **No importa** WhatsappModule directamente (usa EventEmitter para desacoplar)

## Instrucciones

### Gateway

```typescript
@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/ws',
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {

  @WebSocketServer()
  server: Server;

  private subscriptions = new Map<string, Set<string>>(); // channelId → Set<socketId>
```

### Autenticación en conexión

En `handleConnection(client)`:

1. Extraer token del handshake: `client.handshake.auth.token` o header `Authorization: Bearer <token>` si el cliente lo envía
2. Verificar JWT con `JwtService.verify(token, { algorithms: ['HS384'] })` (mismo secret que REST)
3. Si inválido o expirado → `client.disconnect(true)` (código 4401)

### Eventos del cliente → servidor

| Evento        | Payload                 | Acción                                       |
| ------------- | ----------------------- | -------------------------------------------- |
| `subscribe`   | `{ channelId: string }` | Agregar client al room `channel:{channelId}` |
| `unsubscribe` | `{ channelId: string }` | Remover del room                             |
| `ping`        | —                       | Responder con `pong` + timestamp             |

### Eventos del servidor → cliente (via rooms)

| Evento                         | Cuándo se emite                | Room destino          |
| ------------------------------ | ------------------------------ | --------------------- |
| `channel.qr`                   | QR generado por Baileys        | `channel:{channelId}` |
| `channel.status`               | Conexión/desconexión del canal | `channel:{channelId}` |
| `notification.delivered`       | Job procesado exitosamente     | `channel:{channelId}` |
| `notification.failed`          | Job falló o expiró             | `channel:{channelId}` |
| `channel.limit_reached`        | Se alcanzó límite de warm-up   | `channel:{channelId}` |
| `telegram.recipient.activated` | Recipient confirmó Telegram    | `channel:{channelId}` |
| `channel.provider_switched`    | Failover a proveedor oficial   | `channel:{channelId}` |

### Suscripción a EventEmitter2

```typescript
@OnEvent('channel.qr')
handleQr(payload: { channelId: string; qr: string; expiresAt: Date }) {
  this.server.to(`channel:${payload.channelId}`).emit('channel.qr', {
    qr: payload.qr,
    expiresAt: payload.expiresAt,
  });
}

// Repetir para cada tipo de evento...
```

### handleDisconnect

Limpiar todas las suscripciones del socket desconectado.

## Criterios de Aceptación

- [ ] Conexión WS sin Bearer JWT válido → rechazada inmediatamente (4401)
- [ ] Conexión con JWT válido (mismo secret que REST) → conecta
- [ ] `subscribe` a un canal → el client recibe eventos de ese canal
- [ ] `ping` → responde `pong` con timestamp
- [ ] Eventos de Baileys (QR, status) se retransmiten a los clientes suscritos
- [ ] Al desconectarse, se limpian las suscripciones
