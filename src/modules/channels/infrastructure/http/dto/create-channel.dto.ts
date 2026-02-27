import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateChannelDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;
}
