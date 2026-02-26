import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../database/entities/channel.entity';
import { NotificationJob } from '../database/entities/notification-job.entity';
import { ContingencyController } from './contingency.controller';
import { ContingencyService } from './contingency.service';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, NotificationJob])],
  controllers: [ContingencyController],
  providers: [ContingencyService],
  exports: [ContingencyService],
})
export class ContingencyModule {}
