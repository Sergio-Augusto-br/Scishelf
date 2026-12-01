import { requestJson } from './client';
import type { ScientificDocument } from './documents';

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

export function deleteRepository(id: string): Promise<null> {
  return requestJson<null>(`/folders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export interface FolderContents {
  items: Array<{ id: string; addedAt: string; document: ScientificDocument }>;
  page: number;
  limit: number;
  total: number;
}

export function getRepository(id: string, signal?: AbortSignal) {
  return requestJson<Repository>(`/folders/${encodeURIComponent(id)}`, {
    signal,
  });
}

export function listFolderDocuments(
  id: string,
  options: {
    page: number;
    documentType?: string;
    fromYear?: string;
    toYear?: string;
  },
  signal?: AbortSignal,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options))
    if (value) query.set(key, String(value));
  return requestJson<FolderContents>(
    `/folders/${encodeURIComponent(id)}/documents?${query}`,
    { signal },
  );
}

export function setFolderDocument(
  folderId: string,
  documentId: string,
  linked: boolean,
) {
  return requestJson<null>(
    `/folders/${encodeURIComponent(folderId)}/documents/${encodeURIComponent(documentId)}`,
    {
      method: linked ? 'PUT' : 'DELETE',
    },
  );
}
