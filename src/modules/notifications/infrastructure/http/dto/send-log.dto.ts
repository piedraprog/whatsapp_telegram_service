import { IsEnum, IsOptional, IsString, IsObject, MaxLength, IsUUID } from 'class-validator';

export enum LogLevel {
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR',
  DEBUG = 'DEBUG',
}

export class SendLogDto {
  @IsUUID()
  companyId: string;

  @IsUUID()
  channelId: string;

  @IsString()
  @MaxLength(20)
  recipient: string;

  @IsEnum(LogLevel)
  level: LogLevel;

  @IsString()
  @MaxLength(2048)
  message: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  timestamp?: string;
}
