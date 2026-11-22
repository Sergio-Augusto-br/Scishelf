import { ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  it('reports that the API and database are available', async () => {
    const databaseService = { ping: vi.fn().mockResolvedValue(undefined) };
    const service = new HealthService(
      databaseService as unknown as DatabaseService,
    );

    await expect(service.check()).resolves.toMatchObject({
      status: 'ok',
      api: 'up',
      database: 'up',
    });
  });

  it('reports database failure without exposing its error', async () => {
    const databaseService = {
      ping: vi.fn().mockRejectedValue(new Error('secret connection detail')),
    };
    const service = new HealthService(
      databaseService as unknown as DatabaseService,
    );

    try {
      await service.check();
      expect.fail('A verificação deveria falhar');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      const response = (error as ServiceUnavailableException).getResponse() as {
        status: string;
        api: string;
        database: string;
        timestamp: string;
      };
      expect(response).toMatchObject({
        status: 'error',
        api: 'up',
        database: 'down',
      });
      expect(typeof response.timestamp).toBe('string');
      expect(JSON.stringify(response)).not.toContain(
        'secret connection detail',
      );
    }
  });
});
