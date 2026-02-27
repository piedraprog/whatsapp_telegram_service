import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Repository } from 'typeorm';
import { Worker, type Job } from 'bullmq';
import { ChannelType } from '../../../../shared/enums/channel-type.enum';
import { JobStatus } from '../../../../shared/enums/job-status.enum';
import { Channel } from '../../../channels/domain/entities/channel.entity';
import { NotificationJob } from '../../domain/entities/notification-job.entity';
import { TelegramChannel } from '../../../telegram-recipients/domain/entities/telegram-channel.entity';
import { resolveSpintax } from '../../../../shared/utils/spintax.util';
import { BaileysSessionService } from '../../../channels/infrastructure/whatsapp/baileys-session.service';
import { RateLimiterService } from '../../../channels/infrastructure/whatsapp/rate-limiter.service';
import { WarmupService } from '../../../channels/infrastructure/whatsapp/warmup.service';
import { QueueService } from '../../../../shared/queue/queue.service';
import { RecipientCooldownService } from '../../application/services/recipient-cooldown.service';
import {
  getTelegramRateLimitSeconds,
  isTelegramRateLimitError,
} from '../../../telegram-recipients/application/use-cases/telegram-send.service';
import { TelegramSendService } from '../../../telegram-recipients/application/use-cases/telegram-send.service';
import type { NotificationFailedReason } from '../../../channels/infrastructure/websocket/events/event-payloads';

export const NOTIFICATION_DELIVERED_EVENT = 'notification.delivered';
export const NOTIFICATION_FAILED_EVENT = 'notification.failed';

interface NotificationJobData {
  jobId: string;
  channelId: string;
  channelType: string;
  recipient: string;
  message: string;
  expiresAt: string;
}

const CONCURRENCY_WHATSAPP = 1;
const CONCURRENCY_TELEGRAM = 15;

