import type { CitationSnapshot } from './citations';
import { requestJson } from './client';

export interface NetworkNode {
  id: string;
  title?: string;
  distance: number;
  historical?: boolean;
}

export interface NetworkGraph {
  nodes: NetworkNode[];
  edges: Array<{ from: string; to: string }>;
  terminals: Array<{
    id: string;
    snapshot: CitationSnapshot;
    historicalDocumentId?: string;
  }>;
  truncated: boolean;
  reason?: string;
  lastCompletedDepth: number;
}

export interface Coauthors {
  items: Array<{
    id: string;
    name: string;
    works: { id: string; title?: string }[];
  }>;
  truncated: boolean;
  reason?: string;
}

export function documentNetwork(
  id: string,
  historical: boolean,
  signal?: AbortSignal,
) {
  return requestJson<NetworkGraph>(
    `/search/documents/${encodeURIComponent(id)}/cited-by?historical=${historical}`,
    { signal },
  );
}

export function authorNetwork(
  id: string,
  depth: string,
  historical: boolean,
  signal?: AbortSignal,
) {
  return requestJson<NetworkGraph>(
    `/search/authors/${encodeURIComponent(id)}/cited-by?` +
      new URLSearchParams({ depth, historical: String(historical) }).toString(),
    { signal },
  );
}

export function authorCoauthors(id: string, signal?: AbortSignal) {
  return requestJson<Coauthors>(
    `/search/authors/${encodeURIComponent(id)}/coauthors`,
    { signal },
  );
}
