export class ChannelStatusDto {
  channelId: string;
  status: string;
  phoneNumber: string | null;
  warmupStatus: string;
  dailySentCount: number;
  lastHeartbeatAt: Date | null;
}
