import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { Channel } from '../../../channels/domain/entities/channel.entity';
import { TelegramChannel } from '../../domain/entities/telegram-channel.entity';
import { TelegramRecipient } from '../../domain/entities/telegram-recipient.entity';
import { ChannelStatus } from '../../../../shared/enums/channel-status.enum';
import { encrypt } from '../../../../shared/utils/encryption.util';

const TELEGRAM_RECIPIENT_ACTIVATED_EVENT = 'telegram.recipient.activated';
const TELEGRAM_API_BASE = 'https://api.telegram.org';

export interface TelegramBotMe {
  ok: boolean;
  result?: { username?: string };
}

@Injectable()
export class TelegramChannelService {
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(TelegramChannel)
    private readonly telegramChannelRepo: Repository<TelegramChannel>,
    @InjectRepository(TelegramRecipient)
    private readonly recipientRepo: Repository<TelegramRecipient>,
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private getEncryptionKey(): string {
    const key = this.configService.get<string>('encryption.key');
    if (!key) throw new BadRequestException('ENCRYPTION_KEY no configurado');
    return key;
  }

  private getBaseUrl(): string {
    return this.configService.get<string>('baseUrl') ?? 'http://localhost:3000';
  }

  async createTelegramChannel(
    companyId: string,
    botToken: string,
    botUsername: string,
    displayName?: string | null,
  ): Promise<{ channelId: string; status: string; botUsername: string }> {
    const res = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/getMe`);
    const data = (await res.json()) as TelegramBotMe;
    if (!data?.ok || !data.result?.username) {
      throw new BadRequestException('Token de Telegram inválido o bot no encontrado');
    }

    const encryptionKey = this.getEncryptionKey();
    const encryptedToken = encrypt(botToken, encryptionKey);
    const secretToken = randomBytes(16).toString('hex');
    const baseUrl = this.getBaseUrl().replace(/\/$/, '');

    const channel = this.channelRepo.create({
      companyId,
      displayName: displayName ?? null,
      status: ChannelStatus.CONNECTED,
    });
    const savedChannel = await this.channelRepo.save(channel);

    const webhookUrl = `${baseUrl}/telegram/webhook/${savedChannel.id}`;
    const setWebhookRes = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secretToken,
      }),
    });
    const setWebhookData = (await setWebhookRes.json()) as { ok?: boolean };
    if (!setWebhookData?.ok) {
      await this.channelRepo.remove(savedChannel);
      throw new BadRequestException('No se pudo registrar el webhook de Telegram');
    }

    const telegramChannel = this.telegramChannelRepo.create({
      id: savedChannel.id,
      companyId,
      botToken: encryptedToken,
      botUsername,
      displayName: displayName ?? null,
      secretToken,
      status: 'active',
    });
    await this.telegramChannelRepo.save(telegramChannel);

    return {
      channelId: savedChannel.id,
      status: ChannelStatus.CONNECTED,
      botUsername,
    };
  }

  async validateWebhookSecret(channelId: string, secretToken: string): Promise<boolean> {
    const tc = await this.telegramChannelRepo.findOne({
      where: { id: channelId },
      select: ['secretToken'],
    });
    return tc?.secretToken === secretToken;
  }

  async findTelegramChannel(channelId: string): Promise<TelegramChannel | null> {
    return this.telegramChannelRepo.findOne({ where: { id: channelId } });
  }

  async processStartCommand(
    channelId: string,
    payload: string,
    chatId: number,
  ): Promise<{ message: string }> {
    let externalId: string;
    try {
      externalId = Buffer.from(payload, 'base64').toString('utf8');
    } catch {
      return { message: 'Link de activación inválido.' };
    }

    const recipient = await this.recipientRepo.findOne({
      where: { channelId, externalId },
    });
    if (!recipient) {
      return { message: 'Link de activación inválido.' };
    }
    if (recipient.activated && recipient.chatId) {
      return { message: 'Ya estás registrado.' };
    }

    const now = new Date();
    await this.recipientRepo.update(
      { id: recipient.id },
      { chatId: String(chatId), activated: true, activatedAt: now },
    );

    const tc = await this.telegramChannelRepo.findOne({
      where: { id: channelId },
      select: ['companyId'],
    });
    if (tc) {
      this.eventEmitter.emit(TELEGRAM_RECIPIENT_ACTIVATED_EVENT, {
        channelId,
        companyId: tc.companyId,
      });
    }

    return { message: '✅ Activación exitosa. Recibirás notificaciones aquí.' };
  }

  async generateActivationLink(
    channelId: string,
    externalId: string,
    companyId: string,
  ): Promise<{ activationLink: string; externalId: string }> {
    const tc = await this.telegramChannelRepo.findOne({
      where: { id: channelId },
    });
    if (!tc) throw new NotFoundException('Canal Telegram no encontrado');
    if (tc.companyId !== companyId) {
      throw new ForbiddenException('El canal no pertenece al proyecto');
    }

    let recipient = await this.recipientRepo.findOne({
      where: { channelId, externalId },
    });
    if (!recipient) {
      recipient = this.recipientRepo.create({ channelId, externalId });
      await this.recipientRepo.save(recipient);
    }

    const payload = Buffer.from(externalId, 'utf8').toString('base64');
    const link = `https://t.me/${tc.botUsername}?start=${payload}`;
    return { activationLink: link, externalId };
  }

  async deleteTelegramChannel(channelId: string): Promise<void> {
    const tc = await this.telegramChannelRepo.findOne({ where: { id: channelId } });
    if (!tc) return;
    await this.recipientRepo.delete({ channelId });
    await this.telegramChannelRepo.remove(tc);
    const channel = await this.channelRepo.findOne({ where: { id: channelId } });
    if (channel) await this.channelRepo.remove(channel);
  }

  isTelegramChannel(channelId: string): Promise<boolean> {
    return this.telegramChannelRepo
      .findOne({ where: { id: channelId }, select: ['id'] })
      .then((r) => !!r);
  }
}
