import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

export class AuthTokenDto {
  /** Nombre del proyecto/backend (ej. rifaexpress-backend, seltly-backend). Solo identificador legible. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  projectName: string;

  /** UUID de la empresa/tenant. Se usa como companyId en canales, notificaciones y multitenancy. Debe ser UUID v4. */
  @IsString()
  @IsNotEmpty()
  @IsUUID('4', {
    message: 'companyId debe ser un UUID v4 válido (id de la empresa/tenant)',
  })
  companyId: string;
}
