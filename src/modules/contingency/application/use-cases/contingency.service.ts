import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import { Channel } from '../../../channels/domain/entities/channel.entity';
import { NotificationJob } from '../../../notifications/domain/entities/notification-job.entity';

export interface ContingencyLinkItem {
  jobId: string;
  recipient: string;
  message: string;
  wameLink: string;
  expiresAt: Date;
  priority: number;
}

export interface ContingencyLinksResponse {
  channelId: string;
  channelPhone: string | null;
  totalPending: number;
  links: ContingencyLinkItem[];
}

@Injectable()
export class ContingencyService {
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(NotificationJob)
    private readonly jobRepo: Repository<NotificationJob>,
  ) {}

  async generateLinks(channelId: string, companyId: string): Promise<ContingencyLinksResponse> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) {
      throw new NotFoundException('Canal no encontrado');
    }
    if (channel.companyId !== companyId) {
      throw new ForbiddenException('El canal no pertenece al proyecto');
    }

    const jobs = await this.jobRepo.find({
      where: {
        channelId,
        status: 'QUEUED',
        expiresAt: MoreThan(new Date()),
      },
      order: { priority: 'ASC', queuedAt: 'ASC' },
    });

    return {
      channelId,
      channelPhone: channel.phoneNumber,
      totalPending: jobs.length,
      links: jobs.map((job) => ({
        jobId: job.id,
        recipient: job.recipient,
        message: job.message,
        wameLink: `https://wa.me/${job.recipient}?text=${encodeURIComponent(job.message)}`,
        expiresAt: job.expiresAt,
        priority: job.priority,
      })),
    };
  }
}
