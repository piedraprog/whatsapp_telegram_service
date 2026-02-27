import { Body, Controller, Headers, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../../auth/infrastructure/http/public.decorator';
import { TelegramChannelService } from '../../application/use-cases/telegram-channel.service';
import { GenerateActivationLinkDto } from './dto/generate-activation-link.dto';

export interface TelegramUpdate {
  update_id?: number;
  message?: {
    text?: string;
    chat?: { id: number };
  };
}

interface JwtPayload {
  sub?: string;
  projectName?: string;
}

@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegramChannelService: TelegramChannelService) {}

  @Public()
  @Post('webhook/:channelId')
  async handleWebhook(
    @Param('channelId') channelId: string,
    @Headers('x-telegram-bot-api-secret-token') secretToken: string,
    @Body() update: TelegramUpdate,
  ): Promise<{ message?: string } | void> {
    const valid = await this.telegramChannelService.validateWebhookSecret(
      channelId,
      secretToken ?? '',
    );
    if (!valid) {
      throw new UnauthorizedException('Invalid secret token');
    }

    const text = update.message?.text;
    const chatId = update.message?.chat?.id;
    if (text?.startsWith('/start ') && chatId != null) {
      const payload = text.split(' ')[1] ?? '';
      return this.telegramChannelService.processStartCommand(channelId, payload, chatId);
    }
  }

  @Post('activation-link')
  async generateActivationLink(
    @Body() dto: GenerateActivationLinkDto,
    @Req() req: Request,
  ): Promise<{ activationLink: string; externalId: string }> {
    const payload = (req as Request & { jwtPayload?: JwtPayload }).jwtPayload;
    const companyId = payload?.sub ?? payload?.projectName;
    if (!companyId) {
      throw new UnauthorizedException('Token debe incluir sub o projectName');
    }
    return this.telegramChannelService.generateActivationLink(
      dto.channelId,
      dto.externalId,
      companyId,
    );
  }
}
