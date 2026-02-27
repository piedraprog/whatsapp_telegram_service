import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel } from '../../domain/entities/channel.entity';
import { ChannelStatus } from '../../../../shared/enums/channel-status.enum';
import { NotificationsProcessorService } from '../../../notifications/infrastructure/queue/notifications.processor';
import { TelegramChannelService } from '../../../telegram-recipients/application/use-cases/telegram-channel.service';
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
    private readonly telegramChannelService: TelegramChannelService,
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
    botUsername?: string;
  }> {
    if (dto.type === 'telegram') {
      if (!dto.botToken?.trim() || !dto.botUsername?.trim()) {
        throw new BadRequestException('botToken y botUsername son requeridos para canal Telegram');
      }
      const result = await this.telegramChannelService.createTelegramChannel(
        companyId,
        dto.botToken.trim(),
        dto.botUsername.trim(),
        dto.displayName ?? null,
      );
      this.notificationsProcessor.createWorker(result.channelId, 'telegram');
      return {
        channelId: result.channelId,
        status: result.status,
        message: `Canal Telegram conectado como @${result.botUsername}`,
        botUsername: result.botUsername,
      };
    }

    const channel = this.channelRepo.create({
      companyId,
      displayName: dto.displayName ?? null,
      status: ChannelStatus.CONNECTING,
    });
    const saved = await this.channelRepo.save(channel);

    await this.baileysSessionService.initSession(saved.id, companyId);
    this.notificationsProcessor.createWorker(saved.id, 'whatsapp');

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

  async getQr(
    channelId: string,
    companyId: string,
  ): Promise<{ qr: string; expiresAt: Date } | null> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) return null;
    this.ensureOwnership(channel, companyId);
    return this.registry.getQr(channelId);
  }

  async requestPairingCode(
    channelId: string,
    companyId: string,
    dto: RequestPairingCodeDto,
  ): Promise<{ pairingCode: string }> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) {
      throw new NotFoundException('Canal no encontrado');
    }
    this.ensureOwnership(channel, companyId);
    const pairingCode = await this.baileysSessionService.requestPairingCode(
      channelId,
      dto.phoneNumber,
    );
    return { pairingCode };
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
    const isTelegram = await this.telegramChannelService.isTelegramChannel(channelId);
    if (isTelegram) {
      await this.telegramChannelService.deleteTelegramChannel(channelId);
    } else {
      await this.baileysSessionService.destroySession(channelId);
      await this.channelRepo.remove(channel);
    }
  }

  /**
   * Desvincula el canal WhatsApp (cierra sesión y borra credenciales) y vuelve a
   * pedir QR/código de vinculación en el mismo canal. Solo aplica a canales WhatsApp.
   */
  async unpair(
    channelId: string,
    companyId: string,
  ): Promise<{ channelId: string; status: string }> {
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (!channel) {
      throw new NotFoundException('Canal no encontrado');
    }
    this.ensureOwnership(channel, companyId);

    const isTelegram = await this.telegramChannelService.isTelegramChannel(channelId);
    if (isTelegram) {
      throw new BadRequestException('Unpair solo aplica a canales WhatsApp');
    }

    await this.baileysSessionService.destroySession(channelId);
    await this.baileysSessionService.initSession(channelId, companyId);

    return {
      channelId,
      status: ChannelStatus.CONNECTING,
    };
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

    const isTelegram = await this.telegramChannelService.isTelegramChannel(channelId);
    if (isTelegram) {
      return { channelId, status: ChannelStatus.CONNECTED };
    }

    await this.baileysSessionService.reconnect(channelId);

    return {
      channelId,
      status: ChannelStatus.CONNECTING,
    };
  }
}
