import { ConflictException } from '@nestjs/common';
import { ClientSession, ObjectId } from 'mongodb';
import { AuthorsService } from '../authors/authors.service.js';
import { AuthorEntityType } from '../authors/domain/author.js';
import { DatabaseService } from '../database/database.service.js';
import { BibliographicValidationService } from '../validation/bibliographic-validation.service.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import { Degree, DocumentType } from './domain/scientific-document.js';
import {
  DocumentsRepository,
  DuplicateDoiError,
} from './documents.repository.js';
import { DocumentsService } from './documents.service.js';

describe('DocumentsService', () => {
  it('keeps a journal article without DOI in quarantine', async () => {
    const { service } = createService();
    const document = await service.create(
      createDto({ documentType: DocumentType.JournalArticle }),
    );

    expect(document.validationStatus).toBe('quarantine');
    expect(document.visibility).toBe('restricted');
    expect(document.validationIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'MISSING_DOI' }),
        expect.objectContaining({ code: 'RESEARCHER_REVIEW_REQUIRED' }),
      ]),
    );
  });

  it('accepts TCC criteria without requiring a DOI but still awaits review', async () => {
    const { service } = createService();
    const document = await service.create(
      createDto({
        documentType: DocumentType.UndergraduateThesis,
        year: 2026,
        metadata: {
          institution: 'Universidade Federal do Amazonas',
          course: 'Sistemas de Informação',
        },
      }),
    );

    expect(document.normalizedDoi).toBeUndefined();
    expect(document.validationIssues).toEqual([
      expect.objectContaining({ code: 'RESEARCHER_REVIEW_REQUIRED' }),
    ]);
    expect(document.validationStatus).toBe('quarantine');
  });

  it('reports the absence of an author', async () => {
    const { service } = createService();
    const document = await service.create(
      createDto({
        documentType: DocumentType.Dissertation,
        authors: [],
        year: 2026,
        metadata: {
          institution: 'UFAM',
          program: 'PPG',
          degree: Degree.Masters,
        },
      }),
    );

    expect(document.validationIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'MISSING_AUTHOR' }),
      ]),
    );
  });

  it('turns the unique DOI violation into a domain conflict', async () => {
    const { service } = createService({ duplicateDoi: true });
    const action = service.create(
      createDto({
        documentType: DocumentType.JournalArticle,
        metadata: { doi: 'https://doi.org/10.1000/DUPLICATE' },
      }),
    );

    await expect(action).rejects.toBeInstanceOf(ConflictException);
  });
});

function createService(options: { duplicateDoi?: boolean } = {}) {
  const databaseService = {
    withTransaction: <T>(
      operation: (session: ClientSession) => Promise<T>,
    ): Promise<T> => operation({} as ClientSession),
  } as DatabaseService;
  const documentsRepository = {
    create: (): Promise<void> => {
      if (options.duplicateDoi) {
        return Promise.reject(new DuplicateDoiError());
      }
      return Promise.resolve();
    },
  } as unknown as DocumentsRepository;
  const authorsService = {
    resolveReferences: (
      inputs: CreateDocumentDto['authors'],
    ): Promise<{ authorId: ObjectId; nameSnapshot: string }[]> =>
      Promise.resolve(
        inputs.map((input) => ({
          authorId: new ObjectId(),
          nameSnapshot: input.name,
        })),
      ),
  } as unknown as AuthorsService;
  const validationService = new BibliographicValidationService();

  return {
    service: new DocumentsService(
      databaseService,
      documentsRepository,
      authorsService,
      validationService,
    ),
  };
}

function createDto(
  overrides: Partial<CreateDocumentDto> = {},
): CreateDocumentDto {
  return {
    documentType: DocumentType.JournalArticle,
    title: 'Documento de teste',
    authors: [
      {
        name: 'Pesquisadora Teste',
        entityType: AuthorEntityType.Person,
      },
    ],
    metadata: {},
    ...overrides,
  };
}
