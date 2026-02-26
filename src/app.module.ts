import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ApiKeyGuard } from './auth/api-key.guard';
import { AuthModule } from './auth/auth.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import configuration from './config/configuration';
import { envValidationSchema } from './config/env.validation';
import { ChannelsModule } from './channels/channels.module';
import { DatabaseModule } from './database/database.module';
import { GatewayModule } from './gateway/gateway.module';
import { NotificationsModule } from './notifications/notifications.module';
import { QueueModule } from './queue/queue.module';
import { HealthModule } from './health/health.module';
import { TelegramModule } from './telegram/telegram.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { ContingencyModule } from './contingency/contingency.module';

const nodeEnv = process.env.NODE_ENV || 'development';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: envValidationSchema,
      // Un solo .env → crea solo ".env" (primer archivo que exista gana).
      // Varios por entorno → .env.{env}.local > .env.{env} > .env
      envFilePath: [`.env.${nodeEnv}.local`, `.env.${nodeEnv}`, '.env'],
    }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    WhatsappModule,
    ChannelsModule,
    GatewayModule,
    QueueModule,
    TelegramModule,
    NotificationsModule,
    ContingencyModule,
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ApiKeyGuard }, AppService],
})
export class AppModule {}
