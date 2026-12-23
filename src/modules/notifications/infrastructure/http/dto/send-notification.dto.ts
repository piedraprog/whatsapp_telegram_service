import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class SendNotificationDto {
  @IsUUID()
  companyId: string;

  @IsUUID()
  channelId: string;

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

  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;
}
