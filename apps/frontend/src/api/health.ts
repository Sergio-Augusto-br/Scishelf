import { ApiError, requestJson } from './client';

export interface HealthResponse {
  status: 'ok' | 'error';
  api: 'up';
  database: 'up' | 'down';
  timestamp: string;
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  try {
    return await requestJson<HealthResponse>('/health', { signal });
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 503) {
      throw new Error('A API respondeu, mas o MongoDB está indisponível.', {
        cause: error,
      });
    }
    throw error;
  }
}
