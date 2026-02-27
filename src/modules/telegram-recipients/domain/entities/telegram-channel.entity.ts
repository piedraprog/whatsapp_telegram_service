import { Column, CreateDateColumn, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { Channel } from '../../../channels/domain/entities/channel.entity';

@Entity('telegram_channels')
export class TelegramChannel {
  @PrimaryColumn('uuid')
  id: string;

  @Column('uuid')
  companyId: string;

  @Column('text')
  botToken: string;

  @Column({ type: 'varchar', length: 100 })
  botUsername: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  displayName: string | null;

  @Column('text')
  secretToken: string;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: string;

  @CreateDateColumn()
  createdAt: Date;

  @OneToOne(() => Channel)
  @JoinColumn({ name: 'id' })
  channel: Channel;
}
