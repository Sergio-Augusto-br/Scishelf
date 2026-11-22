import { requestJson } from './client';

export interface Repository {
  id: string;
  title: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RepositoryPage {
  items: Repository[];
  page: number;
  limit: number;
  total: number;
}

export function listRepositories(
  options: { page: number; q: string },
  signal?: AbortSignal,
): Promise<RepositoryPage> {
  const query = new URLSearchParams({
    page: String(options.page),
    limit: '20',
    ...(options.q ? { q: options.q } : {}),
  });
  return requestJson<RepositoryPage>('/folders?' + query.toString(), {
    signal,
  });
}

export function createRepository(payload: {
  title: string;
  description?: string;
}): Promise<Repository> {
  return requestJson<Repository>('/folders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
