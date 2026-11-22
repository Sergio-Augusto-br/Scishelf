import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { HealthResponseDto } from './dto/health-response.dto.js';

@Injectable()
export class HealthService {
  constructor(private readonly databaseService: DatabaseService) {}

  async check(): Promise<HealthResponseDto> {
    const timestamp = new Date().toISOString();

    try {
      await this.databaseService.ping();
      return { status: 'ok', api: 'up', database: 'up', timestamp };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        api: 'up',
        database: 'down',
        timestamp,
      });
    }
  }
}
