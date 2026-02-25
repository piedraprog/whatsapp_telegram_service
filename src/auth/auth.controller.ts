import { Body, Controller, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Public } from './public.decorator';
import { AuthTokenDto } from './dto/auth-token.dto';

/**
 * Genera un token JWT para que el backend consumidor lo guarde en su env
 * y lo envíe en cada petición (Authorization: Bearer). El servicio no almacena
 * el token; solo lo firma aquí y lo verifica en el guard.
 */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post()
  getToken(@Body() body: AuthTokenDto) {
    const jwtSecret = this.configService.get<string>('auth.jwtSecret');
    if (!jwtSecret) {
      throw new UnauthorizedException('Token generation is not configured (JWT_SECRET missing)');
    }

    const { projectName } = body;
    const payload = { projectName, sub: projectName };

    const apiKey = this.jwtService.sign(payload, {
      algorithm: 'HS384',
    });

    return {
      success: true,
      message:
        'Api key generada correctamente. Guárdala en tu backend y envíala como Authorization: Bearer <token> en cada petición.',
      data: apiKey,
    };
  }
}
