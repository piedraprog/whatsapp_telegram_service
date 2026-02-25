import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsISO8601,
  IsObject,
  IsArray,
} from 'class-validator';
import { LogLevel } from '../enums/log-level.enum';

export class SendLogDto {
  @IsString()
  @IsNotEmpty()
  message: string;

  @IsEnum(LogLevel)
  level: LogLevel;

  @IsOptional()
  @IsISO8601()
  timestamp?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  recipients?: string[];
}
