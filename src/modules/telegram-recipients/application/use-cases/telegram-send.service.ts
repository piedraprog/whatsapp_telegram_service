import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { decrypt } from '../../../../shared/utils/encryption.util';
import { TelegramChannel } from '../../domain/entities/telegram-channel.entity';
import { TelegramRecipient } from '../../domain/entities/telegram-recipient.entity';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const TELEGRAM_RATE_LIMITED_PREFIX = 'TELEGRAM_RATE_LIMITED:';

export function isTelegramRateLimitError(message: string): boolean {
  return message.startsWith(TELEGRAM_RATE_LIMITED_PREFIX);
}

export function getTelegramRateLimitSeconds(message: string): number {
  const part = message.slice(TELEGRAM_RATE_LIMITED_PREFIX.length);
  const n = parseInt(part, 10);
  return Number.isFinite(n) ? n : 5;
}

@Injectable()
export class TelegramSendService {
  constructor(
    @InjectRepository(TelegramChannel)
    private readonly telegramChannelRepo: Repository<TelegramChannel>,
    @InjectRepository(TelegramRecipient)
    private readonly recipientRepo: Repository<TelegramRecipient>,
    private readonly configService: ConfigService,
  ) {}

  private getEncryptionKey(): string {
    const key = this.configService.get<string>('encryption.key');
    if (!key) throw new Error('ENCRYPTION_KEY no configurado');
    return key;
  }

  async sendMessage(channelId: string, recipient: string, message: string): Promise<void> {
    const channel = await this.telegramChannelRepo.findOne({
      where: { id: channelId },
    });
    if (!channel) {
      throw new NotFoundException('Canal Telegram no encontrado');
    }

    const encryptionKey = this.getEncryptionKey();
    const botToken = decrypt(channel.botToken, encryptionKey);

    const recipientRecord = await this.recipientRepo.findOne({
      where: { channelId, externalId: recipient },
    });

    if (!recipientRecord || !recipientRecord.activated || !recipientRecord.chatId) {
      throw new BadRequestException(
        `Recipient ${recipient} no está activado en Telegram para el canal ${channelId}`,
      );
    }

    const url = `${TELEGRAM_API_BASE}/bot${botToken}/sendMessage`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: recipientRecord.chatId,
        text: message,
        parse_mode: 'Markdown',
      }),
    });

    if (!response.ok) {
      const body = (await response.json()) as {
        description?: string;
        error_code?: number;
        parameters?: { retry_after?: number };
      };
      if (body?.error_code === 429) {
        const retryAfter = body.parameters?.retry_after ?? 5;
        throw new Error(`${TELEGRAM_RATE_LIMITED_PREFIX}${retryAfter}`);
      }
      throw new Error(`Telegram API error: ${body?.description ?? response.statusText}`);
    }
  }
}