@Injectable()
export class NotificationsProcessorService implements OnModuleInit, OnModuleDestroy {
  private readonly workers = new Map<string, Worker>();

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(NotificationJob)
    private readonly jobRepo: Repository<NotificationJob>,
    @InjectRepository(TelegramChannel)
    private readonly telegramChannelRepo: Repository<TelegramChannel>,
    private readonly queueService: QueueService,
    private readonly baileysSessionService: BaileysSessionService,
    private readonly warmupService: WarmupService,
    private readonly rateLimiterService: RateLimiterService,
    private readonly recipientCooldownService: RecipientCooldownService,
    private readonly telegramSendService: TelegramSendService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async onModuleInit(): Promise<void> {
    const channels = await this.channelRepo.find({ select: ['id'] });
    const telegramRows = await this.telegramChannelRepo.find({ select: ['id'] });
    const telegramChannelIds = new Set(telegramRows.map((r) => r.id));
    for (const ch of channels) {
      const channelType = telegramChannelIds.has(ch.id)
        ? ChannelType.TELEGRAM
        : ChannelType.WHATSAPP;
      this.createWorker(ch.id, channelType);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(Array.from(this.workers.values()).map((w) => w.close()));
    this.workers.clear();
  }

  createWorker(channelId: string, channelType: string): void {
    if (this.workers.has(channelId)) return;

    const concurrency =
      channelType === ChannelType.TELEGRAM ? CONCURRENCY_TELEGRAM : CONCURRENCY_WHATSAPP;

    const worker = new Worker<NotificationJobData>(
      `notifications-${channelId}`,
      (job) => this.processJob(job),
      {
        connection: this.queueService.getConnection(),
        concurrency,
      },
    );

    this.workers.set(channelId, worker);
  }

  async removeWorker(channelId: string): Promise<void> {
    const worker = this.workers.get(channelId);
    if (worker) {
      await worker.close();
      this.workers.delete(channelId);
    }
  }

  async processJob(job: Job<NotificationJobData, void, string>): Promise<void> {
    const data = job.data;
    const { jobId, channelId, channelType, recipient } = data;

    const jobEntity = await this.jobRepo.findOne({
      where: { id: jobId },
      select: ['companyId'],
    });
    const companyId = jobEntity?.companyId ?? '';

    if (new Date() > new Date(data.expiresAt)) {
      await this.jobRepo.update({ id: jobId }, { status: JobStatus.EXPIRED });
      this.eventEmitter.emit(NOTIFICATION_FAILED_EVENT, {
        channelId,
        companyId,
        jobId,
        recipient,
        error: 'Job expired',
        reason: 'EXPIRED' as NotificationFailedReason,
      });
      return;
    }

    await this.jobRepo.update({ id: jobId }, { status: JobStatus.PROCESSING });

    const message = resolveSpintax(data.message);

    try {
      if (channelType === ChannelType.WHATSAPP) {
        const channel = await this.channelRepo.findOne({ where: { id: channelId } });
        if (!channel || !this.warmupService.canSend(channel)) {
          if (channel) {
            const dailyLimit = this.warmupService.getDailyLimit(channel);
            this.eventEmitter.emit('channel.limit_reached', {
              channelId,
              companyId,
              limitType: 'warmup',
              currentCount: channel.dailySentCount,
              dailyLimit,
              message: `Canal ${channelId} alcanzó el límite de warm-up: ${channel.dailySentCount}/${dailyLimit} msgs/día`,
            });
          } else {
            this.eventEmitter.emit('channel.limit_reached', {
              channelId,
              companyId,
              limitType: 'warmup',
              currentCount: 0,
              dailyLimit: 0,
              message: `Canal ${channelId} no encontrado o sin capacidad`,
            });
          }
          await this.jobRepo.update({ id: jobId }, { status: JobStatus.QUEUED });
          await this.queueService.addJob(channelId, { ...data }, { delay: 60 * 60 * 1000 });
          return;
        }
        const canSendRate = await this.rateLimiterService.canSendTo(
          channelId,
          recipient,
          companyId,
        );
        if (!canSendRate) {
          const errorMsg = 'Rate limit: máximo 2 mensajes por destinatario por día';
          await this.jobRepo.update({ id: jobId }, { status: JobStatus.FAILED, error: errorMsg });
          this.eventEmitter.emit(NOTIFICATION_FAILED_EVENT, {
            channelId,
            companyId,
            jobId,
            recipient,
            error: errorMsg,
            reason: 'RATE_LIMITED' as NotificationFailedReason,
          });
          return;
        }
        const requiredWaitMs = await this.recipientCooldownService.getRequiredWaitMs(
          channelId,
          recipient,
        );
        if (requiredWaitMs > 0) {
          await this.jobRepo.update({ id: jobId }, { status: JobStatus.QUEUED });
          await this.queueService.addJob(channelId, { ...data }, { delay: requiredWaitMs });
          return;
        }
        await this.baileysSessionService.sendMessage(channelId, recipient, message);
        await this.recipientCooldownService.recordSend(channelId, recipient);
        await this.warmupService.incrementAndCheck(channelId);
      } else if (channelType === ChannelType.TELEGRAM) {
        await this.telegramSendService.sendMessage(channelId, recipient, message);
      } else {
        throw new Error(`channelType no soportado: ${channelType}`);
      }

      const now = new Date();
      await this.jobRepo.update({ id: jobId }, { status: JobStatus.DELIVERED, deliveredAt: now });
      this.eventEmitter.emit(NOTIFICATION_DELIVERED_EVENT, {
        channelId,
        companyId,
        jobId,
        recipient,
        deliveredAt: now,
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);

      if (channelType === ChannelType.TELEGRAM && isTelegramRateLimitError(errorMessage)) {
        const seconds = getTelegramRateLimitSeconds(errorMessage);
        await this.queueService.addJob(channelId, { ...data }, { delay: seconds * 1000 });
        return;
      }

      await this.jobRepo.update({ id: jobId }, { status: JobStatus.FAILED, error: errorMessage });
      const reason: NotificationFailedReason =
        errorMessage.toLowerCase().includes('disconnect') ||
        errorMessage.toLowerCase().includes('no disponible')
          ? 'CHANNEL_DISCONNECTED'
          : 'SEND_ERROR';
      this.eventEmitter.emit(NOTIFICATION_FAILED_EVENT, {
        channelId,
        companyId,
        jobId,
        recipient,
        error: errorMessage,
        reason,
      });
      throw err;
    }
  }
}
