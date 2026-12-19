import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import IORedis from 'ioredis';
import { Queue, type Job, type JobsOptions } from 'bullmq';

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly queues = new Map<string, Queue>();
  private connection: IORedis | null = null;

  constructor(private readonly configService: ConfigService) {}

  getConnection(): IORedis {
    if (!this.connection) {
      const host = this.configService.get<string>('redis.host');
      const port = this.configService.get<number>('redis.port');
      const password = this.configService.get<string>('redis.password');
      this.connection = new IORedis({
        host: host ?? 'localhost',
        port: port ?? 6379,
        password: password || undefined,
        maxRetriesPerRequest: null,
      });
    }
    return this.connection;
  }

  getOrCreateQueue(channelId: string): Queue {
    const existing = this.queues.get(channelId);
    if (existing) return existing;

    const queue = new Queue(`notifications-${channelId}`, {
      connection: this.getConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    });

    this.queues.set(channelId, queue);
    return queue;
  }

  async addJob(channelId: string, data: Record<string, unknown>, opts?: JobsOptions): Promise<Job> {
    const queue = this.getOrCreateQueue(channelId);
    return queue.add('send-notification', data, opts);
  }

  async removeQueue(channelId: string): Promise<void> {
    const queue = this.queues.get(channelId);
    if (queue) {
      await queue.close();
      this.queues.delete(channelId);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(Array.from(this.queues.values()).map((q) => q.close()));
    this.queues.clear();
    if (this.connection) {
      await this.connection.quit();
      this.connection = null;
    }
  }
}
