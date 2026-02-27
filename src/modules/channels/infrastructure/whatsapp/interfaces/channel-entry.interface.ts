import type { WASocket } from '@whiskeysockets/baileys';
import type { ChannelStatus } from '../../../../../shared/enums/channel-status.enum';

export interface ChannelEntry {
  socket: WASocket;
  status: ChannelStatus;
  heartbeatAt: Date;
  companyId: string;
  channelId: string;
  /** QR actual (si status es QR_PENDING); el frontend lo obtiene por GET /channels/:id/qr */
  qr?: string;
  qrExpiresAt?: Date;
}
