import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Channel } from '../database/entities/channel.entity';
import { WarmupStatus } from '../database/enums/warmup-status.enum';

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
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  getDailyLimit(channel: Channel): number {
    const days = daysSince(channel.createdAt);
    if (channel.warmupStatus === WarmupStatus.WARMUP_INITIAL) return DAILY_LIMIT_INITIAL;
    if (channel.warmupStatus === WarmupStatus.WARMUP_GROWING) return DAILY_LIMIT_GROWING;
    return DAILY_LIMIT_WARMED_UP;
  }

  canSend(channel: Channel): boolean {
    const limit = this.getDailyLimit(channel);
    return channel.dailySentCount < limit;
  }

  /**
   * Incrementa el contador diario y verifica si alcanzó el límite.
   * Si alcanzó el límite, emite evento channel.limit_reached.
   * @returns true si se pudo incrementar, false si ya estaba en el límite
   */
  async incrementAndCheck(channelId: string): Promise<boolean> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) return false;

    const limit = this.getDailyLimit(channel);
    if (channel.dailySentCount >= limit) return false;

    const newCount = channel.dailySentCount + 1;
    await this.channelRepo.update({ id: channelId }, { dailySentCount: newCount });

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
    const channels = await this.channelRepo.find();
    const now = new Date();

    for (const channel of channels) {
      const days = daysSince(channel.createdAt);
      let warmupStatus = channel.warmupStatus;

      if (channel.warmupStatus === WarmupStatus.WARMUP_INITIAL && days >= DAYS_TO_GROWING) {
        warmupStatus = WarmupStatus.WARMUP_GROWING;
      }
      if (channel.warmupStatus === WarmupStatus.WARMUP_GROWING && days >= DAYS_TO_WARMED_UP) {
        warmupStatus = WarmupStatus.WARMED_UP;
      }

      await this.channelRepo.update(
        { id: channel.id },
        {
          dailySentCount: 0,
          dailyResetAt: now,
          warmupStatus,
        },
      );
    }
  }
}
