import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../database/entities/channel.entity';
import { TelegramChannel } from '../database/entities/telegram-channel.entity';
import { TelegramRecipient } from '../database/entities/telegram-recipient.entity';
import { TelegramChannelService } from './telegram-channel.service';
import { TelegramController } from './telegram.controller';
import { TelegramSendService } from './telegram-send.service';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, TelegramChannel, TelegramRecipient])],
  controllers: [TelegramController],
  providers: [TelegramChannelService, TelegramSendService],
  exports: [TelegramChannelService, TelegramSendService],
})
export class TelegramModule {}
