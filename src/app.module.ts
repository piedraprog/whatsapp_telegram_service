import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import configuration from './shared/config/configuration';
import { envValidationSchema } from './shared/config/env.validation';
import { DatabaseModule } from './shared/database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { ApiKeyGuard } from './modules/auth/infrastructure/http/api-key.guard';
import { ChannelsModule } from './modules/channels/channels.module';
import { TelegramRecipientsModule } from './modules/telegram-recipients/telegram-recipients.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ContingencyModule } from './modules/contingency/contingency.module';
import { HealthModule } from './modules/health/health.module';

const nodeEnv = process.env.NODE_ENV || 'development';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: envValidationSchema,
      envFilePath: [`.env.${nodeEnv}.local`, `.env.${nodeEnv}`, '.env'],
    }),
    DatabaseModule,
    AuthModule,
    ChannelsModule,
    TelegramRecipientsModule,
    NotificationsModule,
    ContingencyModule,
    HealthModule,
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ApiKeyGuard }, AppService],
})
export class AppModule {}
