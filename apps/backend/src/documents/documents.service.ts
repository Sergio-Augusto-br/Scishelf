import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientSession, ObjectId } from 'mongodb';
import { AuthorsService } from '../authors/authors.service.js';
import { DatabaseService } from '../database/database.service.js';
import { BibliographicValidationService } from '../validation/bibliographic-validation.service.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto.js';
import { DocumentMetadataDto } from './dto/document-metadata.dto.js';
import { UpdateDocumentMetadataDto } from './dto/update-document-metadata.dto.js';
import {
  DocumentMetadata,
  ScientificDocument,
} from './domain/scientific-document.js';
import {
  DocumentPage,
  DocumentsRepository,
  DuplicateDoiError,
} from './documents.repository.js';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly documentsRepository: DocumentsRepository,
    private readonly authorsService: AuthorsService,
    private readonly validationService: BibliographicValidationService,
  ) {}

  async create(dto: CreateDocumentDto): Promise<ScientificDocument> {
    try {
      return await this.databaseService.withTransaction((session) =>
        this.createInTransaction(dto, session),
      );
    } catch (error: unknown) {
      this.handlePersistenceError(error);
    }
  }

  async findById(id: ObjectId): Promise<ScientificDocument> {
    const document = await this.documentsRepository.findByIdForReview(id);
    if (!document) {
      throw new NotFoundException('Documento não encontrado');
    }
    return document;
  }

  findCatalog(query: ListDocumentsQueryDto): Promise<DocumentPage> {
    return this.documentsRepository.findCatalog(query);
  }

  findQuarantine(query: ListDocumentsQueryDto): Promise<DocumentPage> {
    return this.documentsRepository.findQuarantine(query);
  }

  async updateMetadata(
    id: ObjectId,
    dto: UpdateDocumentMetadataDto,
  ): Promise<ScientificDocument> {
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('Informe ao menos um campo para correção');
    }

    try {
      return await this.databaseService.withTransaction((session) =>
        this.updateInTransaction(id, dto, session),
      );
    } catch (error: unknown) {
      this.handlePersistenceError(error);
    }
  }

  private async createInTransaction(
    dto: CreateDocumentDto,
    session: ClientSession,
  ): Promise<ScientificDocument> {
    const authors = await this.authorsService.resolveReferences(
      dto.authors,
      session,
    );
    const metadata = normalizeMetadata(dto.metadata);
    const year = deriveYear(dto.year, metadata);
    const title = normalizeOptionalText(dto.title);
    const validation = this.validationService.evaluate({
      documentType: dto.documentType,
      title,
      authors,
      year,
      metadata,
    });
    const now = new Date();
    const document: ScientificDocument = {
      _id: new ObjectId(),
      schemaVersion: 1,
      documentType: dto.documentType,
      authors,
      metadata,
      storageStatus: 'pending',
      validationStatus: 'quarantine',
      visibility: 'restricted',
      validationIssues: validation.issues,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      doiValidation: {
        syntaxStatus: validation.syntaxStatus,
        registryStatus: 'not_checked',
      },
      extraction: {
        metadataStatus: 'pending',
        referencesStatus: 'pending',
      },
      ...(title ? { title } : {}),
      ...(year ? { year } : {}),
      ...(validation.normalizedDoi
        ? { normalizedDoi: validation.normalizedDoi }
        : {}),
    };
    await this.documentsRepository.create(document, session);
    return document;
  }

  private async updateInTransaction(
    id: ObjectId,
    dto: UpdateDocumentMetadataDto,
    session: ClientSession,
  ): Promise<ScientificDocument> {
    const current = await this.documentsRepository.findByIdForReview(
      id,
      session,
    );
    if (!current) {
      throw new NotFoundException('Documento não encontrado');
    }

    const authors = dto.authors
      ? await this.authorsService.resolveReferences(dto.authors, session)
      : current.authors;
    const metadata = dto.metadata
      ? { ...current.metadata, ...normalizeMetadata(dto.metadata) }
      : current.metadata;
    const title =
      dto.title === undefined
        ? current.title
        : normalizeOptionalText(dto.title);
    const year = deriveYear(dto.year ?? current.year, metadata);
    const validation = this.validationService.evaluate({
      documentType: current.documentType,
      title,
      authors,
      year,
      metadata,
    });
    const updated: ScientificDocument = {
      ...current,
      authors,
      metadata,
      storageStatus: current.storageStatus,
      validationStatus: 'quarantine',
      visibility: 'restricted',
      validationIssues: validation.issues,
      updatedAt: new Date(),
      doiValidation: {
        syntaxStatus: validation.syntaxStatus,
        registryStatus: 'not_checked',
      },
      extraction: current.extraction,
    };
    delete updated.title;
    delete updated.year;
    delete updated.normalizedDoi;
    delete updated.validatedAt;
    if (title) updated.title = title;
    if (year) updated.year = year;
    if (validation.normalizedDoi) {
      updated.normalizedDoi = validation.normalizedDoi;
    }

    await this.documentsRepository.replace(updated, session);
    return updated;
  }

  private handlePersistenceError(error: unknown): never {
    if (error instanceof DuplicateDoiError) {
      throw new ConflictException(
        'O DOI informado já pertence a outro documento ativo ou histórico',
      );
    }
    throw error;
  }
}

function normalizeMetadata(dto: DocumentMetadataDto): DocumentMetadata {
  const cleaned = cleanValue(dto) as Omit<
    DocumentMetadataDto,
    'protocolDate'
  > & {
    protocolDate?: string;
  };
  const { protocolDate, ...metadata } = cleaned;
  return {
    ...metadata,
    ...(protocolDate
      ? { protocolDate: new Date(`${protocolDate}T00:00:00.000Z`) }
      : {}),
  };
}

function cleanValue(value: unknown): unknown {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return [
      ...new Set(
        value
          .map((item) => cleanValue(item))
          .filter((item) => item !== undefined && item !== null && item !== ''),
      ),
    ];
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, item]) => [key, cleanValue(item)] as const)
        .filter(
          ([, item]) => item !== undefined && item !== null && item !== '',
        ),
    );
  }
  return value;
}

function normalizeOptionalText(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function deriveYear(
  suppliedYear: number | undefined,
  metadata: DocumentMetadata,
): number | undefined {
  return suppliedYear ?? metadata.protocolDate?.getUTCFullYear();
}
