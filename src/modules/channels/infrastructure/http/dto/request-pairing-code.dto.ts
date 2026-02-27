import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Número de teléfono para solicitar el código de vinculación (pairing code).
 * Con código de país, sin espacios ni guiones. Ej: 584125501208 o +584125501208
 */
export class RequestPairingCodeDto {
  @IsString()
  @MinLength(10, { message: 'El número debe tener al menos 10 dígitos' })
  @MaxLength(16, { message: 'El número no puede exceder 16 caracteres' })
  @Matches(/^\+?[0-9]+$/, {
    message: 'Solo dígitos y opcionalmente + al inicio (ej: 584125501208)',
  })
  phoneNumber: string;
}
