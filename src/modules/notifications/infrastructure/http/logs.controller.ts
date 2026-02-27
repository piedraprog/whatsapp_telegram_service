import { Body, Controller, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { NotificationsService } from '../../application/use-cases/notifications.service';
import type { NotificationResponseDto } from './dto/notification-response.dto';
import { SendLogDto, LogLevel } from './dto/send-log.dto';

const LOG_TTL_MS = 15 * 60 * 1000;

interface JwtPayload {
  sub?: string;
  projectName?: string;
}

const LEVEL_EMOJI: Record<LogLevel, string> = {
  [LogLevel.INFO]: 'ℹ️',
  [LogLevel.WARN]: '⚠️',
  [LogLevel.ERROR]: '🔴',
  [LogLevel.DEBUG]: '🔧',
};

@Controller()
export class LogsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  private getCompanyId(req: Request): string {
    const payload = (req as Request & { jwtPayload?: JwtPayload }).jwtPayload;
    const companyId = payload?.sub ?? payload?.projectName;
    if (!companyId) {
      throw new UnauthorizedException('Token debe incluir sub o projectName');
    }
    return companyId;
  }

  private formatLogMessage(dto: SendLogDto): string {
    const ts = dto.timestamp ?? new Date().toISOString();
    let msg = `${LEVEL_EMOJI[dto.level]} *[${dto.level}]* ${ts}\n\n${dto.message}`;
    if (dto.metadata != null && Object.keys(dto.metadata).length > 0) {
      msg += `\n\n\`\`\`\n${JSON.stringify(dto.metadata, null, 2)}\n\`\`\``;
    }
    return msg;
  }

  @Post('logs')
  async sendLog(@Body() dto: SendLogDto, @Req() req: Request): Promise<NotificationResponseDto> {
    const companyId = this.getCompanyId(req);
    const formattedMessage = this.formatLogMessage(dto);

    return this.notificationsService.enqueue(
      {
        channelId: dto.channelId,
        channelType: 'whatsapp',
        recipient: dto.recipient,
        message: formattedMessage,
        priority: dto.level === LogLevel.ERROR ? 1 : 5,
        customTtlMs: LOG_TTL_MS,
      },
      companyId,
    );
  }
}
