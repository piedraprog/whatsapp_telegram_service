import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Repository } from 'typeorm';
import makeWASocket, {
  DisconnectReason,
  getCodeFromWSError,
  Browsers,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import { Channel } from '../../domain/entities/channel.entity';
import { ChannelAuthState } from '../../domain/entities/channel-auth-state.entity';
import { ChannelStatus } from '../../../../shared/enums/channel-status.enum';
import { ChannelRegistry } from './channel-registry.service';
import { usePostgresAuthState } from './baileys-auth-state';
import { createReadableBaileysLogger } from './readable-baileys-logger';
import { randomDelay, simulateTyping } from './anti-ban.util';
import { HeartbeatService } from './heartbeat.service';
import { whatsappConfig } from '../../../../shared/config/whatsapp.config';

export const CHANNEL_INCOMING_EVENT = 'channel.incoming_event';

const QR_EXPIRATION_SEC = 20;
const HEARTBEAT_INTERVAL_MS = 30_000;
const RECONNECT_DELAYS_MS = [2000, 4000, 8000, 16000, 32000];
const MAX_RECONNECT_ATTEMPTS = 5;

export const CHANNEL_QR_EVENT = 'channel.qr';
export const CHANNEL_STATUS_EVENT = 'channel.status';
export const CHANNEL_PAIRING_CODE_EVENT = 'channel.pairing_code';

@Injectable()
export class BaileysSessionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BaileysSessionService.name);
  private reconnectAttempts = new Map<string, number>();
  private reconnectTimeouts = new Map<string, NodeJS.Timeout>();
  private heartbeatIntervals = new Map<string, NodeJS.Timeout>();
  private reconnectingChannels = new Set<string>();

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

  onModuleDestroy(): void {
    for (const interval of this.heartbeatIntervals.values()) {
      clearInterval(interval);
    }
    this.heartbeatIntervals.clear();

    for (const timeout of this.reconnectTimeouts.values()) {
      clearTimeout(timeout);
    }
    this.reconnectTimeouts.clear();
    this.reconnectingChannels.clear();

    for (const [, entry] of this.registry.getAll()) {
      try {
        entry.socket?.end(undefined);
      } catch {
        // ignore on shutdown
      }
    }
  }

  async initSession(channelId: string, companyId: string): Promise<void> {
    if (this.registry.has(channelId) || this.initializingChannels.has(channelId)) {
      return;
    }
    this.initializingChannels.add(channelId);
    try {
      await this.initSessionInternal(channelId, companyId);
    } finally {
      this.initializingChannels.delete(channelId);
    }
  }

  private readonly initializingChannels = new Set<string>();

  private async initSessionInternal(channelId: string, companyId: string): Promise<void> {
    const { state, saveCreds } = await usePostgresAuthState(channelId, this.authStateRepo);

    // Obtener la última versión de WhatsApp Web apoyada por Baileys para evitar error 405
    const { version, isLatest } = await fetchLatestBaileysVersion();
    this.logger.log(
      `Iniciando conexión para canal ${channelId} con WA versión: ${version.join('.')} (isLatest: ${isLatest})`,
    );

    // Config mínima al estilo BuilderBot; fireInitQueries: false evita "bad-request" en init queries (fetchProps, etc.).
    // Logger legible en consola (evita JSON en una sola línea de pino). Compatible en runtime con pino.
    const sock = makeWASocket({
      version,
      auth: state,
      browser: Browsers.ubuntu('Chrome'),
      fireInitQueries: false,
      syncFullHistory: false,
      logger: createReadableBaileysLogger(channelId) as Parameters<
        typeof makeWASocket
      >[0]['logger'],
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
        try {
          this.reconnectAttempts.delete(channelId);
          this.reconnectingChannels.delete(channelId);
          this.clearReconnectTimeout(channelId);
          this.clearHeartbeatInterval(channelId);
          this.registry.clearQr(channelId);
          const extractedPhone = sock.user?.id
            ? sock.user.id.split('@')[0].split(':')[0].replace(/\D/g, '') || null
            : null;
          const channel = await this.channelRepo.findOne({
            where: { id: channelId },
            select: ['phoneNumber'],
          });
          const resolvedPhone = extractedPhone || channel?.phoneNumber || null;
          const phoneLabel = resolvedPhone ? ` | ${resolvedPhone}` : '';
          this.logger.log(`Canal ${channelId}${phoneLabel} | conexión abierta`);
          this.registry.updateStatus(channelId, ChannelStatus.CONNECTED);
          this.registry.updateHeartbeat(channelId);
          await this.channelRepo.update(
            { id: channelId },
            {
              status: ChannelStatus.CONNECTED,
              phoneNumber: resolvedPhone,
              lastHeartbeatAt: new Date(),
            },
          );
          this.startHeartbeat(channelId);
          this.eventEmitter.emit(CHANNEL_STATUS_EVENT, {
            channelId,
            companyId,
            status: ChannelStatus.CONNECTED,
            phoneNumber: resolvedPhone ?? undefined,
          });
        } catch (openErr) {
          this.logger.error(
            `Error procesando apertura de canal ${channelId}: ${openErr instanceof Error ? openErr.message : String(openErr)}`,
          );
        }
      }

      if (update.connection === 'close') {
        this.clearHeartbeatInterval(channelId);
        const err = update.lastDisconnect?.error as
          | (Error & { output?: { statusCode?: number } })
          | undefined;
        // Baileys usa @hapi/boom: el código real está en err.output.statusCode (515 = restartRequired).
        // getCodeFromWSError no lee eso y devuelve 500, por eso hay que leer output.statusCode primero.
        const code =
          typeof err?.output?.statusCode === 'number'
            ? err.output.statusCode
            : err
              ? getCodeFromWSError(err)
              : undefined;

        this.registry.updateStatus(channelId, ChannelStatus.DISCONNECTED);
        try {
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
        } catch (e) {
          this.logger.warn(e, 'Error actualizando estado/emit en connection.close');
        }

        // Sesión cerrada desde el teléfono o inválida: no reintentar, limpiar y exigir QR nuevo.
        if (code === DisconnectReason.loggedOut) {
          await this.authStateRepo.delete({ channelId }).catch(() => {});
          this.registry.delete(channelId);
          this.clearReconnectTimeout(channelId);
          this.reconnectAttempts.delete(channelId);
          this.logger.log(
            `Canal ${channelId}: sesión cerrada desde el teléfono (loggedOut). Escanea un nuevo QR.`,
          );
          return;
        }

        if (this.isSessionInvalidOrDisconnectedFromPhone(code)) {
          this.clearReconnectTimeout(channelId);
          this.reconnectAttempts.delete(channelId);
          this.registry.delete(channelId);
          await this.authStateRepo.delete({ channelId }).catch(() => {});
          this.logger.log(
            `Canal ${channelId}: conexión cerrada desde el teléfono o sesión inválida (código ${code ?? 'desconocido'}). No se reintentará; escanea un nuevo QR.`,
          );
          return;
        }

        const shouldReconnect = this.isReconnectable(code);
        if (shouldReconnect) {
          if (code === DisconnectReason.restartRequired) {
            this.reconnectAttempts.delete(channelId);
            this.logger.log(
              `Pairing completado (515). Reconexión programada en 1s para canal ${channelId}`,
            );
            this.scheduleReconnect(channelId, companyId, 1000);
          } else {
            this.scheduleReconnect(channelId, companyId);
          }
        } else {
          this.clearReconnectTimeout(channelId);
          this.reconnectAttempts.delete(channelId);
          this.registry.delete(channelId);
          await this.authStateRepo.delete({ channelId }).catch(() => {});
          this.logger.log(
            `Sesión del canal ${channelId} borrada (cierre no reconectable, código ${code ?? 'desconocido'}); usa Reconnect para obtener un QR nuevo.`,
          );
        }
      }
    });

    sock.ev.on('creds.update', async () => {
      try {
        await saveCreds();
      } catch (err) {
        this.logger.error(err, 'Error persistiendo credenciales tras creds.update');
      }
    });

    // Eventos entrantes (mensajes, presencia): se emiten por WS; no se usa cola Redis.
    this.registerIncomingEventHandlers(sock, channelId, companyId);
  }

  /**
   * Emite eventos entrantes (mensaje recibido, typing, etc.) vía EventEmitter → WebSocket.
   * No se crea cola en Redis; quien esté suscrito al canal por WS recibe el evento.
   */
  private registerIncomingEventHandlers(
    sock: ReturnType<typeof makeWASocket>,
    channelId: string,
    companyId: string,
  ): void {
    const emit = (eventName: string, payload: unknown) => {
      this.eventEmitter.emit(CHANNEL_INCOMING_EVENT, {
        channelId,
        companyId,
        event: eventName,
        data: this.sanitizeForJson(payload),
      });
    };

    sock.ev.on('messages.upsert', (arg) => emit('messages.upsert', arg));
    sock.ev.on('messages.update', (arg) => emit('messages.update', arg));
    sock.ev.on('messages.delete', (arg) => emit('messages.delete', arg));
    sock.ev.on('message-receipt.update', (arg) => emit('message-receipt.update', arg));
    sock.ev.on('chats.update', (arg) => emit('chats.update', arg));
  }

  private sanitizeForJson(value: unknown): unknown {
    if (value === undefined) return null;
    if (value === null) return null;
    if (Buffer.isBuffer(value)) return '[Buffer]';
    if (typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((v) => this.sanitizeForJson(v));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      out[k] = this.sanitizeForJson(v);
    }
    return out;
  }

  /**
   * Códigos que indican que la sesión fue cerrada desde el teléfono o es inválida.
   * No se debe reintentar; hay que limpiar credenciales y escanear un nuevo QR.
   */
  private isSessionInvalidOrDisconnectedFromPhone(code: number | undefined): boolean {
    if (code === undefined) return false;
    return [
      DisconnectReason.connectionReplaced, // 440 - dispositivo desvinculado o otra sesión reemplazó esta
      DisconnectReason.badSession, // 500 - sesión inválida o corrupta
      DisconnectReason.forbidden, // 403
      DisconnectReason.multideviceMismatch, // 411
      405, // Method Not Allowed (a menudo por problemas de versión o bloqueo de cliente)
    ].includes(code);
  }

  /**
   * Solo reconectar ante fallos de red/tiempo transitorios.
   * Si el código es desconocido (undefined), no reintentar para evitar bucles de error.
   */
  private isReconnectable(code: number | undefined): boolean {
    if (code === undefined) return false;
    return [
      DisconnectReason.connectionClosed,
      DisconnectReason.connectionLost,
      DisconnectReason.timedOut,
      DisconnectReason.restartRequired,
    ].includes(code);
  }

  private scheduleReconnect(channelId: string, companyId: string, firstDelayMs?: number): void {
    this.clearReconnectTimeout(channelId);
    const attempt = this.reconnectAttempts.get(channelId) ?? 0;
    if (attempt >= MAX_RECONNECT_ATTEMPTS) {
      this.registry.delete(channelId);
      this.reconnectAttempts.delete(channelId);
      this.logger.warn(
        `Se agotaron los reintentos de reconexión para el canal ${channelId}. Se conserva channel_auth_state para evitar forzar un nuevo QR; reintenta reconectar cuando vuelva la conectividad.`,
      );
      return;
    }

    this.reconnectAttempts.set(channelId, attempt + 1);
    const delay =
      firstDelayMs ??
      RECONNECT_DELAYS_MS[attempt] ??
      RECONNECT_DELAYS_MS[RECONNECT_DELAYS_MS.length - 1];

    const timeout = setTimeout(() => {
      this.reconnectTimeouts.delete(channelId);
      this.logger.log(
        `Reconectando canal ${channelId} (intento ${this.reconnectAttempts.get(channelId) ?? 0}/${MAX_RECONNECT_ATTEMPTS})`,
      );
      this.reconnect(channelId).catch((err) => {
        this.logger.warn(`Reconexión fallida para canal ${channelId}: ${err}`);
      });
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
    // Primer beat inmediato para evitar falsos desconectados en la primera ventana de 30s
    void this.heartbeatService.beat(channelId).catch(() => {});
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

    const result = await entry.socket.sendMessage(jid, { text: message });
    if (whatsappConfig.debugMessages) {
      this.logger.debug(
        `Mensaje enviado | canal ${channelId} | destinatario ${recipient} | key: ${(result as { key?: { id?: string } })?.key?.id ?? 'n/a'}`,
      );
    }
    return result;
  }

  /**
   * Cierra la sesión WhatsApp y borra las credenciales (pairing) del canal.
   * Tras esto, al reconectar se pedirá QR o código de vinculación de nuevo.
   */
  async destroySession(channelId: string): Promise<void> {
    const entry = this.registry.get(channelId);

    this.clearHeartbeatInterval(channelId);
    this.clearReconnectTimeout(channelId);
    this.reconnectAttempts.delete(channelId);

    if (entry) {
      try {
        entry.socket.ev.removeAllListeners('connection.update');
        entry.socket.ev.removeAllListeners('creds.update');
      } catch {
        // ignore
      }
      try {
        await entry.socket.logout();
      } catch {
        // ignore
      }
      try {
        entry.socket.end(undefined);
      } catch {
        // ignore
      }
      this.registry.delete(channelId);
    }

    await this.authStateRepo.delete({ channelId }).catch(() => {});
  }

  /**
   * Solicita un código de vinculación (pairing code) para conectar sin QR.
   * El usuario introduce el número en WhatsApp > Dispositivos vinculados > Vincular con número.
   */
  async requestPairingCode(channelId: string, phoneNumber: string): Promise<string> {
    const entry = this.registry.get(channelId);
    if (!entry?.socket) {
      throw new ServiceUnavailableException(
        'Canal no disponible o no está en estado de conexión. Crea el canal y espera a que esté listo para QR o código.',
      );
    }
    const digits = phoneNumber.replace(/\D/g, '');
    if (digits.length < 10) {
      throw new BadRequestException(
        'El número debe tener al menos 10 dígitos (con código de país)',
      );
    }
    const code = await entry.socket.requestPairingCode(digits);
    this.eventEmitter.emit(CHANNEL_PAIRING_CODE_EVENT, {
      channelId,
      companyId: entry.companyId,
      pairingCode: code,
    });
    return code;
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
    if (this.reconnectingChannels.has(channelId)) {
      this.logger.debug(`Reconexión ya en curso para canal ${channelId}, omitiendo duplicado`);
      return;
    }
    this.reconnectingChannels.add(channelId);
    this.clearReconnectTimeout(channelId);

    try {
      const entry = this.registry.get(channelId);
      if (entry) {
        try {
          entry.socket.ev.removeAllListeners('connection.update');
          entry.socket.ev.removeAllListeners('creds.update');
          entry.socket.end(undefined);
        } catch {
          // ignore
        }
        this.registry.delete(channelId);
      }
      await this.clearAppStateSyncKeys(channelId);
      await this.initSession(channelId, companyId);
    } finally {
      this.reconnectingChannels.delete(channelId);
    }
  }

  /**
   * Borra las claves de app-state-sync del canal para forzar un resync completo tras reconexión.
   * Mitiga "bad decrypt" en regular_low y estado de sesión inconsistente (p. ej. "No session record").
   */
  private async clearAppStateSyncKeys(channelId: string): Promise<void> {
    try {
      await this.authStateRepo
        .createQueryBuilder()
        .delete()
        .from(ChannelAuthState)
        .where('channelId = :channelId', { channelId })
        .andWhere('key LIKE :pattern', { pattern: 'app-state-sync-%' })
        .execute();
      this.logger.debug(`App-state-sync keys cleared for channel ${channelId} before reconnect`);
    } catch (err) {
      this.logger.warn(err, `Could not clear app-state-sync keys for channel ${channelId}`);
    }
  }
}
