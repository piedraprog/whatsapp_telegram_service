import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  DeleteDateColumn,
} from 'typeorm';
import { ChannelStatus } from '../../../../shared/enums/channel-status.enum';
import { WarmupStatus } from '../../../../shared/enums/warmup-status.enum';

@Entity('channels')
@Index(['companyId'])
@Index(['status'])
export class Channel {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  companyId: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phoneNumber: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  displayName: string | null;

  @Column({ type: 'varchar', length: 20, default: ChannelStatus.CONNECTING })
  status: string;

  @Column({ type: 'varchar', length: 20, default: WarmupStatus.WARMUP_INITIAL })
  warmupStatus: string;

  @Column({ type: 'timestamp', nullable: true })
  warmupStartedAt: Date | null;

  @Column({ type: 'int', default: 0 })
  dailySentCount: number;

  @Column({ type: 'timestamp', nullable: true })
  dailyResetAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  lastHeartbeatAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date;
}
