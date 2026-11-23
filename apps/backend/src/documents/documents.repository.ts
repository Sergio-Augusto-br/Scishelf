import { Injectable } from '@nestjs/common';
import { ClientSession, Filter, MongoServerError, ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import {
  catalogVisibility,
  ScientificDocument,
} from './domain/scientific-document.js';
import {
  ListDocumentsQueryDto,
  searchableMetadata,
} from './dto/list-documents-query.dto.js';
import { normalizeDoi } from '../validation/bibliographic-validation.service.js';

export class DuplicateDoiError extends Error {
  constructor() {
    super('DOI normalizado duplicado');
  }
}

export interface DocumentPage {
  items: ScientificDocument[];
  total: number;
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

  async findCatalog(options: ListDocumentsQueryDto): Promise<DocumentPage> {
    return this.findPage(
      { ...catalogVisibility, ...bibliographicFilters(options) },
      options,
    );
  }

  async findQuarantine(options: ListDocumentsQueryDto): Promise<DocumentPage> {
    return this.findPage(
      {
        validationStatus: 'quarantine',
        visibility: 'restricted',
        deletedAt: null,
        ...bibliographicFilters(options),
      },
      options,
    );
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
    options: ListDocumentsQueryDto,
  ): Promise<DocumentPage> {
    if (options.doi && !options.q) {
      const document = await this.collection.findOne(filter, {
        timeoutMS: 2000,
      });
      return {
        items: document && options.page === 1 ? [document] : [],
        total: document ? 1 : 0,
      };
    }
    const skip = (options.page - 1) * options.limit;
    const [items, total] = await Promise.all([
      this.collection
        .find(filter, { maxTimeMS: 2000, timeoutMS: 2000 })
        .sort(
          options.q
            ? { score: { $meta: 'textScore' }, _id: 1 }
            : { year: -1, _id: 1 },
        )
        .skip(skip)
        .limit(options.limit)
        .toArray(),
      this.collection.countDocuments(filter, {
        maxTimeMS: 2000,
        timeoutMS: 2000,
      }),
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

function bibliographicFilters(
  options: ListDocumentsQueryDto,
): Filter<ScientificDocument> {
  return {
    ...(options.documentType ? { documentType: options.documentType } : {}),
    ...(options.q ? { $text: { $search: options.q } } : {}),
    ...(options.doi
      ? { normalizedDoi: { $eq: normalizeDoi(options.doi), $type: 'string' } }
      : {}),
    ...(options.authorId
      ? { 'authors.authorId': new ObjectId(options.authorId) }
      : {}),
    ...(options.year ? { year: options.year } : {}),
    ...Object.fromEntries(
      searchableMetadata.flatMap((key) =>
        options[key] ? [[`metadata.${key}`, options[key]]] : [],
      ),
    ),
  };
}
