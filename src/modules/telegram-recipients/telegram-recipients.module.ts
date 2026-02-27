import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/domain/entities/channel.entity';
import { TelegramChannel } from './domain/entities/telegram-channel.entity';
import { TelegramRecipient } from './domain/entities/telegram-recipient.entity';
import { TelegramChannelService } from './application/use-cases/telegram-channel.service';
import { TelegramController } from './infrastructure/http/telegram.controller';
import { TelegramSendService } from './application/use-cases/telegram-send.service';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, TelegramChannel, TelegramRecipient])],
  controllers: [TelegramController],
  providers: [TelegramChannelService, TelegramSendService],
  exports: [TelegramChannelService, TelegramSendService],
})
export class TelegramRecipientsModule {}
