import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PUBLIC_KEY } from './public.decorator';

/**
 * Guard que verifica el JWT en Authorization: Bearer.
 * El token lo obtiene el backend en POST /auth (el servicio lo genera); el backend
 * lo guarda en su env y lo envía en cada petición. El servicio no almacena tokens
 * ni lista de keys; solo verifica la firma con JWT_SECRET.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly configService: ConfigService,
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Bearer token required');
    }

    const token = authHeader.slice(7);
    const jwtSecret = this.configService.get<string>('auth.jwtSecret');
    if (!jwtSecret) {
      throw new UnauthorizedException('JWT not configured');
    }

    try {
      const payload = this.jwtService.verify<{
        sub?: string;
        projectName?: string;
      }>(token, {
        algorithms: ['HS384'],
      });
      request.jwtPayload = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
