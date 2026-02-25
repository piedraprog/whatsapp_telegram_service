import { parsePhoneNumberWithError, isValidPhoneNumber, type CountryCode } from 'libphonenumber-js';
import { BadRequestException } from '@nestjs/common';

/**
 * Normaliza un número de teléfono a formato E.164 sin el prefijo `+`.
 * @param raw - Número en cualquier formato (ej. 11-1234-5678, +54 9 11 1234-5678)
 * @param defaultCountry - Código de país por defecto (ej. 'AR' para Argentina)
 * @returns Número en E.164 sin '+' (ej. '5491112345678')
 */
export function normalizePhone(raw: string, defaultCountry: CountryCode = 'VE'): string {
  if (!isValidPhoneNumber(raw, defaultCountry)) {
    throw new BadRequestException(`Número de teléfono inválido: ${raw}`);
  }
  const parsed = parsePhoneNumberWithError(raw, defaultCountry);
  return parsed.format('E.164').replace('+', '');
}
