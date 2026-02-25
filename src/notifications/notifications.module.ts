import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../database/entities/channel.entity';
import { NotificationJob } from '../database/entities/notification-job.entity';
import { TelegramChannel } from '../database/entities/telegram-channel.entity';
import { QueueModule } from '../queue/queue.module';
import { TelegramModule } from '../telegram/telegram.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { LogsController } from './logs.controller';
import { NotificationsController } from './notifications.controller';
import { NotificationsProcessorService } from './notifications.processor';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Channel, NotificationJob, TelegramChannel]),
    QueueModule,
    TelegramModule,
    WhatsappModule,
  ],
  controllers: [NotificationsController, LogsController],
  providers: [NotificationsService, NotificationsProcessorService],
  exports: [NotificationsService, NotificationsProcessorService],
})
export class NotificationsModule {}
