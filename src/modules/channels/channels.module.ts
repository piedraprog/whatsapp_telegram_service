import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from './domain/entities/channel.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { TelegramRecipientsModule } from '../telegram-recipients/telegram-recipients.module';
import { WhatsappModule } from './whatsapp.module';
import { ChannelsController } from './infrastructure/http/channels.controller';
import { ChannelsService } from './application/use-cases/channels.service';
import { GatewayModule } from './infrastructure/websocket/gateway.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Channel]),
    WhatsappModule,
    GatewayModule,
    TelegramRecipientsModule,
    forwardRef(() => NotificationsModule),
  ],
  controllers: [ChannelsController],
  providers: [ChannelsService],
  exports: [ChannelsService],
})
export class ChannelsModule {}
