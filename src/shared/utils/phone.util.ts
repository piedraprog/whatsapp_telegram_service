import { parsePhoneNumberWithError, isValidPhoneNumber, type CountryCode } from 'libphonenumber-js';
import { BadRequestException } from '@nestjs/common';

const DIGITS_ONLY_LENGTH_MIN = 10;
const DIGITS_ONLY_LENGTH_MAX = 15;

export function getDefaultPhoneCountry(): CountryCode {
  const envCountry = (process.env.DEFAULT_PHONE_COUNTRY || 'VE').trim().toUpperCase();
  return (envCountry.length === 2 ? envCountry : 'VE') as CountryCode;
}

/**
 * Normaliza un número de teléfono a formato E.164 sin el prefijo `+`.
 * Usa DEFAULT_PHONE_COUNTRY (por defecto VE; configurable por instancia dedicada, ej. EC).
 */
export function normalizePhone(
  raw: string,
  defaultCountry: CountryCode = getDefaultPhoneCountry(),
): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new BadRequestException('Número de teléfono vacío');
  }
  if (isValidPhoneNumber(trimmed, defaultCountry)) {
    const parsed = parsePhoneNumberWithError(trimmed, defaultCountry);
    return parsed.format('E.164').replace('+', '');
  }
  const digits = trimmed.replace(/\D/g, '');
  if (
    digits.length >= DIGITS_ONLY_LENGTH_MIN &&
    digits.length <= DIGITS_ONLY_LENGTH_MAX &&
    /^[0-9]+$/.test(digits)
  ) {
    return digits;
  }
  throw new BadRequestException(`Número de teléfono inválido: ${raw}`);
}
