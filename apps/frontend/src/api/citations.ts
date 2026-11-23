import { requestJson } from './client';

export interface CitationSnapshot {
  rawReference?: string;
  title?: string;
  doi?: string;
  authors?: string[];
}

export interface CitationCandidate {
  id: string;
  snapshot: CitationSnapshot;
  origin: 'manual' | 'extracted';
  status: 'pending' | 'confirmed' | 'rejected';
  decidedAt?: string;
  updatedAt: string;
}

export interface Citation {
  id: string;
  snapshot: CitationSnapshot;
  origin: 'manual' | 'extracted';
  citedDocumentId: string | null;
  confirmedAt: string;
  resolution?: { evidence: string; reviewedAt: string };
}

interface CitationPage {
  candidates: CitationCandidate[];
  citations: Citation[];
  hasNext: boolean;
}

interface Suggestion {
  id: string;
  title?: string;
  year?: number;
  normalizedDoi?: string;
  authors: string[];
  validationStatus: 'approved' | 'quarantine';
}

function path(documentId: string) {
  return `/documents/${encodeURIComponent(documentId)}/citations`;
}

export function listCitations(
  documentId: string,
  page: number,
  signal?: AbortSignal,
) {
  return requestJson<CitationPage>(`${path(documentId)}?page=${page}`, {
    signal,
  });
}

export function saveCandidate(
  documentId: string,
  snapshot: CitationSnapshot,
  id?: string,
) {
  return requestJson<CitationCandidate>(
    `${path(documentId)}/candidates${id ? '/' + encodeURIComponent(id) : ''}`,
    { method: id ? 'PATCH' : 'POST', body: JSON.stringify(snapshot) },
  );
}

export function decideCandidate(
  documentId: string,
  id: string,
  confirmation: boolean,
  updatedAt: string,
) {
  return requestJson<CitationCandidate>(
    `${path(documentId)}/candidates/${encodeURIComponent(id)}/${confirmation ? 'confirmation' : 'rejection'}`,
    { method: 'POST', body: JSON.stringify({ reviewed: true, updatedAt }) },
  );
}

export function findCitationSuggestions(documentId: string, id: string) {
  return requestJson<Suggestion[]>(
    `${path(documentId)}/${encodeURIComponent(id)}/suggestions`,
  );
}

export function resolveCitation(
  documentId: string,
  id: string,
  target: string,
  evidence: string,
) {
  return requestJson<Citation>(
    `${path(documentId)}/${encodeURIComponent(id)}/destination`,
    {
      method: 'PATCH',
      body: JSON.stringify({ documentId: target, evidence }),
    },
  );
}
