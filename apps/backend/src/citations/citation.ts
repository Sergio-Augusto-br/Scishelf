import { ObjectId } from 'mongodb';

export interface CitationSnapshot {
  rawReference?: string;
  title?: string;
  doi?: string;
  authors?: string[];
}

export interface CitationCandidate {
  _id: ObjectId;
  citingDocumentId: ObjectId;
  snapshot: CitationSnapshot;
  origin: 'manual' | 'extracted';
  status: 'pending' | 'confirmed' | 'rejected';
  createdAt: Date;
  updatedAt: Date;
  decidedAt?: Date;
  citationId?: ObjectId;
}

export interface Citation {
  _id: ObjectId;
  citingDocumentId: ObjectId;
  citedDocumentId: ObjectId | null;
  snapshot: CitationSnapshot;
  origin: CitationCandidate['origin'];
  confirmedAt: Date;
  updatedAt?: Date;
  resolution?: { evidence: string; reviewedAt: Date };
}
