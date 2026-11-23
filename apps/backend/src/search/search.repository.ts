import { Injectable } from '@nestjs/common';
import { Filter, ObjectId } from 'mongodb';
import { Citation } from '../citations/citation.js';
import { DatabaseService } from '../database/database.service.js';
import {
  catalogVisibility,
  ScientificDocument,
} from '../documents/domain/scientific-document.js';

export type NetworkDocument = Pick<
  ScientificDocument,
  '_id' | 'title' | 'deletedAt' | 'authors'
>;

export const historicalVisibility = {
  deletedAt: { $type: 'date' },
  visibility: 'removed',
  $or: [{ wasApproved: true }, { validationStatus: 'approved' }],
} satisfies Filter<ScientificDocument>;

@Injectable()
export class SearchRepository {
  constructor(private readonly database: DatabaseService) {}

  documents(
    filter: Filter<ScientificDocument>,
    limit: number,
    signal: AbortSignal,
  ) {
    return this.database.db
      .collection<ScientificDocument>('scientific_documents')
      .find<NetworkDocument>(filter, {
        projection: { title: 1, deletedAt: 1, authors: 1 },
        signal,
      })
      .sort({ _id: 1 })
      .limit(limit)
      .toArray();
  }

  incoming(id: ObjectId, limit: number, signal: AbortSignal) {
    return this.database.db
      .collection<Citation>('citations')
      .find(
        { citedDocumentId: id },
        { projection: { citingDocumentId: 1 }, signal },
      )
      .sort({ _id: 1 })
      .limit(limit)
      .toArray();
  }

  outgoing(id: ObjectId, limit: number, signal: AbortSignal) {
    return this.database.db
      .collection<Citation>('citations')
      .find({ citingDocumentId: id }, { signal })
      .sort({ _id: -1 })
      .limit(limit)
      .toArray();
  }

  eligible(historical: boolean): Filter<ScientificDocument> {
    return historical
      ? { $or: [catalogVisibility, historicalVisibility] }
      : catalogVisibility;
  }
}
