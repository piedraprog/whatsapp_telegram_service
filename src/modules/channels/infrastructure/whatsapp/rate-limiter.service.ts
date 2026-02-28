import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { QueueService } from '../../../../shared/queue/queue.service';

const RATELIMIT_TTL_SEC = 86400; // 24h
const MAX_MESSAGES_PER_RECIPIENT_PER_DAY = 50;
const CHANNEL_LIMIT_REACHED_EVENT = 'channel.limit_reached';

@Injectable()
export class RateLimiterService {
  constructor(
    private readonly queueService: QueueService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private key(channelId: string, recipient: string): string {
    return `ratelimit:${channelId}:${recipient}`;
  }

  /**
   * Verifica y registra un envío. Retorna true si se puede enviar.
   * Si companyId se proporciona y se alcanza el límite, emite channel.limit_reached con limitType meta_policy.
   */
  async canSendTo(channelId: string, recipient: string, companyId?: string): Promise<boolean> {
    const redis = this.queueService.getConnection();
    const key = this.key(channelId, recipient);
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, RATELIMIT_TTL_SEC);
    }
    const canSend = count <= MAX_MESSAGES_PER_RECIPIENT_PER_DAY;
    if (!canSend && companyId != null) {
      this.eventEmitter.emit(CHANNEL_LIMIT_REACHED_EVENT, {
        channelId,
        companyId,
        limitType: 'meta_policy',
        currentCount: MAX_MESSAGES_PER_RECIPIENT_PER_DAY,
        dailyLimit: MAX_MESSAGES_PER_RECIPIENT_PER_DAY,
        message: `Destinatario ${recipient} ya recibió ${MAX_MESSAGES_PER_RECIPIENT_PER_DAY} mensajes hoy (política Meta)`,
      });
    }
    return canSend;
  }

  async getRemainingQuota(channelId: string, recipient: string): Promise<number> {
    const redis = this.queueService.getConnection();
    const key = this.key(channelId, recipient);
    const countStr = await redis.get(key);
    const count = parseInt(countStr ?? '0', 10);
    return Math.max(0, MAX_MESSAGES_PER_RECIPIENT_PER_DAY - count);
  }
}
