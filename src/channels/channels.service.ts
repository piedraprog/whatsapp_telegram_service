import {
  ForbiddenException,
  Injectable,
  NotImplementedException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from '../database/entities/channel.entity';
import { ChannelStatus } from '../database/enums/channel-status.enum';
import { NotificationsProcessorService } from '../notifications/notifications.processor';
import { BaileysSessionService } from '../whatsapp/baileys-session.service';
import { ChannelRegistry } from '../whatsapp/channel-registry.service';
import type { CreateChannelDto } from './dto/create-channel.dto';
import type { ChannelStatusDto } from './dto/channel-status.dto';

@Injectable()
export class ChannelsService {
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly registry: ChannelRegistry,
    private readonly baileysSessionService: BaileysSessionService,
    private readonly notificationsProcessor: NotificationsProcessorService,
  ) {}

  private ensureOwnership(channel: Channel, companyId: string): void {
    if (channel.companyId !== companyId) {
      throw new ForbiddenException('El canal no pertenece al proyecto');
    }
  }

  async create(
    dto: CreateChannelDto,
    companyId: string,
  ): Promise<{
    channelId: string;
    status: string;
    message: string;
  }> {
    if (dto.type === 'telegram') {
      throw new NotImplementedException('Telegram se implementará en una tarea posterior');
    }

    const channel = this.channelRepo.create({
      companyId,
      displayName: dto.displayName ?? null,
      status: ChannelStatus.CONNECTING,
    });
    const saved = await this.channelRepo.save(channel);

    await this.baileysSessionService.initSession(saved.id, companyId);

    return {
      channelId: saved.id,
      status: ChannelStatus.CONNECTING,
      message: 'Escanea el QR enviado por WebSocket',
    };
  }

  async list(companyId: string): Promise<
    Array<{
      id: string;
      displayName: string | null;
      status: string;
      phoneNumber: string | null;
      createdAt: Date;
    }>
  > {
    const channels = await this.channelRepo.find({
      where: { companyId },
      order: { createdAt: 'DESC' },
    });
    return channels.map((ch) => ({
      id: ch.id,
      displayName: ch.displayName,
      status: ch.status,
      phoneNumber: ch.phoneNumber,
      createdAt: ch.createdAt,
    }));
  }

  async getStatus(channelId: string, companyId: string): Promise<ChannelStatusDto> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) {
      throw new NotFoundException('Canal no encontrado');
    }
    this.ensureOwnership(channel, companyId);

    const entry = this.registry.get(channelId);
    if (entry) {
      return {
        channelId,
        status: entry.status,
        phoneNumber: channel.phoneNumber,
        warmupStatus: channel.warmupStatus,
        dailySentCount: channel.dailySentCount,
        lastHeartbeatAt: entry.heartbeatAt,
      };
    }

    return {
      channelId: channel.id,
      status: channel.status,
      phoneNumber: channel.phoneNumber,
      warmupStatus: channel.warmupStatus,
      dailySentCount: channel.dailySentCount,
      lastHeartbeatAt: channel.lastHeartbeatAt,
    };
  }

  async delete(channelId: string, companyId: string): Promise<void> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) {
      throw new NotFoundException('Canal no encontrado');
    }
    this.ensureOwnership(channel, companyId);

    await this.notificationsProcessor.removeWorker(channelId);
    await this.baileysSessionService.destroySession(channelId);
    await this.channelRepo.remove(channel);
  }

  async reconnect(
    channelId: string,
    companyId: string,
  ): Promise<{ channelId: string; status: string }> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) {
      throw new NotFoundException('Canal no encontrado');
    }
    this.ensureOwnership(channel, companyId);

    await this.baileysSessionService.reconnect(channelId);

    return {
      channelId,
      status: ChannelStatus.CONNECTING,
    };
  }
}
