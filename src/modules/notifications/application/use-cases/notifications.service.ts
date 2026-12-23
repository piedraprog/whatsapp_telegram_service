import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { Channel } from '../../../channels/domain/entities/channel.entity';
import { NotificationJob } from '../../domain/entities/notification-job.entity';
import { JobStatus } from '../../../../shared/enums/job-status.enum';
import { normalizePhone } from '../../../../shared/utils/phone.util';
import { QueueService } from '../../../../shared/queue/queue.service';
import type { SendNotificationDto } from '../../infrastructure/http/dto/send-notification.dto';
import type { NotificationResponseDto } from '../../infrastructure/http/dto/notification-response.dto';

const TTL_CONNECTED_MS = 24 * 60 * 60 * 1000;
const TTL_DISCONNECTED_MS = 4 * 60 * 60 * 1000;

function calculateTtl(dto: SendNotificationDto, channelStatus: string): number {
  if (dto.customTtlMs !== undefined) return dto.customTtlMs;
  if (channelStatus === 'CONNECTED') return TTL_CONNECTED_MS;
  if (channelStatus === 'DISCONNECTED') return TTL_DISCONNECTED_MS;
  return TTL_CONNECTED_MS;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(NotificationJob)
    private readonly jobRepo: Repository<NotificationJob>,
    private readonly queueService: QueueService,
  ) {}

  async enqueue(dto: SendNotificationDto, companyId: string): Promise<NotificationResponseDto> {
    const channel = await this.channelRepo.findOne({
      where: { id: dto.channelId },
    });
    if (!channel) {
      throw new NotFoundException('Canal no encontrado');
    }
    if (channel.companyId !== companyId) {
      throw new ForbiddenException('El canal no pertenece al proyecto');
    }

    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = await this.jobRepo.findOne({
        where: { idempotencyKey, companyId },
      });
      if (existing) {
        return {
          jobId: existing.id,
          status: existing.status,
          channelStatus: channel.status,
          ttlMs: existing.ttlMs,
          expiresAt: existing.expiresAt.toISOString(),
        };
      }
    }

    const recipient = normalizePhone(dto.recipient);

    const ttlMs = calculateTtl(dto, channel.status);
    const expiresAt = new Date(Date.now() + ttlMs);
    const jobId = randomUUID();

    const jobEntity = this.jobRepo.create({
      id: jobId,
      companyId,
      channelId: dto.channelId,
      channelType: 'whatsapp',
      recipient,
      message: dto.message,
      type: 'notification',
      priority: dto.priority ?? 5,
      status: JobStatus.QUEUED,
      ttlMs,
      expiresAt,
      idempotencyKey,
    });
    try {
      await this.jobRepo.save(jobEntity);
    } catch (err) {
      const code =
        (err as { code?: string; driverError?: { code?: string } })?.code ??
        (err as { driverError?: { code?: string } })?.driverError?.code;
      if (code === '23505' && idempotencyKey) {
        const winner = await this.jobRepo.findOne({ where: { idempotencyKey, companyId } });
        if (winner) {
          return {
            jobId: winner.id,
            status: winner.status,
            channelStatus: channel.status,
            ttlMs: winner.ttlMs,
            expiresAt: winner.expiresAt.toISOString(),
          };
        }
      }
      throw err;
    }

    const priority = dto.priority ?? 5;
    const bullJob = await this.queueService.addJob(
      dto.channelId,
      {
        jobId,
        channelId: dto.channelId,
        channelType: 'whatsapp',
        recipient,
        message: dto.message,
        expiresAt: expiresAt.toISOString(),
      },
      { priority },
    );

    await this.jobRepo.update({ id: jobId }, { bullJobId: bullJob.id ?? null });

    return {
      jobId,
      status: JobStatus.QUEUED,
      channelStatus: channel.status,
      ttlMs,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async getJobStatus(jobId: string): Promise<NotificationJob | null> {
    return this.jobRepo.findOne({ where: { id: jobId } });
  }
}
