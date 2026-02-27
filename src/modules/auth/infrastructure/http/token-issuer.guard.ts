import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const HEADER_TOKEN_ISSUER = 'x-token-issuer-key';

/**
 * Guard para la ruta POST /auth (emisión de tokens).
 * Solo quien envíe el secreto TOKEN_ISSUER_SECRET en el header X-Token-Issuer-Key
 * puede solicitar un token JWT por proyecto. Así solo tú (o los backends que tú autorices)
 * pueden generar tokens; el resto de la API se usa con el Bearer token ya emitido.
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

    const provided = request.headers[HEADER_TOKEN_ISSUER.toLowerCase()];

    if (!provided || provided !== secret) {
      throw new UnauthorizedException(
        'Missing or invalid X-Token-Issuer-Key. Only the service owner can request project tokens.',
      );
    }
    return true;
  }
}
