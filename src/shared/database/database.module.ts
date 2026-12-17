import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../../modules/channels/domain/entities/channel.entity';
import { ChannelAuthState } from '../../modules/channels/domain/entities/channel-auth-state.entity';
import { NotificationJob } from '../../modules/notifications/domain/entities/notification-job.entity';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: (config: ConfigService) => {
        const url = config.get<string>('database.url');

        return {
          type: 'postgres',
          ...(url
            ? { url }
            : {
                host: config.get<string>('database.host'),
                port: config.get<number>('database.port'),
                database: config.get<string>('database.name'),
                username: config.get<string>('database.user'),
                password: config.get<string>('database.password'),
              }),
          entities: [Channel, ChannelAuthState, NotificationJob],
          synchronize:
            process.env.DB_SYNCHRONIZE !== undefined
              ? process.env.DB_SYNCHRONIZE === 'true'
              : process.env.NODE_ENV !== 'production',
        };
      },
      inject: [ConfigService],
    }),
  ],
})
export class DatabaseModule {}
