import { IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterTelegramDto {
  @IsString()
  @MinLength(1)
  botToken: string;

  @IsString()
  @MaxLength(100)
  botUsername: string;
}
