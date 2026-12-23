import { timingSafeEqual } from 'crypto';
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const HEADER_TOKEN_ISSUER = 'x-token-issuer-key';

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Guard para la ruta POST /auth (emisión de tokens).
 * Compara X-Token-Issuer-Key con TOKEN_ISSUER_SECRET en tiempo constante (timingSafeEqual).
 */
@Injectable()
export class TokenIssuerGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const secret = this.configService.get<string>('auth.tokenIssuerSecret');
    if (!secret) {
      throw new UnauthorizedException('Token issuer is not configured');
    }

    const rawProvided = request.headers[HEADER_TOKEN_ISSUER.toLowerCase()];
    const provided = Array.isArray(rawProvided) ? rawProvided[0] : rawProvided;

    if (!provided || typeof provided !== 'string' || !safeEquals(provided, secret)) {
      throw new UnauthorizedException(
        'Missing or invalid X-Token-Issuer-Key. Only the service owner can request project tokens.',
      );
    }
    return true;
  }
}
