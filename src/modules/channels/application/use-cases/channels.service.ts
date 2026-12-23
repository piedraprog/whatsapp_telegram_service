import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from '../../domain/entities/channel.entity';
import { ChannelStatus } from '../../../../shared/enums/channel-status.enum';
import { NotificationsProcessorService } from '../../../notifications/infrastructure/queue/notifications.processor';
import { QueueService } from '../../../../shared/queue/queue.service';
import { BaileysSessionService } from '../../infrastructure/whatsapp/baileys-session.service';
import { ChannelRegistry } from '../../infrastructure/whatsapp/channel-registry.service';
import type { CreateChannelDto } from '../../infrastructure/http/dto/create-channel.dto';
import type { ChannelStatusDto } from '../../infrastructure/http/dto/channel-status.dto';
import type { RequestPairingCodeDto } from '../../infrastructure/http/dto/request-pairing-code.dto';

@Injectable()
export class ChannelsService {
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    private readonly registry: ChannelRegistry,
    private readonly baileysSessionService: BaileysSessionService,
    private readonly notificationsProcessor: NotificationsProcessorService,
    private readonly queueService: QueueService,
  ) {}

  async create(
    dto: CreateChannelDto,
  ): Promise<{ channelId: string; status: string; message: string }> {
    const channel = this.channelRepo.create({
      companyId: dto.companyId,
      displayName: dto.displayName,
      status: ChannelStatus.CONNECTING,
    });
    const saved = await this.channelRepo.save(channel);

    await this.baileysSessionService.initSession(saved.id, dto.companyId);
    this.notificationsProcessor.createWorker(saved.id);

    return {
      channelId: saved.id,
      status: ChannelStatus.CONNECTING,
      message:
        'Obtén el QR por GET /channels/' +
        saved.id +
        '/qr o cuando el WebSocket avise con channel.qr_available',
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
      where: companyId ? { companyId } : {},
      select: ['id', 'displayName', 'status', 'phoneNumber', 'createdAt'],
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

  async getQr(channelId: string): Promise<{ qr: string; expiresAt: Date } | null> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) return null;
    return this.registry.getQr(channelId);
  }

  async requestPairingCode(
    channelId: string,
    dto: RequestPairingCodeDto,
  ): Promise<{ pairingCode: string }> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Canal no encontrado');
    const pairingCode = await this.baileysSessionService.requestPairingCode(
      channelId,
      dto.phoneNumber,
    );
    return { pairingCode };
  }

  async getStatus(channelId: string): Promise<ChannelStatusDto> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Canal no encontrado');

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

  async delete(channelId: string): Promise<void> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Canal no encontrado');

    await this.notificationsProcessor.removeWorker(channelId);
    await this.queueService.removeQueue(channelId);
    await this.baileysSessionService.destroySession(channelId);
    await this.channelRepo.softRemove(channel);
  }

  async unpair(channelId: string): Promise<{ channelId: string; status: string }> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Canal no encontrado');

    await this.baileysSessionService.destroySession(channelId);
    await this.baileysSessionService.initSession(channelId, channel.companyId);

    return { channelId, status: ChannelStatus.CONNECTING };
  }

  async reconnect(channelId: string): Promise<{ channelId: string; status: string }> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Canal no encontrado');

    await this.baileysSessionService.reconnect(channelId);

    return { channelId, status: ChannelStatus.CONNECTING };
  }
}
