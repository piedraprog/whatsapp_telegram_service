import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { ResponseInterceptor } from './shared/interceptors/response.interceptor';
import { AllExceptionsFilter, dispatchDiscordAlert } from './shared/filters/all-exceptions.filter';

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create(AppModule, {
    // En desarrollo: todos los niveles para entender qué pasa; en producción: solo esenciales
    logger: isProduction ? ['error', 'warn', 'log'] : ['error', 'warn', 'log', 'debug', 'verbose'],
  });
  app.enableShutdownHooks();

  const config = app.get(ConfigService);
  const trustProxy = config.get<boolean>('trustProxy');
  const corsOrigins = config.get<string[]>('corsOrigins') ?? ['*'];

  if (trustProxy) {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Global exception filter & response interceptor
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());

  // CORS
  app.enableCors({
    origin: corsOrigins.includes('*') ? true : corsOrigins,
  });

  process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    console.error('[Process] Unhandled Rejection:', err);
    dispatchDiscordAlert({
      statusCode: 500,
      severity: 'critical',
      method: 'PROCESS',
      url: 'unhandledRejection',
      message: err.message,
      stack: err.stack,
    });
  });

  process.on('uncaughtException', (err) => {
    console.error('[Process] Uncaught Exception:', err);
    dispatchDiscordAlert({
      statusCode: 500,
      severity: 'critical',
      method: 'PROCESS',
      url: 'uncaughtException',
      message: err.message,
      stack: err.stack,
    });
  });

  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
  console.log(`🚀 WhatsApp Notification API running on port ${process.env.PORT ?? 3000}`);
}
bootstrap();
