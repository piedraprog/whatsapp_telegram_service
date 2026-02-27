import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ApiKeyGuard } from './infrastructure/http/api-key.guard';
import { AuthController } from './infrastructure/http/auth.controller';
import { TokenIssuerGuard } from './infrastructure/http/token-issuer.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => {
        const secret =
          config.get<string>('auth.jwtSecret') ??
          (process.env.NODE_ENV !== 'production' ? 'dev-secret-min-32-chars-required' : undefined);
        return {
          secret: secret ?? 'placeholder',
          signOptions: { algorithm: 'HS384' as const },
        };
      },
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [ApiKeyGuard, TokenIssuerGuard],
  exports: [ApiKeyGuard, JwtModule],
})
export class AuthModule {}
