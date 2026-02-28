# Tarea 09: Baileys Session Service

> **Fase:** 2 — Core WhatsApp
> **Depende de:** Tareas 07, 08
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el servicio que gestiona el ciclo de vida de las sesiones Baileys: iniciar socket, manejar eventos (QR, conexión, desconexión), reconexión automática, y envío de mensajes.

## Archivos a Crear

| Archivo                                   | Propósito                   |
| ----------------------------------------- | --------------------------- |
| `src/whatsapp/baileys-session.service.ts` | Gestión de sesiones Baileys |

## Archivos a Modificar

| Archivo                           | Cambio                                                     |
| --------------------------------- | ---------------------------------------------------------- |
| `src/whatsapp/whatsapp.module.ts` | Agregar `BaileysSessionService` como provider y exportarlo |

## Dependencias de Código

- **Usa:** `ChannelRegistry` de Tarea 08 (inyectado)
- **Usa:** `usePostgresAuthState` de Tarea 07
- **Usa:** `Repository<ChannelAuthState>` de Tarea 03 (inyectado vía `@InjectRepository`)
- **Usa:** `Repository<Channel>` de Tarea 03 (para actualizar estado del canal en DB)
- **Emite:** eventos vía `EventEmitter2` (o patrón observer) para que el WebSocket Gateway los retransmita (Tarea 15-16)

## Instrucciones

### Método `initSession(channelId, companyId)`

1. Cargar auth state desde PostgreSQL con `usePostgresAuthState(channelId, repo)`
2. Crear socket Baileys:

```typescript
const sock = makeWASocket({
  auth: state,
  printQRInTerminal: false,
  browser: ["WhatsApp Notification Service", "Chrome", "120.0"], // fingerprint
});
```

3. Registrar en `ChannelRegistry` con status `CONNECTING`
4. Configurar event listeners:

### Event Handlers

**`connection.update`:**

- `qr` → actualizar status a `QR_PENDING`, emitir evento `channel.qr` con el QR string y timestamp de expiración (~20 seg)
- `connection: 'open'` → actualizar status a `CONNECTED` en registry y DB, emitir evento `channel.status`
- `connection: 'close'` → evaluar `lastDisconnect.error`:
  - Si es `DisconnectReason.loggedOut` → limpiar auth state, status `DISCONNECTED`, emitir evento
  - Si es reconectable → status `DISCONNECTED`, emitir evento, intentar reconexión con backoff exponencial (max 5 intentos, delays: 2s, 4s, 8s, 16s, 32s)

**`creds.update`:**

- Llamar `saveCreds()` para persistir en PostgreSQL

### Método `sendMessage(channelId, recipient, message)`

1. Obtener socket del `ChannelRegistry`
2. Si no existe o status !== `CONNECTED` → throw `ServiceUnavailableException`
3. Llamar `sock.sendMessage(recipient + '@s.whatsapp.net', { text: message })`
4. Retornar resultado

### Método `destroySession(channelId)`

1. Obtener socket del `ChannelRegistry`
2. Llamar `sock.logout()` y `sock.end()`
3. Eliminar del `ChannelRegistry`
4. Eliminar auth state de PostgreSQL (CASCADE en FK lo hace automático si se borra el canal)

### Método `reconnect(channelId)`

1. Destruir socket actual sin borrar auth state
2. Llamar `initSession()` de nuevo con el channelId existente

### Al arrancar el servicio (`onModuleInit`)

Cargar todos los canales con status `CONNECTED` de la DB e intentar reconectar cada uno automáticamente.

## Consideraciones de Arquitectura

- **No inyectar WebSocket Gateway** directamente en este servicio (evitar circular dep). Usar `EventEmitter2` de NestJS para desacoplar. El gateway escuchará estos eventos.
- **No acceder a BullMQ** desde aquí. El processor (Tarea 13) es quien llama a `sendMessage()`.

## Criterios de Aceptación

- [ ] `initSession()` genera QR y emite evento
- [ ] Escanear QR conecta el socket y persiste la sesión en PostgreSQL
- [ ] `sendMessage()` envía un mensaje al destinatario
- [ ] Al reiniciar el proceso, `onModuleInit` reconecta las sesiones existentes sin QR
- [ ] Desconexión inesperada lanza reconexión automática con backoff
- [ ] `destroySession()` limpia registry, socket y auth state
