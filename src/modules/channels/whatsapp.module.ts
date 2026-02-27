import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from './domain/entities/channel.entity';
import { ChannelAuthState } from './domain/entities/channel-auth-state.entity';
import { QueueModule } from '../../shared/queue/queue.module';
import { BaileysSessionService } from './infrastructure/whatsapp/baileys-session.service';
import { ChannelRegistry } from './infrastructure/whatsapp/channel-registry.service';
import { HeartbeatService } from './infrastructure/whatsapp/heartbeat.service';
import { RateLimiterService } from './infrastructure/whatsapp/rate-limiter.service';
import { WarmupService } from './infrastructure/whatsapp/warmup.service';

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
