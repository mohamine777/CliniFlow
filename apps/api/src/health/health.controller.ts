import { Controller, Get } from '@nestjs/common';
import { DbService } from '../db/db.service.js';
import { getEnv } from '../env.js';

@Controller('api/v1/health')
export class HealthController {
  constructor(private readonly db: DbService) {}

  @Get()
  async health() {
    const dbStatus = await this.db.checkHealth();
    const env = getEnv();
    return {
      status: 'ok',
      service: 'cliniflow-api',
      dbRole: dbStatus.role,
      serverTime: this.db.clock.now().toISOString(),
      environment: env.NODE_ENV,
    };
  }
}
