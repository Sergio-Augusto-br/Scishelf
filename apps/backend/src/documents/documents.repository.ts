import { Injectable } from '@nestjs/common';
import { ClientSession, Filter, MongoServerError, ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import {
  DocumentType,
  ScientificDocument,
} from './domain/scientific-document.js';

export class DuplicateDoiError extends Error {
  constructor() {
    super('DOI normalizado duplicado');
  }
}

export interface DocumentPage {
  items: ScientificDocument[];
  total: number;
}

export interface DocumentPageOptions {
  page: number;
  limit: number;
  documentType?: DocumentType;
  q?: string;
}

@Injectable()
export class DocumentsRepository {
  constructor(private readonly databaseService: DatabaseService) {}

  async create(
    document: ScientificDocument,
    session: ClientSession,
  ): Promise<void> {
    try {
      await this.collection.insertOne(document, { session });
    } catch (error: unknown) {
      this.rethrowDuplicateDoi(error);
    }
  }

  findByIdForReview(
    id: ObjectId,
    session?: ClientSession,
  ): Promise<ScientificDocument | null> {
    return this.collection.findOne(
      { _id: id, deletedAt: null },
      session ? { session } : undefined,
    );
  }

  async findCatalog(options: DocumentPageOptions): Promise<DocumentPage> {
    const filter: Filter<ScientificDocument> = {
      validationStatus: 'approved',
      visibility: 'public',
      deletedAt: null,
      ...(options.documentType ? { documentType: options.documentType } : {}),
      ...(options.q ? { $text: { $search: options.q } } : {}),
    };
    return this.findPage(filter, options);
  }

  async findQuarantine(options: DocumentPageOptions): Promise<DocumentPage> {
    const filter: Filter<ScientificDocument> = {
      validationStatus: 'quarantine',
      visibility: 'restricted',
      deletedAt: null,
      ...(options.documentType ? { documentType: options.documentType } : {}),
      ...(options.q ? { $text: { $search: options.q } } : {}),
    };
    return this.findPage(filter, options);
  }

  async replace(
    document: ScientificDocument,
    session: ClientSession,
  ): Promise<void> {
    try {
      const result = await this.collection.replaceOne(
        { _id: document._id, deletedAt: null },
        document,
        { session },
      );
      if (result.matchedCount === 0) {
        throw new Error('Documento não encontrado durante atualização');
      }
    } catch (error: unknown) {
      this.rethrowDuplicateDoi(error);
    }
  }

  private get collection() {
    return this.databaseService.db.collection<ScientificDocument>(
      'scientific_documents',
    );
  }

  private async findPage(
    filter: Filter<ScientificDocument>,
    options: DocumentPageOptions,
  ): Promise<DocumentPage> {
    const skip = (options.page - 1) * options.limit;
    const [items, total] = await Promise.all([
      this.collection
        .find(filter)
        .sort(
          options.q
            ? { score: { $meta: 'textScore' }, _id: 1 }
            : { year: -1, _id: 1 },
        )
        .skip(skip)
        .limit(options.limit)
        .toArray(),
      this.collection.countDocuments(filter),
    ]);

    return { items, total };
  }

  private rethrowDuplicateDoi(error: unknown): never {
    if (
      error instanceof MongoServerError &&
      error.code === 11000 &&
      error.message.includes('normalizedDoi')
    ) {
      throw new DuplicateDoiError();
    }
    throw error;
  }
}
