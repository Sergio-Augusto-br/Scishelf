import { Injectable } from '@nestjs/common';
import { ClientSession, ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import { ScientificDocument } from '../documents/domain/scientific-document.js';
import { Citation, CitationCandidate } from './citation.js';

@Injectable()
export class CitationsRepository {
  constructor(private readonly database: DatabaseService) {}

  get candidates() {
    return this.database.db.collection<CitationCandidate>(
      'citation_candidates',
    );
  }

  get citations() {
    return this.database.db.collection<Citation>('citations');
  }

  get documents() {
    return this.database.db.collection<
      ScientificDocument & { citationRevision?: number }
    >('scientific_documents');
  }

  async addExtracted(
    documentId: ObjectId,
    references: string[],
    session: ClientSession,
  ): Promise<void> {
    if (!references.length) return;
    const now = new Date();
    await this.candidates.insertMany(
      references.map((rawReference) => ({
        _id: new ObjectId(),
        citingDocumentId: documentId,
        snapshot: { rawReference },
        origin: 'extracted',
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      })),
      { session },
    );
  }

  async list(documentId: ObjectId, page: number) {
    const filter = { citingDocumentId: documentId };
    const [candidates, citations] = await Promise.all([
      this.candidates
        .find(filter, { maxTimeMS: 2000 })
        .sort({ _id: -1 })
        .skip((page - 1) * 20)
        .limit(21)
        .toArray(),
      this.citations
        .find(filter, { maxTimeMS: 2000 })
        .sort({ _id: -1 })
        .skip((page - 1) * 20)
        .limit(21)
        .toArray(),
    ]);
    return {
      candidates: candidates.slice(0, 20),
      citations: citations.slice(0, 20),
      hasNext: candidates.length > 20 || citations.length > 20,
    };
  }
}
