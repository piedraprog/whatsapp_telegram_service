export interface ChannelQrEvent {
  channelId: string;
  companyId: string;
  qr: string;
  expiresAt: Date;
}

export interface ChannelPairingCodeEvent {
  channelId: string;
  companyId: string;
  pairingCode: string;
}

export interface ChannelStatusEvent {
  channelId: string;
  companyId: string;
  status: string; // CONNECTED | DISCONNECTED | QR_PENDING
  phoneNumber?: string;
}

export interface NotificationDeliveredEvent {
  channelId: string;
  companyId: string;
  jobId: string;
  recipient: string;
  deliveredAt: Date;
}

export type NotificationFailedReason =
  | 'EXPIRED'
  | 'SEND_ERROR'
  | 'CHANNEL_DISCONNECTED'
  | 'RATE_LIMITED';

export interface NotificationFailedEvent {
  channelId: string;
  companyId: string;
  jobId: string;
  recipient: string;
  error: string;
  reason: NotificationFailedReason;
}

export interface ChannelLimitReachedEvent {
  channelId: string;
  companyId: string;
  limitType: 'warmup' | 'meta_policy';
  currentCount: number;
  dailyLimit: number;
  message: string;
}

/** Evento entrante (mensaje recibido, presencia/typing, etc.). Se emite por WS; no se usa cola Redis. */
export interface ChannelIncomingEventPayload {
  channelId: string;
  companyId: string;
  event: string;
  data: unknown;
}
