import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/domain/entities/channel.entity';
import { NotificationJob } from './domain/entities/notification-job.entity';
import { TelegramChannel } from '../telegram-recipients/domain/entities/telegram-channel.entity';
import { QueueModule } from '../../shared/queue/queue.module';
import { TelegramRecipientsModule } from '../telegram-recipients/telegram-recipients.module';
import { WhatsappModule } from '../channels/whatsapp.module';
import { LogsController } from './infrastructure/http/logs.controller';
import { NotificationsController } from './infrastructure/http/notifications.controller';
import { NotificationsProcessorService } from './infrastructure/queue/notifications.processor';
import { NotificationsService } from './application/use-cases/notifications.service';
import { RecipientCooldownService } from './application/services/recipient-cooldown.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Channel, NotificationJob, TelegramChannel]),
    QueueModule,
    TelegramRecipientsModule,
    forwardRef(() => WhatsappModule),
  ],
  controllers: [NotificationsController, LogsController],
  providers: [NotificationsService, NotificationsProcessorService, RecipientCooldownService],
  exports: [NotificationsService, NotificationsProcessorService],
})
export class NotificationsModule {}
