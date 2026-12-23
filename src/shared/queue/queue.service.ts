import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import IORedis from 'ioredis';
import { Queue, type ConnectionOptions, type Job, type JobsOptions } from 'bullmq';

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly queues = new Map<string, Queue>();
  private connection: IORedis | null = null;

  constructor(private readonly configService: ConfigService) {}

  getConnectionOptions(): ConnectionOptions {
    const host = this.configService.get<string>('redis.host') ?? 'localhost';
    const port = this.configService.get<number>('redis.port') ?? 6379;
    const password = this.configService.get<string>('redis.password');
    return {
      host,
      port,
      password: password || undefined,
      maxRetriesPerRequest: null,
    };
  }

  getConnection(): IORedis {
    if (!this.connection) {
      const opts = this.getConnectionOptions() as {
        host: string;
        port: number;
        password?: string;
      };
      this.connection = new IORedis({
        host: opts.host,
        port: opts.port,
        password: opts.password,
        maxRetriesPerRequest: null,
      });
      this.connection.on('error', (err) => {
        this.logger.error(`Redis connection error: ${err.message}`);
      });
    }
    return this.connection;
  }

  async pingRedis(timeoutMs = 2000): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const pong = await Promise.race([
        this.getConnection().ping(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Redis ping timeout')), timeoutMs);
        }),
      ]);
      return pong === 'PONG';
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  getOrCreateQueue(channelId: string): Queue {
    const existing = this.queues.get(channelId);
    if (existing) return existing;

    const queue = new Queue(`notifications-${channelId}`, {
      connection: this.getConnectionOptions(),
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
