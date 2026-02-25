import { Injectable, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Repository } from 'typeorm';
import makeWASocket, {
  DisconnectReason,
  getCodeFromWSError,
  type WASocket,
} from '@whiskeysockets/baileys';
import { Channel } from '../database/entities/channel.entity';
import { ChannelAuthState } from '../database/entities/channel-auth-state.entity';
import { ChannelStatus } from '../database/enums/channel-status.enum';
import { ChannelRegistry } from './channel-registry.service';
import { usePostgresAuthState } from './baileys-auth-state';
import { randomDelay, simulateTyping } from './anti-ban.util';
import { HeartbeatService } from './heartbeat.service';

const QR_EXPIRATION_SEC = 20;
const HEARTBEAT_INTERVAL_MS = 30_000;
const RECONNECT_DELAYS_MS = [2000, 4000, 8000, 16000, 32000];
const MAX_RECONNECT_ATTEMPTS = 5;

export const CHANNEL_QR_EVENT = 'channel.qr';
export const CHANNEL_STATUS_EVENT = 'channel.status';

@Injectable()
export class BaileysSessionService implements OnModuleInit {
  private reconnectAttempts = new Map<string, number>();
  private reconnectTimeouts = new Map<string, NodeJS.Timeout>();
  private heartbeatIntervals = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly registry: ChannelRegistry,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(ChannelAuthState)
    private readonly authStateRepo: Repository<ChannelAuthState>,
    private readonly eventEmitter: EventEmitter2,
    private readonly heartbeatService: HeartbeatService,
  ) {}

  async onModuleInit(): Promise<void> {
    const channels = await this.channelRepo.find({
      where: { status: ChannelStatus.CONNECTED },
    });
    for (const ch of channels) {
      this.initSession(ch.id, ch.companyId).catch(() => {
        // reconectar en segundo plano; errores ya manejados en initSession
      });
    }
  }

  async initSession(channelId: string, companyId: string): Promise<void> {
    if (this.registry.has(channelId)) {
      return;
    }

    const { state, saveCreds } = await usePostgresAuthState(channelId, this.authStateRepo);

    const sock = makeWASocket({
      auth: state,
      printQRInTerminal: false,
      browser: ['WhatsApp Notification Service', 'Chrome', '120.0'],
    });

    this.registry.set(channelId, {
      socket: sock,
      status: ChannelStatus.CONNECTING,
      heartbeatAt: new Date(),
      companyId,
      channelId,
    });

    sock.ev.on('connection.update', async (update) => {
      if (update.qr) {
        this.registry.updateStatus(channelId, ChannelStatus.QR_PENDING);
        const expiresAt = new Date(Date.now() + QR_EXPIRATION_SEC * 1000);
        this.registry.setQr(channelId, update.qr, expiresAt);
        this.eventEmitter.emit(CHANNEL_QR_EVENT, {
          channelId,
          companyId,
          qr: update.qr,
          expiresAt,
        });
      }

      if (update.connection === 'open') {
        this.reconnectAttempts.delete(channelId);
        this.clearReconnectTimeout(channelId);
        this.clearHeartbeatInterval(channelId);
        this.registry.clearQr(channelId);
        this.registry.updateStatus(channelId, ChannelStatus.CONNECTED);
        this.registry.updateHeartbeat(channelId);
        await this.channelRepo.update({ id: channelId }, { status: ChannelStatus.CONNECTED });
        this.startHeartbeat(channelId);
        const channel = await this.channelRepo.findOne({
          where: { id: channelId },
          select: ['phoneNumber'],
        });
        this.eventEmitter.emit(CHANNEL_STATUS_EVENT, {
          channelId,
          companyId,
          status: ChannelStatus.CONNECTED,
          phoneNumber: channel?.phoneNumber ?? undefined,
        });
      }

      if (update.connection === 'close') {
        this.clearHeartbeatInterval(channelId);
        const code = update.lastDisconnect?.error
          ? getCodeFromWSError(update.lastDisconnect.error)
          : undefined;

        this.registry.updateStatus(channelId, ChannelStatus.DISCONNECTED);
        await this.channelRepo.update({ id: channelId }, { status: ChannelStatus.DISCONNECTED });
        const channel = await this.channelRepo.findOne({
          where: { id: channelId },
          select: ['phoneNumber'],
        });
        this.eventEmitter.emit(CHANNEL_STATUS_EVENT, {
          channelId,
          companyId,
          status: ChannelStatus.DISCONNECTED,
          phoneNumber: channel?.phoneNumber ?? undefined,
        });

        if (code === DisconnectReason.loggedOut) {
          await this.authStateRepo.delete({ channelId });
          this.registry.delete(channelId);
          return;
        }

        const shouldReconnect = this.isReconnectable(code);
        if (shouldReconnect) {
          this.scheduleReconnect(channelId, companyId);
        } else {
          this.registry.delete(channelId);
        }
      }
    });

    sock.ev.on('creds.update', () => {
      saveCreds().catch(() => {});
    });
  }

  private isReconnectable(code: number | undefined): boolean {
    if (code === undefined) return true;
    return [
      DisconnectReason.connectionClosed,
      DisconnectReason.connectionLost,
      DisconnectReason.timedOut,
      DisconnectReason.restartRequired,
    ].includes(code);
  }

  private scheduleReconnect(channelId: string, companyId: string): void {
    const attempt = this.reconnectAttempts.get(channelId) ?? 0;
    if (attempt >= MAX_RECONNECT_ATTEMPTS) {
      this.registry.delete(channelId);
      this.reconnectAttempts.delete(channelId);
      return;
    }

    this.reconnectAttempts.set(channelId, attempt + 1);
    const delay =
      RECONNECT_DELAYS_MS[attempt] ?? RECONNECT_DELAYS_MS[RECONNECT_DELAYS_MS.length - 1];

    const timeout = setTimeout(() => {
      this.reconnectTimeouts.delete(channelId);
      this.reconnect(channelId).catch(() => {});
    }, delay);
    this.reconnectTimeouts.set(channelId, timeout);
  }

  private clearReconnectTimeout(channelId: string): void {
    const t = this.reconnectTimeouts.get(channelId);
    if (t) {
      clearTimeout(t);
      this.reconnectTimeouts.delete(channelId);
    }
  }

  private startHeartbeat(channelId: string): void {
    this.clearHeartbeatInterval(channelId);
    const interval = setInterval(() => {
      this.heartbeatService.beat(channelId).catch(() => {});
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatIntervals.set(channelId, interval);
  }

  private clearHeartbeatInterval(channelId: string): void {
    const interval = this.heartbeatIntervals.get(channelId);
    if (interval) {
      clearInterval(interval);
      this.heartbeatIntervals.delete(channelId);
    }
  }

  async sendMessage(channelId: string, recipient: string, message: string): Promise<unknown> {
    const entry = this.registry.get(channelId);
    if (!entry || entry.status !== ChannelStatus.CONNECTED) {
      throw new ServiceUnavailableException(`Canal ${channelId} no disponible o no conectado`);
    }

    const jid = recipient.includes('@') ? recipient : `${recipient}@s.whatsapp.net`;

    const delayMs = randomDelay(3000, 8000);
    await new Promise((resolve) => setTimeout(resolve, delayMs));

    await simulateTyping(entry.socket, jid);

    return entry.socket.sendMessage(jid, { text: message });
  }

  async destroySession(channelId: string): Promise<void> {
    const entry = this.registry.get(channelId);
    if (!entry) return;

    this.clearHeartbeatInterval(channelId);
    this.clearReconnectTimeout(channelId);
    this.reconnectAttempts.delete(channelId);

    try {
      await entry.socket.logout();
    } catch {
      // ignore
    }
    entry.socket.end(undefined);
    this.registry.delete(channelId);
  }

  async reconnect(channelId: string): Promise<void> {
    const entry = this.registry.get(channelId);
    const companyId = entry?.companyId;
    if (!companyId) {
      const ch = await this.channelRepo.findOne({ where: { id: channelId } });
      if (!ch) return;
      await this.reconnectWithChannel(channelId, ch.companyId);
      return;
    }
    await this.reconnectWithChannel(channelId, companyId);
  }

  private async reconnectWithChannel(channelId: string, companyId: string): Promise<void> {
    const entry = this.registry.get(channelId);
    if (entry) {
      try {
        entry.socket.end(undefined);
      } catch {
        // ignore
      }
      this.registry.delete(channelId);
    }
    await this.initSession(channelId, companyId);
  }
}
