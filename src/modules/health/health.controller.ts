import { Controller, Get, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Public } from '../auth/infrastructure/http/public.decorator';
import { QueueService } from '../../shared/queue/queue.service';

@Controller('health')
export class HealthController {
  constructor(
    @Optional() private readonly dataSource?: DataSource,
    @Optional() private readonly queueService?: QueueService,
  ) {}

  @Public()
  @Get()
  async check() {
    let postgres: 'ok' | 'error' = 'ok';
    let redis: 'ok' | 'error' = 'ok';

    if (this.dataSource) {
      try {
        await this.dataSource.query('SELECT 1');
      } catch {
        postgres = 'error';
      }
    }

    if (this.queueService) {
      const ok = await this.queueService.pingRedis();
      if (!ok) redis = 'error';
    }

    const payload = {
      status: postgres === 'ok' && redis === 'ok' ? 'ok' : 'degraded',
      dependencies: { postgres, redis },
      timestamp: new Date().toISOString(),
    };

    if (payload.status !== 'ok') {
      throw new ServiceUnavailableException(payload);
    }
    return payload;
  }
}
