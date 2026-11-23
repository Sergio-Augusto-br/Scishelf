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
import { ApproveDocumentDto } from './dto/approve-document.dto.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto.js';
import { DocumentMetadataDto } from './dto/document-metadata.dto.js';
import { UpdateDocumentMetadataDto } from './dto/update-document-metadata.dto.js';
import {
  DocumentMetadata,
  DocumentType,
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
    if (
      dto.title === undefined &&
      dto.year === undefined &&
      dto.authors === undefined &&
      !dto.clearMetadata?.length &&
      !Object.keys(dto.metadata ?? {}).length
    ) {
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

  async approve(
    id: ObjectId,
    dto: ApproveDocumentDto,
  ): Promise<ScientificDocument> {
    return this.databaseService.withTransaction(async (session) => {
      const current = await this.documentsRepository.findByIdForReview(
        id,
        session,
      );
      if (!current) throw new NotFoundException('Documento não encontrado');
      checkRevision(current, dto.revision);
      const doiEvidence = dto.doiEvidence?.trim();
      const validation = this.validationService.evaluate(current, {
        doiEvidence,
      });
      if (
        !(await this.authorsService.allResolved(current.authors, session)) &&
        !validation.issues.some(({ code }) => code === 'MISSING_AUTHOR')
      ) {
        validation.issues.push({
          code: 'UNRESOLVED_AUTHOR',
          field: 'authors',
          message: 'Escolha identidades cadastradas para todos os autores.',
        });
      }
      if (validation.issues.length) {
        throw new ConflictException({
          message: validation.issues.map(({ message }) => message),
          validationIssues: validation.issues,
        });
      }
      const now = new Date();
      const revision = dto.revision + 1;
      const updated: ScientificDocument = {
        ...current,
        revision,
        validationStatus: 'approved',
        visibility: 'public',
        validationIssues: [],
        validatedAt: now,
        updatedAt: now,
        wasApproved: true,
        review: {
          revision,
          reviewedAt: now,
          ...(doiEvidence ? { evidence: doiEvidence } : {}),
        },
        doiValidation: {
          ...current.doiValidation,
          syntaxStatus: validation.syntaxStatus,
          ...(validation.normalizedDoi && doiEvidence
            ? { evidence: doiEvidence, reviewedAt: now }
            : {}),
        },
      };
      await this.documentsRepository.replace(updated, session);
      return updated;
    });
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
    const year = deriveYear(dto.documentType, dto.year, metadata);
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
      revision: 0,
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
      ...(year
        ? { year, yearSource: dto.year == null ? 'protocol_date' : 'explicit' }
        : {}),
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

    checkRevision(current, dto.revision);
    const authors = dto.authors
      ? await this.authorsService.resolveReferences(dto.authors, session)
      : current.authors;
    const metadata = { ...current.metadata };
    for (const key of dto.clearMetadata ?? []) {
      if (dto.metadata?.[key] !== undefined) {
        throw new BadRequestException(
          `O campo ${key} foi informado para alteração e remoção`,
        );
      }
      delete metadata[key];
    }
    Object.assign(metadata, normalizeMetadata(dto.metadata ?? {}));
    const title =
      dto.title === undefined
        ? current.title
        : normalizeOptionalText(dto.title);
    // Registros anteriores não distinguiam um ano explícito igual ao da data derivada.
    const previousYearWasDerived =
      current.yearSource === 'protocol_date' ||
      (current.yearSource === undefined &&
        current.year === current.metadata.protocolDate?.getUTCFullYear());
    const explicitYear =
      dto.year === undefined
        ? previousYearWasDerived
          ? undefined
          : current.year
        : dto.year;
    const year = deriveYear(current.documentType, explicitYear, metadata);
    const validation = this.validationService.evaluate({
      documentType: current.documentType,
      title,
      authors,
      year,
      metadata,
    });
    const updated: ScientificDocument = {
      ...current,
      revision: (current.revision ?? 0) + 1,
      wasApproved:
        current.wasApproved || current.validationStatus === 'approved',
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
    delete updated.yearSource;
    delete updated.normalizedDoi;
    delete updated.validatedAt;
    if (title) updated.title = title;
    if (year) {
      updated.year = year;
      updated.yearSource = explicitYear == null ? 'protocol_date' : 'explicit';
    }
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

function normalizeOptionalText(
  value: string | null | undefined,
): string | undefined {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function deriveYear(
  type: DocumentType,
  suppliedYear: number | null | undefined,
  metadata: DocumentMetadata,
): number | undefined {
  return (
    suppliedYear ??
    (type === DocumentType.ExperimentalProtocol
      ? metadata.protocolDate?.getUTCFullYear()
      : undefined)
  );
}

function checkRevision(
  current: ScientificDocument,
  expected: number | undefined,
): void {
  if (expected !== undefined && expected !== (current.revision ?? 0)) {
    throw new ConflictException(
      'Os metadados mudaram. Atualize o registro antes de revisar.',
    );
  }
}
