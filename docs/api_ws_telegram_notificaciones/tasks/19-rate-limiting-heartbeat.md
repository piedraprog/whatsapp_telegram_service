# Tarea 19: Rate Limiting & Heartbeat

> **Fase:** 5 — Anti-Ban & Production
> **Depende de:** Tareas 08, 09
> **Proyecto:** `whatsapp-notification-api/`

## Objetivo

Implementar dos mecanismos: (1) rate limiting por destinatario (máx 2 mensajes/día al mismo número para cumplir política Meta), y (2) heartbeat con Redis para detectar canales caídos y reconectar automáticamente.

## Archivos a Crear

| Archivo                                | Propósito                              |
| -------------------------------------- | -------------------------------------- |
| `src/whatsapp/rate-limiter.service.ts` | Control de 2 msgs/día por destinatario |
| `src/whatsapp/heartbeat.service.ts`    | Heartbeat en Redis + cron de detección |

## Archivos a Modificar

| Archivo                                        | Cambio                               |
| ---------------------------------------------- | ------------------------------------ |
| `src/whatsapp/whatsapp.module.ts`              | Agregar ambos servicios              |
| `src/notifications/notifications.processor.ts` | Verificar rate limit antes de enviar |

## Instrucciones

### Rate Limiter por Destinatario

Política: máximo 2 mensajes por destinatario por día (política de Meta para evitar reportes de spam).

Usar **Redis** para trackear con TTL automático:

```typescript
@Injectable()
export class RateLimiterService {
  constructor(@InjectRedis() private redis: Redis) {}

  /**
   * Verifica y registra un envío. Retorna true si se puede enviar.
   * Key: `ratelimit:{channelId}:{recipient}`, TTL: 24h
   */
  async canSendTo(channelId: string, recipient: string): Promise<boolean> {
    const key = `ratelimit:${channelId}:${recipient}`;
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, 86400); // TTL 24h
    }
    return count <= 2;
  }

  async getRemainingQuota(
    channelId: string,
    recipient: string,
  ): Promise<number> {
    const key = `ratelimit:${channelId}:${recipient}`;
    const count = parseInt((await this.redis.get(key)) || "0", 10);
    return Math.max(0, 2 - count);
  }
}
```

### Heartbeat Service

Cada canal activo publica un heartbeat en Redis con TTL:

```typescript
@Injectable()
export class HeartbeatService {
  private readonly HEARTBEAT_TTL = 60; // 60 segundos
  private readonly CHECK_INTERVAL = 45_000; // 45 segundos

  /**
   * Publica heartbeat para un canal (llamado periódicamente por el socket)
   */
  async beat(channelId: string): Promise<void> {
    await this.redis.setex(
      `heartbeat:${channelId}`,
      this.HEARTBEAT_TTL,
      Date.now().toString(),
    );
    // También actualizar en Channel Registry en memoria
    this.channelRegistry.updateHeartbeat(channelId);
  }

  /**
   * Job periódico que verifica canales sin heartbeat reciente
   */
  @Interval(45_000)
  async checkDeadChannels(): Promise<void> {
    const activeChannels = this.channelRegistry.getByStatus("CONNECTED");
    for (const entry of activeChannels) {
      const alive = await this.redis.exists(`heartbeat:${entry.channelId}`);
      if (!alive) {
        // Canal perdió heartbeat → intentar reconexión
        this.eventEmitter.emit("channel.status", {
          channelId: entry.channelId,
          companyId: entry.companyId,
          status: "DISCONNECTED",
        });
        await this.baileysSessionService.reconnect(entry.channelId);
      }
    }
  }
}
```

### Integrar heartbeat en BaileysSessionService

En el handler de `connection.update` cuando `connection === 'open'`:

- Iniciar un intervalo que llama `heartbeatService.beat(channelId)` cada 30 segundos
- Limpiar el intervalo al desconectar

## Criterios de Aceptación

- [ ] Un destinatario recibe máximo 2 mensajes por día por canal
- [ ] El 3er mensaje al mismo destinatario se rechaza (FAILED con reason `RATE_LIMITED`)
- [ ] El heartbeat se publica en Redis cada 30 segundos por canal activo
- [ ] Si un canal pierde heartbeat (key expira tras 60s), se detecta en ~45s y se intenta reconectar
- [ ] El rate limit se resetea automáticamente después de 24h (TTL de Redis)
