import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { ChannelType } from '../../../../shared/enums/channel-type.enum';
import { JobStatus } from '../../../../shared/enums/job-status.enum';
import { Channel } from '../../../channels/domain/entities/channel.entity';

@Entity('notification_jobs')
@Index(['channelId', 'status', 'expiresAt'])
@Index(['companyId'])
@Index(['idempotencyKey'], { unique: true, where: '"idempotencyKey" IS NOT NULL' })
export class NotificationJob {
  @PrimaryColumn('uuid')
  id: string;

  @Column('uuid')
  companyId: string;

  @Column('uuid')
  channelId: string;

  @Column({ type: 'varchar', length: 20, default: ChannelType.WHATSAPP })
  channelType: string;

  @Column({ type: 'varchar', length: 20 })
  recipient: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'varchar', length: 20, default: 'notification' })
  type: string;

  @Column({ type: 'int', default: 5 })
  priority: number;

  @Column({ type: 'varchar', length: 20, default: JobStatus.QUEUED })
  status: string;

  @Column('int')
  ttlMs: number;

  @Column('timestamp')
  expiresAt: Date;

  @CreateDateColumn()
  queuedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  deliveredAt: Date | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  bullJobId: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  idempotencyKey: string | null;

  @ManyToOne(() => Channel)
  @JoinColumn({ name: 'channelId' })
  channel: Channel;
}
