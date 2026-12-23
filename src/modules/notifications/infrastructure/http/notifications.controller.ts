import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotificationJob } from '../../domain/entities/notification-job.entity';
import { NotificationsService } from '../../application/use-cases/notifications.service';
import type { NotificationResponseDto } from './dto/notification-response.dto';
import { SendNotificationDto } from './dto/send-notification.dto';
import { UpdateJobStatusDto } from './dto/update-job-status.dto';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    @InjectRepository(NotificationJob)
    private readonly jobRepo: Repository<NotificationJob>,
  ) {}

  @Post()
  async enqueue(@Body() dto: SendNotificationDto): Promise<NotificationResponseDto> {
    return this.notificationsService.enqueue(dto, dto.companyId);
  }

  @Get(':jobId/status')
  async getJobStatus(@Param('jobId', ParseUUIDPipe) jobId: string): Promise<{
    jobId: string;
    status: string;
    channelType: string;
    recipient: string;
    queuedAt: Date;
    deliveredAt: Date | null;
    expiresAt: Date;
    error: string | null;
  }> {
    const job = await this.notificationsService.getJobStatus(jobId);
    if (!job) {
      throw new NotFoundException(`Job ${jobId} not found`);
    }
    return {
      jobId: job.id,
      status: job.status,
      channelType: job.channelType,
      recipient: job.recipient,
      queuedAt: job.queuedAt,
      deliveredAt: job.deliveredAt,
      expiresAt: job.expiresAt,
      error: job.error,
    };
  }

  @Patch(':jobId/status')
  async markManuallySent(
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @Body() body: UpdateJobStatusDto,
  ): Promise<{ jobId: string; status: string }> {
    if (body.status !== 'MANUALLY_SENT') {
      throw new BadRequestException('Solo se puede marcar como MANUALLY_SENT');
    }

    const job = await this.notificationsService.getJobStatus(jobId);
    if (!job) throw new NotFoundException();
    if (job.status !== 'QUEUED') {
      throw new BadRequestException(`No se puede marcar un job con status ${job.status}`);
    }

    await this.jobRepo.update(jobId, {
      status: 'MANUALLY_SENT',
      deliveredAt: new Date(),
    });

    return { jobId, status: 'MANUALLY_SENT' };
  }
}
