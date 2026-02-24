import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Channel } from './channel.entity';

@Entity('channel_auth_state')
export class ChannelAuthState {
  @PrimaryColumn('uuid')
  channelId: string;

  @PrimaryColumn({ type: 'varchar', length: 255 })
  key: string;

  @Column('jsonb')
  value: Record<string, unknown>;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Channel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'channelId' })
  channel: Channel;
}
