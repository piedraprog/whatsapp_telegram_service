import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { QueueService } from '../../../../shared/queue/queue.service';
import { ChannelStatus } from '../../../../shared/enums/channel-status.enum';
import { ChannelRegistry } from './channel-registry.service';
import { BaileysSessionService, CHANNEL_STATUS_EVENT } from './baileys-session.service';

const HEARTBEAT_TTL_SEC = 60;
const CHECK_INTERVAL_MS = 45_000;

@Injectable()
export class HeartbeatService {
  private readonly logger = new Logger(HeartbeatService.name);

  constructor(
    private readonly queueService: QueueService,
    private readonly channelRegistry: ChannelRegistry,
    @Inject(forwardRef(() => BaileysSessionService))
    private readonly baileysSessionService: { reconnect: (channelId: string) => Promise<void> },
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async beat(channelId: string): Promise<void> {
    const redis = this.queueService.getConnection();
    await redis.setex(`heartbeat:${channelId}`, HEARTBEAT_TTL_SEC, Date.now().toString());
    this.channelRegistry.updateHeartbeat(channelId);
  }

  @Interval(CHECK_INTERVAL_MS)
  async checkDeadChannels(): Promise<void> {
    try {
      const activeChannels = this.channelRegistry.getByStatus(ChannelStatus.CONNECTED);
      if (activeChannels.length === 0) {
        return;
      }

      const redis = this.queueService.getConnection();
      const keys = activeChannels.map((entry) => `heartbeat:${entry.channelId}`);
      const values = await redis.mget(...keys);

      const deadEntries = activeChannels.filter((_, idx) => values[idx] === null);
      await Promise.all(
        deadEntries.map(async (entry) => {
          this.eventEmitter.emit(CHANNEL_STATUS_EVENT, {
            channelId: entry.channelId,
            companyId: entry.companyId,
            status: 'DISCONNECTED',
          });
          try {
            await this.baileysSessionService.reconnect(entry.channelId);
          } catch (err) {
            this.logger.warn(
              `Heartbeat reconnect failed for channel ${entry.channelId}: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }),
      );
    } catch (err) {
      this.logger.error(
        `Heartbeat checkDeadChannels failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
