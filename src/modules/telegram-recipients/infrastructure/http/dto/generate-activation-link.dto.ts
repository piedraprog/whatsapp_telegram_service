import { IsString, MaxLength, IsUUID } from 'class-validator';

export class GenerateActivationLinkDto {
  @IsUUID()
  channelId: string;

  @IsString()
  @MaxLength(50)
  externalId: string;
}
