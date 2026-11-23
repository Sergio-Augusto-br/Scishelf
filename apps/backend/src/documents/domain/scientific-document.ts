import { ObjectId } from 'mongodb';
import { AuthorEntityType } from '../../authors/domain/author.js';

export enum DocumentType {
  JournalArticle = 'journal_article',
  ConferencePaper = 'conference_paper',
  Thesis = 'thesis',
  Dissertation = 'dissertation',
  UndergraduateThesis = 'undergraduate_thesis',
  TechnicalReport = 'technical_report',
  ExperimentalProtocol = 'experimental_protocol',
}

export enum Degree {
  Doctorate = 'doctorate',
  Masters = 'masters',
}

export interface AuthorSnapshot {
  authorId: ObjectId | null;
  nameSnapshot: string;
  entityType?: AuthorEntityType;
}

export interface AdvisorMetadata {
  name: string;
}

export interface DocumentMetadata {
  doi?: string;
  keywords?: string[];
  journal?: string;
  issn?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  conference?: string;
  proceedings?: string;
  isbn?: string;
  location?: string;
  institution?: string;
  program?: string;
  degree?: Degree;
  advisor?: AdvisorMetadata;
  course?: string;
  organization?: string;
  reportNumber?: string;
  version?: string;
  laboratory?: string;
  protocolDate?: Date;
  institutionalId?: string;
  protocolId?: string;
  equipment?: string[];
  variables?: string[];
}

export const documentMetadataKeys = [
  'doi',
  'keywords',
  'journal',
  'issn',
  'volume',
  'issue',
  'pages',
  'conference',
  'proceedings',
  'isbn',
  'location',
  'institution',
  'program',
  'degree',
  'advisor',
  'course',
  'organization',
  'reportNumber',
  'version',
  'laboratory',
  'protocolDate',
  'institutionalId',
  'protocolId',
  'equipment',
  'variables',
] as const satisfies readonly (keyof DocumentMetadata)[];

export const catalogVisibility = {
  validationStatus: 'approved',
  visibility: 'public',
  deletedAt: null,
} as const;

export interface ValidationIssue {
  code: string;
  field: string;
  message: string;
}

export interface DoiValidation {
  syntaxStatus: 'missing' | 'valid' | 'invalid';
  registryStatus: 'not_checked' | 'confirmed' | 'not_found' | 'unavailable';
  checkedAt?: Date;
  reviewedAt?: Date;
  evidence?: string;
}

export interface ExtractionStatus {
  metadataStatus: 'pending' | 'completed' | 'partial' | 'failed';
  referencesStatus: 'pending' | 'completed' | 'partial' | 'failed';
  processedAt?: Date;
  errorCode?: string;
  metadataErrorCode?: string;
  referencesErrorCode?: string;
  source?: 'poppler';
  suggestions?: {
    title?: string;
    authorNames?: string[];
    year?: number;
    metadata?: DocumentMetadata;
  };
}

export interface ScientificDocument {
  _id: ObjectId;
  schemaVersion: 1;
  revision?: number;
  folderRevision?: number;
  citationRevision?: number;
  yearSource?: 'explicit' | 'protocol_date';
  review?: { reviewedAt: Date; revision: number; evidence?: string };
  wasApproved?: boolean;
  documentType: DocumentType;
  title?: string;
  authors: AuthorSnapshot[];
  year?: number;
  metadata: DocumentMetadata;
  normalizedDoi?: string;
  contentHash?: string;
  fileId?: ObjectId;
  storageStatus:
    'pending' | 'ready' | 'unavailable' | 'cleanup_pending' | 'removed';
  fileOperation?: {
    correlationId: string;
    startedAt: Date;
    nextAttemptAt: Date;
    attempts: number;
    lastAttemptAt?: Date;
    errorCode?: string;
    manualReviewAt?: Date;
  };
  cleanupError?: string;
  validationStatus: 'quarantine' | 'approved';
  visibility: 'restricted' | 'public' | 'removed';
  validationIssues: ValidationIssue[];
  validatedAt?: Date;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  doiValidation: DoiValidation;
  extraction: ExtractionStatus;
}

export type BibliographicDraft = Pick<
  ScientificDocument,
  'documentType' | 'title' | 'authors' | 'year' | 'metadata'
>;
