import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateChannelDto {
  /** UUID de la empresa/tenant dueña de este canal. Gestionado por el backend que usa el servicio. */
  @IsUUID('4', { message: 'companyId debe ser un UUID v4 válido' })
  @IsNotEmpty()
  companyId: string;

  /** Nombre identificador del canal (ej. "Ventas", "Soporte"). Requerido. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  displayName: string;
}
