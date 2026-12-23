import { Controller, ForbiddenException, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { Public } from './modules/auth/infrastructure/http/public.decorator';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /** Para depuración: comprobar que el servidor responde y cómo conectar al WebSocket. */
  @Public()
  @Get('ws-info')
  getWsInfo(): { ok: boolean; namespace: string; path: string; message: string } {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Debug endpoint disabled in production');
    }
    return {
      ok: true,
      namespace: '/ws',
      path: '/socket.io',
      message:
        'Conecta con Socket.IO usando baseUrl + namespace /ws y path /socket.io (auth.token = JWT). Suscríbete con emit("subscribe", { channelId }). El QR se obtiene por GET /channels/:id/qr; el WS envía channel.qr_available cuando hay QR y channel.status para desconexión.',
    };
  }
}
