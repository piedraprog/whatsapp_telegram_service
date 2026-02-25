import { Injectable } from '@nestjs/common';
import { QueueService } from '../queue/queue.service';

const RATELIMIT_TTL_SEC = 86400; // 24h
const MAX_MESSAGES_PER_RECIPIENT_PER_DAY = 2;

@Injectable()
export class RateLimiterService {
  constructor(private readonly queueService: QueueService) {}

  private key(channelId: string, recipient: string): string {
    return `ratelimit:${channelId}:${recipient}`;
  }

  /**
   * Verifica y registra un envío. Retorna true si se puede enviar.
   */
  async canSendTo(channelId: string, recipient: string): Promise<boolean> {
    const redis = this.queueService.getConnection();
    const key = this.key(channelId, recipient);
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, RATELIMIT_TTL_SEC);
    }
    return count <= MAX_MESSAGES_PER_RECIPIENT_PER_DAY;
  }

  async getRemainingQuota(channelId: string, recipient: string): Promise<number> {
    const redis = this.queueService.getConnection();
    const key = this.key(channelId, recipient);
    const countStr = await redis.get(key);
    const count = parseInt(countStr ?? '0', 10);
    return Math.max(0, MAX_MESSAGES_PER_RECIPIENT_PER_DAY - count);
  }
}
