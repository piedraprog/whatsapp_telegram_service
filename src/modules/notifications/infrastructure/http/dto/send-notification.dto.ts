import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export type ChannelTypeValue = 'whatsapp' | 'telegram';

export class SendNotificationDto {
  @IsUUID()
  channelId: string;

  @IsEnum(['whatsapp', 'telegram'])
  channelType: ChannelTypeValue;

  @IsString()
  @MaxLength(20)
  recipient: string;

  @IsString()
  @MaxLength(4096)
  message: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  customTtlMs?: number;
}
