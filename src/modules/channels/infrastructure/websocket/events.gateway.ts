import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import type {
  ChannelIncomingEventPayload,
  ChannelLimitReachedEvent,
  ChannelPairingCodeEvent,
  ChannelQrEvent,
  ChannelStatusEvent,
  NotificationDeliveredEvent,
  NotificationFailedEvent,
} from './events/event-payloads';

const WS_UNAUTHORIZED = 4401;
const CHANNEL_ROOM_PREFIX = 'channel:';

function resolveWsCorsOrigins(): true | string[] {
  const rawOrigins = process.env.WS_CORS_ORIGIN ?? process.env.CORS_ORIGIN;
  if (!rawOrigins) return true;

  const origins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return origins.length === 0 || origins.includes('*') ? true : origins;
}

@WebSocketGateway({
  cors: { origin: resolveWsCorsOrigins() },
  namespace: '/ws',
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  /** channelId → Set of socket ids subscribed to that channel */
  private readonly subscriptions = new Map<string, Set<string>>();

  constructor(private readonly jwtService: JwtService) {}

  handleConnection(client: Socket): void {
    const token = this.getTokenFromHandshake(client);
    if (!token) {
      this.rejectConnection(client, 'Missing token');
      return;
    }

    try {
      this.jwtService.verify(token, { algorithms: ['HS384'] });
    } catch {
      this.rejectConnection(client, 'Invalid or expired token');
      return;
    }
  }

  handleDisconnect(client: Socket): void {
    for (const [channelId, socketIds] of this.subscriptions.entries()) {
      socketIds.delete(client.id);
      if (socketIds.size === 0) {
        this.subscriptions.delete(channelId);
      }
    }
  }

  private getTokenFromHandshake(client: Socket): string | null {
    const auth = client.handshake.auth as { token?: string };
    if (auth?.token && typeof auth.token === 'string') {
      return auth.token;
    }
    const authHeader = client.handshake.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7);
    }
    return null;
  }

  private rejectConnection(client: Socket, message: string): void {
    client.emit('error', { code: WS_UNAUTHORIZED, message });
    client.disconnect(true);
  }

  private roomForChannel(channelId: string): string {
    return `${CHANNEL_ROOM_PREFIX}${channelId}`;
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(
    @MessageBody() payload: { channelId: string },
    @ConnectedSocket() client: Socket,
  ): void {
    const channelId = payload?.channelId;
    if (typeof channelId !== 'string' || !channelId) return;
    const room = this.roomForChannel(channelId);
    client.join(room);
    let set = this.subscriptions.get(channelId);
    if (!set) {
      set = new Set<string>();
      this.subscriptions.set(channelId, set);
    }
    set.add(client.id);
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(
    @MessageBody() payload: { channelId: string },
    @ConnectedSocket() client: Socket,
  ): void {
    const channelId = payload?.channelId;
    if (typeof channelId !== 'string' || !channelId) return;
    const room = this.roomForChannel(channelId);
    client.leave(room);
    const set = this.subscriptions.get(channelId);
    if (set) {
      set.delete(client.id);
      if (set.size === 0) this.subscriptions.delete(channelId);
    }
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() _client: Socket): { event: string; data: { timestamp: string } } {
    return {
      event: 'pong',
      data: { timestamp: new Date().toISOString() },
    };
  }

  private emitToChannel(channelId: string, event: string, data: unknown): void {
    if (!this.server) return;
    this.server.to(this.roomForChannel(channelId)).emit(event, data);
  }

  /** Solo notifica que hay QR disponible; el frontend obtiene el QR por GET /channels/:id/qr */
  @OnEvent('channel.qr')
  handleQrAvailable(payload: ChannelQrEvent): void {
    this.emitToChannel(payload.channelId, 'channel.qr_available', {
      channelId: payload.channelId,
    });
  }

  /** Código de vinculación generado (también devuelto en POST /channels/:id/pairing-code) */
  @OnEvent('channel.pairing_code')
  handlePairingCode(payload: ChannelPairingCodeEvent): void {
    this.emitToChannel(payload.channelId, 'channel.pairing_code', {
      channelId: payload.channelId,
      pairingCode: payload.pairingCode,
    });
  }

  @OnEvent('channel.status')
  handleChannelStatus(payload: ChannelStatusEvent): void {
    const data: Record<string, unknown> = {
      channelId: payload.channelId,
      status: payload.status,
    };
    if (payload.phoneNumber != null) data.phoneNumber = payload.phoneNumber;
    this.emitToChannel(payload.channelId, 'channel.status', data);
  }

  @OnEvent('notification.delivered')
  handleNotificationDelivered(payload: NotificationDeliveredEvent): void {
    this.emitToChannel(payload.channelId, 'notification.delivered', {
      channelId: payload.channelId,
      jobId: payload.jobId,
      recipient: payload.recipient,
      deliveredAt: payload.deliveredAt,
    });
  }

  @OnEvent('notification.failed')
  handleNotificationFailed(payload: NotificationFailedEvent): void {
    this.emitToChannel(payload.channelId, 'notification.failed', {
      channelId: payload.channelId,
      jobId: payload.jobId,
      recipient: payload.recipient,
      error: payload.error,
      reason: payload.reason,
    });
  }

  @OnEvent('channel.limit_reached')
  handleLimitReached(payload: ChannelLimitReachedEvent): void {
    this.emitToChannel(payload.channelId, 'channel.limit_reached', payload);
  }

  @OnEvent('channel.provider_switched')
  handleProviderSwitched(payload: { channelId: string }): void {
    this.emitToChannel(payload.channelId, 'channel.provider_switched', {
      channelId: payload.channelId,
    });
  }

  /** Mensajes recibidos, presencia/typing, etc. Solo se reenvía por WS; no hay cola Redis. */
  @OnEvent('channel.incoming_event')
  handleIncomingEvent(payload: ChannelIncomingEventPayload): void {
    this.emitToChannel(payload.channelId, 'channel.incoming_event', {
      channelId: payload.channelId,
      event: payload.event,
      data: payload.data,
    });
  }
}
