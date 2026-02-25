import { Body, Controller, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { NotificationsService } from './notifications.service';
import type { NotificationResponseDto } from './dto/notification-response.dto';
import { SendNotificationDto } from './dto/send-notification.dto';

interface JwtPayload {
  sub?: string;
  projectName?: string;
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  private getCompanyId(req: Request): string {
    const payload = (req as Request & { jwtPayload?: JwtPayload }).jwtPayload;
    const companyId = payload?.sub ?? payload?.projectName;
    if (!companyId) {
      throw new UnauthorizedException('Token debe incluir sub o projectName');
    }
    return companyId;
  }

  @Post()
  async enqueue(
    @Body() dto: SendNotificationDto,
    @Req() req: Request,
  ): Promise<NotificationResponseDto> {
    const companyId = this.getCompanyId(req);
    return this.notificationsService.enqueue(dto, companyId);
  }
}
