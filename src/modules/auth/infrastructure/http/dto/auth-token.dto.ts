import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class AuthTokenDto {
  /** Nombre del proyecto/backend (ej. rifaexpress-backend, seltly-backend). Solo identificador legible. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  projectName: string;
}
