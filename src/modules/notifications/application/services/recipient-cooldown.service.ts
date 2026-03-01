import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { QueueService } from '../../../../shared/queue/queue.service';

/** Ventana en la que se cuentan envíos al mismo destinatario (4 horas). */
const WINDOW_MS = 4 * 60 * 60 * 1000;

/** Tiempo mínimo entre 1º y 2º mensaje: 10 min. */
const COOLDOWN_BASE_MS_MIN = 10 * 60 * 1000;

/** Tiempo máximo entre 1º y 2º mensaje: 30 min. */
const COOLDOWN_BASE_MS_MAX = 30 * 60 * 1000;

/** Límite máximo de espera: 2 horas (evitar detección como bot). */
const COOLDOWN_CAP_MS = 2 * 60 * 60 * 1000;

/** TTL de la key en Redis (ventana + margen). */
const KEY_TTL_SEC = 14500;

@Injectable()
export class RecipientCooldownService {
  constructor(private readonly queueService: QueueService) {}

  private key(channelId: string, recipient: string): string {
    return `cooldown:sends:${channelId}:${recipient}`;
  }

  /**
   * Devuelve cuántos ms hay que esperar antes de enviar al destinatario.
   * - 0 envíos en la ventana → 0 ms.
   * - 1 envío → entre 3 y 5 min desde ese envío.
   * - 2 envíos → el doble (entre 6 y 10 min desde el último), cap 30 min.
   * - 3+ → se duplica cada vez, cap 30 min.
   */
  async getRequiredWaitMs(channelId: string, recipient: string): Promise<number> {
    const redis = this.queueService.getConnection();
    const key = this.key(channelId, recipient);
    const now = Date.now();
    const windowStart = now - WINDOW_MS;

    await redis.zremrangebyscore(key, 0, windowStart);
    const count = await redis.zcard(key);
    if (count === 0) return 0;

    const lastScores = await redis.zrange(key, -1, -1, 'WITHSCORES');
    const lastSendTime = lastScores.length >= 2 ? parseFloat(lastScores[1] as string) : 0;
    const baseDelayMs =
      COOLDOWN_BASE_MS_MIN + Math.random() * (COOLDOWN_BASE_MS_MAX - COOLDOWN_BASE_MS_MIN);
    const requiredGapMs = Math.min(baseDelayMs * Math.pow(2, count - 1), COOLDOWN_CAP_MS);
    const sendAllowedAt = lastSendTime + requiredGapMs;
    return Math.max(0, Math.ceil(sendAllowedAt - now));
  }

  /**
   * Registra un envío exitoso al destinatario (llamar después de enviar por WhatsApp).
   */
  async recordSend(channelId: string, recipient: string): Promise<void> {
    const redis = this.queueService.getConnection();
    const key = this.key(channelId, recipient);
    const now = Date.now();
    await redis.zadd(key, now, `${now}-${randomUUID()}`);
    await redis.expire(key, KEY_TTL_SEC);
  }
}
