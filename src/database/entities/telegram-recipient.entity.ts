import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { TelegramChannel } from './telegram-channel.entity';

@Entity('telegram_recipients')
@Unique(['channelId', 'externalId'])
@Index(['chatId'])
export class TelegramRecipient {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  channelId: string;

  @Column({ type: 'varchar', length: 50 })
  externalId: string;

  @Column({ type: 'bigint', nullable: true })
  chatId: string | null;

  @Column({ type: 'boolean', default: false })
  activated: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  activatedAt: Date | null;

  @ManyToOne(() => TelegramChannel)
  @JoinColumn({ name: 'channelId' })
  telegramChannel: TelegramChannel;
}
