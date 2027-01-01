import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DbService } from '../db/db.service.js';
import { getEnv } from '../env.js';

@Controller('api/v1/health')
export class HealthController {
  constructor(private readonly db: DbService) {}

  @Get('live')
  live() { return {status:'ok'}; }

  @Get('ready')
  async ready() {
    try { await this.db.checkHealth(); }
    catch { throw new ServiceUnavailableException(); }
    return {status:'ok'};
  }

  @Get()
  async health() {
    try {
      const dbStatus = await this.db.checkHealth();
      const env = getEnv();
      if (env.NODE_ENV === 'production') return {status:'ok',service:'cliniflow-api'};
      return {status:'ok',service:'cliniflow-api',dbRole:dbStatus.role,serverTime:this.db.clock.now().toISOString(),environment:env.NODE_ENV};
    } catch { throw new ServiceUnavailableException(); }
  }
}
