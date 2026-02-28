# Tarea 13: Notifications Processor

> **Fase:** 3 — Notifications & Queues
> **Depende de:** Tareas 09, 11, 12
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Crear el procesador BullMQ que consume jobs de las colas, valida TTL, aplica spintax, delega al servicio de envío correspondiente (WhatsApp o Telegram), y actualiza el estado del job.

## Archivos a Crear

| Archivo                                        | Propósito                          |
| ---------------------------------------------- | ---------------------------------- |
| `src/notifications/notifications.processor.ts` | Worker BullMQ que procesa los jobs |

## Archivos a Modificar

| Archivo                                     | Cambio              |
| ------------------------------------------- | ------------------- |
| `src/notifications/notifications.module.ts` | Registrar processor |

## Dependencias de Código

- **Usa:** `BaileysSessionService.sendMessage()` de Tarea 09 (para WhatsApp)
- **Usa:** `resolveSpintax()` de Tarea 06 (`src/common/spintax.util.ts`)
- **Usa:** `Repository<NotificationJob>` de Tarea 03 (para actualizar status)
- **Emite:** eventos vía `EventEmitter2` (`notification.delivered`, `notification.failed`)
- **No usa** TelegramService aún (se integra en Tarea 23)

## Instrucciones

### Processor

```typescript
@Processor('notifications:{channelId}', { /* dynamic queue name */ })
```

**⚠️ BullMQ no soporta wildcards en nombres de cola para `@Processor`.** En su lugar, crear workers dinámicamente cuando se crea un canal:

```typescript
@Injectable()
export class NotificationProcessorService implements OnModuleInit {
  private workers = new Map<string, Worker>();

  createWorker(channelId: string, channelType: string) {
    const concurrency = channelType === "telegram" ? 15 : 1;

    const worker = new Worker(
      `notifications:${channelId}`,
      async (job) => this.processJob(job),
      { connection: this.redisConnection, concurrency },
    );

    this.workers.set(channelId, worker);
  }
}
```

### `processJob(job)`

1. **Verificar TTL:** si `new Date() > job.data.expiresAt`:
   - Actualizar `notification_jobs.status` a `EXPIRED`
   - Emitir evento `notification.failed` con reason `'EXPIRED'`
   - Return (no enviar)

2. **Resolver spintax**: `message = resolveSpintax(job.data.message)`

3. **Evaluar `channelType`:**
   - `'whatsapp'` → llamar `baileysSessionService.sendMessage(channelId, recipient, message)`
   - `'telegram'` → llamar `telegramService.sendMessage(channelId, recipient, message)` (Tarea 23, por ahora throw 501)

4. **En caso de éxito:**
   - Actualizar `notification_jobs.status` a `DELIVERED`, `deliveredAt` = now
   - Emitir evento `notification.delivered`

5. **En caso de error:**
   - Actualizar `notification_jobs.status` a `FAILED`, guardar `error` message
   - Emitir evento `notification.failed`

### Gestión de Workers

- **Al crear canal** (desde `ChannelsService`): llamar `processorService.createWorker(channelId, channelType)`
- **Al eliminar canal**: llamar `processorService.removeWorker(channelId)` que cierra el worker
- **Al arrancar** (`onModuleInit`): crear workers para todos los canales activos en DB

### Concurrencia

| Canal Type | Concurrencia | Razón                                                  |
| ---------- | ------------ | ------------------------------------------------------ |
| WhatsApp   | 1            | Anti-baneo: un mensaje a la vez, con delays (Tarea 17) |
| Telegram   | 15           | Rate limit generoso: 1000/min global                   |

## Criterios de Aceptación

- [ ] Jobs encolados se procesan automáticamente
- [ ] WhatsApp: procesamiento secuencial (concurrencia 1)
- [ ] Jobs expirados por TTL se marcan como `EXPIRED` sin intentar enviar
- [ ] El mensaje enviado tiene spintax resuelto (variante aleatoria)
- [ ] Status del job se actualiza en `notification_jobs` (DELIVERED o FAILED)
- [ ] Eventos `notification.delivered` / `notification.failed` se emiten
- [ ] Al eliminar un canal, el worker se cierra correctamente
