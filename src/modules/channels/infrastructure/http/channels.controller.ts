import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ChannelsService } from '../../application/use-cases/channels.service';
import { CreateChannelDto } from './dto/create-channel.dto';
import { RequestPairingCodeDto } from './dto/request-pairing-code.dto';

@Controller('channels')
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  /** Crear canal. Body: { companyId (UUID), displayName (string) } */
  @Post()
  async create(
    @Body() dto: CreateChannelDto,
  ): Promise<{ channelId: string; status: string; message: string }> {
    return this.channelsService.create(dto);
  }

  /** Listar canales de una empresa. Query: ?companyId=uuid */
  @Get()
  async list(@Query('companyId') companyId: string): Promise<
    Array<{
      id: string;
      displayName: string | null;
      status: string;
      phoneNumber: string | null;
      createdAt: Date;
    }>
  > {
    return this.channelsService.list(companyId);
  }

  @Get(':id/qr')
  async getQr(@Param('id', ParseUUIDPipe) id: string): Promise<{ qr: string; expiresAt: string }> {
    const data = await this.channelsService.getQr(id);
    if (!data) {
      throw new NotFoundException(
        'No hay QR disponible. Puede ser: canal ya conectado, QR expirado, o la conexión con WhatsApp falló antes de generar el QR.',
      );
    }
    return {
      qr: data.qr,
      expiresAt: data.expiresAt.toISOString(),
    };
  }

  @Post(':id/pairing-code')
  async requestPairingCode(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RequestPairingCodeDto,
  ): Promise<{ pairingCode: string }> {
    return this.channelsService.requestPairingCode(id, dto);
  }

  @Get(':id/status')
  async getStatus(@Param('id', ParseUUIDPipe) id: string) {
    return this.channelsService.getStatus(id);
  }

  @Delete(':id')
  async delete(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.channelsService.delete(id);
  }

  @Post(':id/unpair')
  async unpair(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ channelId: string; status: string }> {
    return this.channelsService.unpair(id);
  }

  @Post(':id/reconnect')
  async reconnect(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ channelId: string; status: string }> {
    return this.channelsService.reconnect(id);
  }
}
