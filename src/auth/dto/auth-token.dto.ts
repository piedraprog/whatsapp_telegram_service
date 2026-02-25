import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class AuthTokenDto {
  @IsString()
  @IsNotEmpty()
  @IsUUID('4', {
    message: 'projectName debe ser un UUID v4 válido (se usa como companyId en la BD)',
  })
  projectName: string;
}
