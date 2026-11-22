import { ObjectId } from 'mongodb';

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
}

export interface ExtractionStatus {
  metadataStatus: 'pending' | 'completed' | 'partial' | 'failed';
  referencesStatus: 'pending' | 'completed' | 'partial' | 'failed';
  processedAt?: Date;
  errorCode?: string;
}

export interface ScientificDocument {
  _id: ObjectId;
  schemaVersion: 1;
  documentType: DocumentType;
  title?: string;
  authors: AuthorSnapshot[];
  year?: number;
  metadata: DocumentMetadata;
  normalizedDoi?: string;
  contentHash?: string;
  fileId?: ObjectId;
  storageStatus: 'pending' | 'ready' | 'cleanup_pending' | 'removed';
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
