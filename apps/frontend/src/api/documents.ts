import { requestJson } from './client';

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

export interface AuthorReference {
  authorId: string | null;
  nameSnapshot: string;
}

export interface ScientificDocument {
  id: string;
  schemaVersion: number;
  documentType: DocumentType;
  title?: string;
  authors: AuthorReference[];
  year?: number;
  metadata: Record<string, unknown>;
  normalizedDoi?: string;
  storageStatus: string;
  validationStatus: 'quarantine' | 'approved';
  visibility: 'restricted' | 'public' | 'removed';
  validationIssues: ValidationIssue[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentPage {
  items: ScientificDocument[];
  page: number;
  limit: number;
  total: number;
}

export interface CreateDocumentPayload {
  documentType: DocumentType;
  title: string;
  authors: Array<{
    name: string;
    entityType: 'person' | 'organization';
  }>;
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
  options: { page: number; q: string },
  signal?: AbortSignal,
): Promise<DocumentPage> {
  return requestJson<DocumentPage>('/documents?' + listQuery(options), {
    signal,
  });
}

export function listQuarantine(
  options: { page: number; q: string },
  signal?: AbortSignal,
): Promise<DocumentPage> {
  return requestJson<DocumentPage>(
    '/documents/quarantine?' + listQuery(options),
    {
      signal,
    },
  );
}

function listQuery(options: { page: number; q: string }): string {
  return new URLSearchParams({
    page: String(options.page),
    limit: '20',
    ...(options.q ? { q: options.q } : {}),
  }).toString();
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
