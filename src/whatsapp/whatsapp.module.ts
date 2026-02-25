import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../database/entities/channel.entity';
import { ChannelAuthState } from '../database/entities/channel-auth-state.entity';
import { BaileysSessionService } from './baileys-session.service';
import { ChannelRegistry } from './channel-registry.service';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, ChannelAuthState])],
  providers: [ChannelRegistry, BaileysSessionService],
  exports: [ChannelRegistry, BaileysSessionService],
})
export class WhatsappModule {}
