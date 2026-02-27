import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/domain/entities/channel.entity';
import { NotificationJob } from '../notifications/domain/entities/notification-job.entity';
import { ContingencyController } from './contingency.controller';
import { ContingencyService } from './application/use-cases/contingency.service';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, NotificationJob])],
  controllers: [ContingencyController],
  providers: [ContingencyService],
  exports: [ContingencyService],
})
export class ContingencyModule {}
