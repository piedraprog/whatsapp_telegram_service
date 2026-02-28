# Tarea 11: BullMQ Setup

> **Fase:** 3 — Notifications & Queues
> **Depende de:** Tarea 02
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Configurar BullMQ con Redis para el sistema de colas. Las colas se crean dinámicamente por canal (`notifications:{channelId}`).

## Archivos a Crear

| Archivo                      | Propósito                                       |
| ---------------------------- | ----------------------------------------------- |
| `src/queue/queue.module.ts`  | Módulo global de configuración BullMQ           |
| `src/queue/queue.service.ts` | Servicio para crear/obtener colas dinámicamente |

## Archivos a Modificar

| Archivo             | Cambio                 |
| ------------------- | ---------------------- |
| `src/app.module.ts` | Importar `QueueModule` |

## Instrucciones

### 1. `QueueModule`

Registrar BullMQ con la conexión Redis desde config:

```typescript
@Module({
  imports: [
    BullModule.forRootAsync({
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get("redis.host"),
          port: config.get("redis.port"),
        },
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [QueueService],
  exports: [QueueService, BullModule],
})
export class QueueModule {}
```

### 2. `QueueService`

Servicio que gestiona colas dinámicas por canal:

```typescript
@Injectable()
export class QueueService {
  private queues = new Map<string, Queue>();

  constructor(@InjectConnection() private connection: IORedis) {}

  getOrCreateQueue(channelId: string): Queue {
    if (this.queues.has(channelId)) return this.queues.get(channelId);

    const queue = new Queue(`notifications:${channelId}`, {
      connection: this.connection,
      defaultJobOptions: {
        removeOnComplete: true,
        removeOnFail: 100, // mantener últimos 100 fallidos para debugging
      },
    });

    this.queues.set(channelId, queue);
    return queue;
  }

  async addJob(channelId: string, data: any, opts?: JobsOptions): Promise<Job> {
    const queue = this.getOrCreateQueue(channelId);
    return queue.add("send-notification", data, opts);
  }

  async removeQueue(channelId: string): Promise<void> {
    const queue = this.queues.get(channelId);
    if (queue) {
      await queue.close();
      this.queues.delete(channelId);
    }
  }
}
```

### Consideraciones

- **No crear una cola estática registrada en el módulo.** Las colas son dinámicas porque cada canal tiene la suya.
- **La conexión Redis** debe ser compartida entre todas las colas.
- Los workers/processors se crean en la Tarea 13.

## Criterios de Aceptación

- [ ] La conexión a Redis se establece al arrancar
- [ ] `getOrCreateQueue('canal-1')` crea cola `notifications:canal-1`
- [ ] Llamar `getOrCreateQueue('canal-1')` dos veces retorna la misma instancia
- [ ] `addJob()` encola un job correctamente
- [ ] `removeQueue()` cierra la cola sin afectar otras
