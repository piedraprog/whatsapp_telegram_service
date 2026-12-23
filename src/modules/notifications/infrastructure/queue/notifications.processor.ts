import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Repository } from 'typeorm';
import { Worker, type Job } from 'bullmq';
import { JobStatus } from '../../../../shared/enums/job-status.enum';
import { Channel } from '../../../channels/domain/entities/channel.entity';
import { NotificationJob } from '../../domain/entities/notification-job.entity';
import { resolveSpintax } from '../../../../shared/utils/spintax.util';
import { BaileysSessionService } from '../../../channels/infrastructure/whatsapp/baileys-session.service';
import { RateLimiterService } from '../../../channels/infrastructure/whatsapp/rate-limiter.service';
import { WarmupService } from '../../../channels/infrastructure/whatsapp/warmup.service';
import { QueueService } from '../../../../shared/queue/queue.service';
import { RecipientCooldownService } from '../../application/services/recipient-cooldown.service';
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

@Injectable()
export class NotificationsProcessorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsProcessorService.name);
  private readonly workers = new Map<string, Worker>();

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(NotificationJob)
    private readonly jobRepo: Repository<NotificationJob>,
    private readonly queueService: QueueService,
    private readonly baileysSessionService: BaileysSessionService,
    private readonly warmupService: WarmupService,
    private readonly rateLimiterService: RateLimiterService,
    private readonly recipientCooldownService: RecipientCooldownService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async onModuleInit(): Promise<void> {
    const channels = await this.channelRepo.find({ select: ['id'] });
    for (const ch of channels) {
      this.createWorker(ch.id);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(Array.from(this.workers.values()).map((w) => w.close()));
    this.workers.clear();
  }

  createWorker(channelId: string): void {
    if (this.workers.has(channelId)) return;

    // Conexión Redis dedicada por Worker (evita contención de comandos bloqueantes de BullMQ)
    const worker = new Worker<NotificationJobData>(
      `notifications-${channelId}`,
      (job) => this.processJob(job),
      {
        connection: this.queueService.getConnectionOptions(),
        concurrency: CONCURRENCY_WHATSAPP,
      },
    );
    worker.on('error', (err) => {
      this.logger.error(`BullMQ worker error (channel ${channelId}): ${err.message}`);
    });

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
    const { jobId, channelId, recipient } = data;

    const jobEntity = await this.jobRepo.findOne({
      where: { id: jobId },
      select: ['companyId', 'status'],
    });
    const companyId = jobEntity?.companyId ?? '';

    // Idempotencia: nunca reenviar si ya fue entregado, marcado manual o expirado
    if (
      jobEntity?.status === JobStatus.DELIVERED ||
      jobEntity?.status === JobStatus.MANUALLY_SENT ||
      jobEntity?.status === JobStatus.EXPIRED
    ) {
      return;
    }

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
      const channel = await this.channelRepo.findOne({ where: { id: channelId } });
      if (!channel) {
        const errorMsg = `Canal ${channelId} eliminado o no encontrado`;
        await this.jobRepo.update({ id: jobId }, { status: JobStatus.FAILED, error: errorMsg });
        this.eventEmitter.emit(NOTIFICATION_FAILED_EVENT, {
          channelId,
          companyId,
          jobId,
          recipient,
          error: errorMsg,
          reason: 'CHANNEL_DISCONNECTED' as NotificationFailedReason,
        });
        return;
      }

      if (!this.warmupService.canSend(channel)) {
        const dailyLimit = this.warmupService.getDailyLimit(channel);
        this.eventEmitter.emit('channel.limit_reached', {
          channelId,
          companyId,
          limitType: 'warmup',
          currentCount: channel.dailySentCount,
          dailyLimit,
          message: `Canal ${channelId} alcanzó el límite de warm-up: ${channel.dailySentCount}/${dailyLimit} msgs/día`,
        });
        await this.jobRepo.update({ id: jobId }, { status: JobStatus.QUEUED });
        await this.queueService.addJob(channelId, { ...data }, { delay: 60 * 60 * 1000 });
        return;
      }

      // Verificar cooldown ANTES de consumir cuota diaria del rate limiter
      const requiredWaitMs = await this.recipientCooldownService.getRequiredWaitMs(
        channelId,
        recipient,
      );
      if (requiredWaitMs > 0) {
        await this.jobRepo.update({ id: jobId }, { status: JobStatus.QUEUED });
        await this.queueService.addJob(channelId, { ...data }, { delay: requiredWaitMs });
        return;
      }

      const canSendRate = await this.rateLimiterService.canSendTo(channelId, recipient, companyId);
      if (!canSendRate) {
        const errorMsg = 'Rate limit diario por destinatario excedido';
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

      await this.baileysSessionService.sendMessage(channelId, recipient, message);

      // El mensaje ya salió por WhatsApp: fallos de bookkeeping nunca deben disparar reenvío duplicado
      const now = new Date();
      await Promise.allSettled([
        this.recipientCooldownService.recordSend(channelId, recipient),
        this.warmupService.incrementAndCheck(channelId),
        this.jobRepo.update({ id: jobId }, { status: JobStatus.DELIVERED, deliveredAt: now }),
      ]).then((results) => {
        for (const r of results) {
          if (r.status === 'rejected') {
            this.logger.warn(
              `Post-send bookkeeping failed for job ${jobId}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`,
            );
          }
        }
      });

      this.eventEmitter.emit(NOTIFICATION_DELIVERED_EVENT, {
        channelId,
        companyId,
        jobId,
        recipient,
        deliveredAt: now,
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const maxAttempts = job.opts?.attempts ?? 1;
      const isFinalAttempt = (job.attemptsMade ?? 0) + 1 >= maxAttempts;

      if (isFinalAttempt) {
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
      } else {
        await this.jobRepo.update({ id: jobId }, { status: JobStatus.QUEUED, error: errorMessage });
      }
      throw err;
    }
  }
}
