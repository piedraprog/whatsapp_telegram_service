import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export type ChannelType = 'whatsapp' | 'telegram';

export class CreateChannelDto {
  @IsEnum(['whatsapp', 'telegram'])
  type: ChannelType;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;

  @IsOptional()
  @IsString()
  botToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  botUsername?: string;
}
