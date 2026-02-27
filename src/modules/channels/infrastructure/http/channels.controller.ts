import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { ChannelsService } from '../../application/use-cases/channels.service';
import { CreateChannelDto } from './dto/create-channel.dto';
import { RequestPairingCodeDto } from './dto/request-pairing-code.dto';

interface JwtPayload {
  sub?: string;
  projectName?: string;
}

@Controller('channels')
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  private getCompanyId(req: Request): string {
    const payload = (req as Request & { jwtPayload?: JwtPayload }).jwtPayload;
    const companyId = payload?.sub ?? payload?.projectName;
    if (!companyId) {
      throw new UnauthorizedException('Token debe incluir sub o projectName');
    }
    return companyId;
  }

  @Post()
  async create(
    @Body() dto: CreateChannelDto,
    @Req() req: Request,
  ): Promise<{ channelId: string; status: string; message: string }> {
    const companyId = this.getCompanyId(req);
    return this.channelsService.create(dto, companyId);
  }

  @Get()
  async list(@Req() req: Request): Promise<
    Array<{
      id: string;
      displayName: string | null;
      status: string;
      phoneNumber: string | null;
      createdAt: Date;
    }>
  > {
    const companyId = this.getCompanyId(req);
    return this.channelsService.list(companyId);
  }

  @Get(':id/qr')
  async getQr(
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<{ qr: string; expiresAt: string }> {
    const companyId = this.getCompanyId(req);
    const data = await this.channelsService.getQr(id, companyId);
    if (!data) {
      throw new NotFoundException(
        'No hay QR disponible. Puede ser: canal ya conectado, QR expirado, o la conexión con WhatsApp falló antes de generar el QR (revisa los logs del servidor; "connection errored" = reintenta más tarde o revisa red/firewall).',
      );
    }
    return {
      qr: data.qr,
      expiresAt: data.expiresAt.toISOString(),
    };
  }

  @Post(':id/pairing-code')
  async requestPairingCode(
    @Param('id') id: string,
    @Body() dto: RequestPairingCodeDto,
    @Req() req: Request,
  ): Promise<{ pairingCode: string }> {
    const companyId = this.getCompanyId(req);
    return this.channelsService.requestPairingCode(id, companyId, dto);
  }

  @Get(':id/status')
  async getStatus(@Param('id') id: string, @Req() req: Request) {
    const companyId = this.getCompanyId(req);
    return this.channelsService.getStatus(id, companyId);
  }

  @Delete(':id')
  async delete(@Param('id') id: string, @Req() req: Request): Promise<void> {
    const companyId = this.getCompanyId(req);
    await this.channelsService.delete(id, companyId);
  }

  @Post(':id/unpair')
  async unpair(
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<{ channelId: string; status: string }> {
    const companyId = this.getCompanyId(req);
    return this.channelsService.unpair(id, companyId);
  }

  @Post(':id/reconnect')
  async reconnect(
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<{ channelId: string; status: string }> {
    const companyId = this.getCompanyId(req);
    return this.channelsService.reconnect(id, companyId);
  }
}
