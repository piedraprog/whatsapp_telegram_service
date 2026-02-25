import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from './entities/channel.entity';
import { ChannelAuthState } from './entities/channel-auth-state.entity';
import { NotificationJob } from './entities/notification-job.entity';
import { TelegramChannel } from './entities/telegram-channel.entity';
import { TelegramRecipient } from './entities/telegram-recipient.entity';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('database.host'),
        port: config.get<number>('database.port'),
        database: config.get<string>('database.name'),
        username: config.get<string>('database.user'),
        password: config.get<string>('database.password'),
        entities: [Channel, ChannelAuthState, NotificationJob, TelegramChannel, TelegramRecipient],
        synchronize: process.env.NODE_ENV !== 'production',
      }),
      inject: [ConfigService],
    }),
  ],
})
export class DatabaseModule {}
