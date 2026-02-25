import { parsePhoneNumberWithError, isValidPhoneNumber, type CountryCode } from 'libphonenumber-js';
import { BadRequestException } from '@nestjs/common';

const DIGITS_ONLY_LENGTH_MIN = 10;
const DIGITS_ONLY_LENGTH_MAX = 15;

/**
 * Normaliza un número de teléfono a formato E.164 sin el prefijo `+`.
 * Si libphonenumber no lo reconoce pero son solo dígitos con código de país (10–15),
 * se acepta igual para WhatsApp (p. ej. +58424178063).
 */
export function normalizePhone(raw: string, defaultCountry: CountryCode = 'VE'): string {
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
