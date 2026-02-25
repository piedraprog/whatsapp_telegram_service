import type { WASocket } from '@whiskeysockets/baileys';
import type { ChannelStatus } from '../../database/enums/channel-status.enum';

export interface ChannelEntry {
  socket: WASocket;
  status: ChannelStatus;
  heartbeatAt: Date;
  companyId: string;
  channelId: string;
}
