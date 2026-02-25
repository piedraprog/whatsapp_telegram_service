import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../database/entities/channel.entity';
import { ChannelAuthState } from '../database/entities/channel-auth-state.entity';
import { QueueModule } from '../queue/queue.module';
import { BaileysSessionService } from './baileys-session.service';
import { ChannelRegistry } from './channel-registry.service';
import { HeartbeatService } from './heartbeat.service';
import { RateLimiterService } from './rate-limiter.service';
import { WarmupService } from './warmup.service';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, ChannelAuthState]), QueueModule],
  providers: [
    ChannelRegistry,
    BaileysSessionService,
    WarmupService,
    RateLimiterService,
    HeartbeatService,
  ],
  exports: [
    ChannelRegistry,
    BaileysSessionService,
    WarmupService,
    RateLimiterService,
    HeartbeatService,
  ],
})
export class WhatsappModule {}
