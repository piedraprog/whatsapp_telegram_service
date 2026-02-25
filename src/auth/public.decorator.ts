import { SetMetadata } from '@nestjs/common';

export const PUBLIC_KEY = 'isPublic';

/**
 * Marca un endpoint como público (no requiere X-API-Key).
 * Usar en /health, webhooks, etc.
 */
export const Public = () => SetMetadata(PUBLIC_KEY, true);
