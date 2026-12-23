import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Channel } from '../../domain/entities/channel.entity';
import { WarmupStatus } from '../../../../shared/enums/warmup-status.enum';

const CHANNEL_LIMIT_REACHED_EVENT = 'channel.limit_reached';

const DAILY_LIMIT_INITIAL = 25;
const DAILY_LIMIT_GROWING = 100;
const DAILY_LIMIT_WARMED_UP = 500;

const DAYS_TO_GROWING = 3;
const DAYS_TO_WARMED_UP = 14;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function daysSince(date: Date): number {
  return Math.floor((Date.now() - date.getTime()) / MS_PER_DAY);
}

@Injectable()
export class WarmupService {
  private readonly logger = new Logger(WarmupService.name);
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  getDailyLimit(channel: Channel): number {
    if (channel.warmupStatus === WarmupStatus.WARMUP_INITIAL) return DAILY_LIMIT_INITIAL;
    if (channel.warmupStatus === WarmupStatus.WARMUP_GROWING) return DAILY_LIMIT_GROWING;
    return DAILY_LIMIT_WARMED_UP;
  }

  canSend(channel: Channel): boolean {
    const limit = this.getDailyLimit(channel);
    return channel.dailySentCount < limit;
  }

  /**
   * Incrementa atómicamente dailySentCount en PostgreSQL (evita race conditions read-modify-write).
   * Emite channel.limit_reached si alcanzó el límite diario.
   */
  async incrementAndCheck(channelId: string): Promise<boolean> {
    const channel = await this.channelRepo.findOne({
      where: { id: channelId },
      select: ['id', 'companyId', 'warmupStatus', 'dailySentCount'],
    });
    if (!channel) return false;

    const limit = this.getDailyLimit(channel);
    const updateResult = await this.channelRepo
      .createQueryBuilder()
      .update(Channel)
      .set({ dailySentCount: () => '"dailySentCount" + 1' })
      .where('id = :id', { id: channelId })
      .andWhere('"dailySentCount" < :limit', { limit })
      .returning(['dailySentCount'])
      .execute();

    if (!updateResult.affected) {
      return false;
    }

    const newCount =
      Number((updateResult.raw?.[0] as { dailySentCount?: number } | undefined)?.dailySentCount) ||
      channel.dailySentCount + 1;

    if (newCount >= limit) {
      this.eventEmitter.emit(CHANNEL_LIMIT_REACHED_EVENT, {
        channelId,
        companyId: channel.companyId,
        limitType: 'warmup',
        currentCount: newCount,
        dailyLimit: limit,
        message: `Canal ${channelId} alcanzó el límite de warm-up: ${newCount}/${limit} msgs/día`,
      });
    }
    return true;
  }

  @Cron('0 0 * * *')
  async dailyReset(): Promise<void> {
    try {
      const channels = await this.channelRepo.find({
        select: ['id', 'createdAt', 'warmupStatus'],
      });
      const now = new Date();

      await Promise.all(
        channels.map((channel) => {
          const days = daysSince(channel.createdAt);
          let warmupStatus = channel.warmupStatus;

          if (channel.warmupStatus === WarmupStatus.WARMUP_INITIAL && days >= DAYS_TO_GROWING) {
            warmupStatus = WarmupStatus.WARMUP_GROWING;
          }
          if (channel.warmupStatus === WarmupStatus.WARMUP_GROWING && days >= DAYS_TO_WARMED_UP) {
            warmupStatus = WarmupStatus.WARMED_UP;
          }

          return this.channelRepo.update(
            { id: channel.id },
            {
              dailySentCount: 0,
              dailyResetAt: now,
              warmupStatus,
            },
          );
        }),
      );
    } catch (err) {
      this.logger.error(
        `Warmup dailyReset failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
