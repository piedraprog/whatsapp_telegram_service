import { Body, Controller, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Public } from './public.decorator';
import { TokenIssuerGuard } from './token-issuer.guard';
import { AuthTokenDto } from './dto/auth-token.dto';

/**
 * Emisión de token por proyecto/backend (un token por consumidor: rifaexpress-backend, seltly-backend, etc.).
 * El backend guarda el token en su env y lo envía como Authorization: Bearer en todas las peticiones;
 * no se genera por canal ni por acción. La ruta está protegida: solo quien envíe el secreto
 * TOKEN_ISSUER_SECRET en el header X-Token-Issuer-Key puede pedir un token.
 */
@Controller('auth')
@Public()
@UseGuards(TokenIssuerGuard)
export class AuthController {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  @Post()
  getToken(@Body() body: AuthTokenDto) {
    const jwtSecret = this.configService.get<string>('auth.jwtSecret');
    if (!jwtSecret) {
      throw new UnauthorizedException('Token generation is not configured (JWT_SECRET missing)');
    }

    const { projectName, companyId } = body;
    const payload = { projectName, sub: companyId };

    const apiKey = this.jwtService.sign(payload, {
      algorithm: 'HS384',
    });

    return {
      success: true,
      message:
        'Un token por proyecto. Guárdalo en tu backend (env) y envíalo como Authorization: Bearer <token> en todas las peticiones a este servicio.',
      data: apiKey,
    };
  }
}
