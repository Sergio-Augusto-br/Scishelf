import { apiBaseUrl, requestJson } from './client';

export const documentTypeLabels = {
  journal_article: 'Artigo de periódico',
  conference_paper: 'Artigo de conferência',
  thesis: 'Tese',
  dissertation: 'Dissertação',
  undergraduate_thesis: 'Trabalho de conclusão de curso',
  technical_report: 'Relatório técnico',
  experimental_protocol: 'Protocolo experimental',
} as const;

export type DocumentType = keyof typeof documentTypeLabels;

export interface ValidationIssue {
  code: string;
  field: string;
  message: string;
}

export type AuthorEntity = 'person' | 'organization';

export interface AuthorInput {
  authorId?: string;
  name: string;
  entityType: AuthorEntity;
}

export interface AuthorIdentity {
  id: string;
  canonicalName: string;
  entityType: AuthorEntity;
}

export interface AuthorReference {
  authorId: string | null;
  nameSnapshot: string;
  entityType?: AuthorEntity;
}

export interface ScientificDocument {
  id: string;
  schemaVersion: number;
  revision: number;
  documentType: DocumentType;
  title?: string;
  authors: AuthorReference[];
  year?: number;
  yearSource?: 'explicit' | 'protocol_date';
  metadata: Record<string, unknown>;
  normalizedDoi?: string;
  storageStatus:
    'pending' | 'ready' | 'unavailable' | 'cleanup_pending' | 'removed';
  fileId?: string;
  contentHash?: string;
  fileOperation?: {
    correlationId: string;
    attempts: number;
    errorCode?: string;
    manualReviewAt?: string;
  };
  wasApproved?: boolean;
  deletedAt: string | null;
  validatedAt?: string;
  review?: { revision: number; reviewedAt: string; evidence?: string };
  extraction: {
    metadataStatus: ExtractionState;
    referencesStatus: ExtractionState;
    source?: string;
    processedAt?: string;
    metadataErrorCode?: string;
    referencesErrorCode?: string;
    suggestions?: ExtractionSuggestions;
  };
  validationStatus: 'quarantine' | 'approved';
  visibility: 'restricted' | 'public' | 'removed';
  validationIssues: ValidationIssue[];
  createdAt: string;
  updatedAt: string;
}

type ExtractionState = 'pending' | 'completed' | 'partial' | 'failed';

export interface ExtractionSuggestions {
  title?: string;
  authorNames?: string[];
  year?: number;
  metadata?: Record<string, unknown>;
}

export interface DocumentPage {
  items: ScientificDocument[];
  page: number;
  limit: number;
  total: number;
}

export interface CreateDocumentPayload {
  documentType: DocumentType;
  title?: string;
  authors: AuthorInput[];
  year?: number;
  metadata: Record<string, unknown>;
}

export interface CreateDocumentResponse {
  id: string;
  validationStatus: 'quarantine';
  visibility: 'restricted';
  validationIssues: ValidationIssue[];
}

export function listCatalog(
  options: DocumentSearch,
  signal?: AbortSignal,
): Promise<DocumentPage> {
  return requestJson<DocumentPage>('/search/documents?' + listQuery(options), {
    signal,
  });
}

export function listQuarantine(
  options: DocumentSearch,
  signal?: AbortSignal,
): Promise<DocumentPage> {
  return requestJson<DocumentPage>(
    '/documents/quarantine?' + listQuery(options),
    {
      signal,
    },
  );
}

export const searchMetadataLabels = {
  journal: 'Periódico',
  conference: 'Conferência',
  institution: 'Instituição',
  program: 'Programa',
  course: 'Curso',
  organization: 'Organização emissora',
  reportNumber: 'Número do relatório',
  version: 'Versão',
} as const;

type SearchMetadataKey = keyof typeof searchMetadataLabels;

export interface DocumentSearch extends Partial<
  Record<SearchMetadataKey, string>
> {
  page: number;
  q: string;
  documentType?: DocumentType;
  doi?: string;
  year?: string;
  authorId?: string;
}

function listQuery(options: DocumentSearch): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value) query.set(key, String(value));
  }
  return query.toString();
}

export function getDocument(
  id: string,
  signal?: AbortSignal,
): Promise<ScientificDocument> {
  return requestJson<ScientificDocument>(
    `/documents/${encodeURIComponent(id)}`,
    {
      signal,
    },
  );
}

export function createDocument(
  payload: CreateDocumentPayload,
): Promise<CreateDocumentResponse> {
  return requestJson<CreateDocumentResponse>('/documents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function findAuthors(name: string, page: number, signal?: AbortSignal) {
  return requestJson<{ items: AuthorIdentity[]; hasNext: boolean }>(
    '/authors?' + new URLSearchParams({ name, page: String(page) }).toString(),
    { signal },
  );
}

export function getAuthor(id: string) {
  return requestJson<AuthorIdentity>(`/authors/${encodeURIComponent(id)}`);
}

export function updateDocument(
  id: string,
  payload: {
    revision: number;
    title: string | null;
    authors: AuthorInput[];
    year: number | null;
    metadata: Record<string, unknown>;
    clearMetadata: string[];
  },
) {
  return requestJson<ScientificDocument>(
    `/documents/${encodeURIComponent(id)}/metadata`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
}

export function approveDocument(
  id: string,
  revision: number,
  doiEvidence?: string,
) {
  return requestJson<ScientificDocument>(
    `/documents/${encodeURIComponent(id)}/approval`,
    {
      method: 'POST',
      body: JSON.stringify({ revision, reviewed: true, doiEvidence }),
    },
  );
}

export function uploadPdf(id: string, file: File) {
  const body = new FormData();
  body.set('file', file);
  return requestJson<ScientificDocument>(
    `/documents/${encodeURIComponent(id)}/file`,
    { method: 'POST', body },
  );
}

export function pdfUrl(id: string, download = false) {
  return `${apiBaseUrl}/documents/${encodeURIComponent(id)}/file${download ? '?download=1' : ''}`;
}

export function deleteDocument(id: string) {
  return requestJson<null>(`/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function getHistoricalDocument(id: string, signal?: AbortSignal) {
  return requestJson<ScientificDocument>(
    `/documents/${encodeURIComponent(id)}/history`,
    { signal },
  );
}

export function retryFile(id: string) {
  return requestJson<null>(
    `/documents/${encodeURIComponent(id)}/file/recovery`,
    { method: 'POST' },
  );
}

export function retryExtraction(id: string) {
  return requestJson<null>(`/documents/${encodeURIComponent(id)}/extraction`, {
    method: 'POST',
  });
}
