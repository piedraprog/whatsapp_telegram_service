import { Injectable, NotImplementedException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Repository } from 'typeorm';
import { Worker, type Job } from 'bullmq';
import { ChannelType } from '../database/enums/channel-type.enum';
import { JobStatus } from '../database/enums/job-status.enum';
import { Channel } from '../database/entities/channel.entity';
import { NotificationJob } from '../database/entities/notification-job.entity';
import { resolveSpintax } from '../common/spintax.util';
import { BaileysSessionService } from '../whatsapp/baileys-session.service';
import { QueueService } from '../queue/queue.service';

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
    private readonly queueService: QueueService,
    private readonly baileysSessionService: BaileysSessionService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async onModuleInit(): Promise<void> {
    const channels = await this.channelRepo.find({ select: ['id'] });
    for (const ch of channels) {
      this.createWorker(ch.id, ChannelType.WHATSAPP);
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
      `notifications:${channelId}`,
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

    if (new Date() > new Date(data.expiresAt)) {
      await this.jobRepo.update({ id: jobId }, { status: JobStatus.EXPIRED });
      this.eventEmitter.emit(NOTIFICATION_FAILED_EVENT, {
        jobId,
        channelId,
        reason: 'EXPIRED',
      });
      return;
    }

    await this.jobRepo.update({ id: jobId }, { status: JobStatus.PROCESSING });

    const message = resolveSpintax(data.message);

    try {
      if (channelType === ChannelType.WHATSAPP) {
        await this.baileysSessionService.sendMessage(channelId, recipient, message);
      } else if (channelType === ChannelType.TELEGRAM) {
        throw new NotImplementedException('Telegram se integrará en la Tarea 23');
      } else {
        throw new Error(`channelType no soportado: ${channelType}`);
      }

      const now = new Date();
      await this.jobRepo.update({ id: jobId }, { status: JobStatus.DELIVERED, deliveredAt: now });
      this.eventEmitter.emit(NOTIFICATION_DELIVERED_EVENT, {
        jobId,
        channelId,
        deliveredAt: now,
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await this.jobRepo.update({ id: jobId }, { status: JobStatus.FAILED, error: errorMessage });
      this.eventEmitter.emit(NOTIFICATION_FAILED_EVENT, {
        jobId,
        channelId,
        reason: errorMessage,
      });
      throw err;
    }
  }
}
