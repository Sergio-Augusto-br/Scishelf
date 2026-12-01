import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { MongoClient, ObjectId } from 'mongodb';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApplication } from '../src/bootstrap.js';
import { DocumentFilesService } from '../src/documents/document-files.service.js';
import { ScientificDocument } from '../src/documents/domain/scientific-document.js';
import { StorageService } from '../src/storage/storage.service.js';
import { FoldersRepository } from '../src/folders/folders.repository.js';

const uri = process.env.SCISHELF_INTEGRATION_MONGODB_URI;
const databaseName = 'scishelf_it_' + randomUUID().replaceAll('-', '');
const root = '/api/v1';
const author = { name: 'Pesquisadora de integração', entityType: 'person' };
const tcc = {
  documentType: 'undergraduate_thesis',
  title: 'Acervo e metadados bibliográficos',
  year: 2026,
  authors: [author],
  metadata: {
    institution: 'UFAM',
    course: 'Sistemas de Informação',
    keywords: ['acervo'],
  },
};

describe.skipIf(!uri)('AV2 com replica set MongoDB e GridFS', () => {
  let app: INestApplication<App>;
  let client: MongoClient;

  beforeAll(async () => {
    if (!uri) return;
    client = await new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
    }).connect();
    execFileSync(
      process.execPath,
      [
        fileURLToPath(
          new URL('../../../scripts/create-indexes.mjs', import.meta.url),
        ),
      ],
      {
        env: {
          ...process.env,
          MONGODB_URI: uri,
          MONGODB_DATABASE: databaseName,
        },
      },
    );
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          MONGODB_URI: uri,
          MONGODB_DATABASE: databaseName,
          CORS_ORIGIN: 'http://localhost:5173',
        }),
      )
      .compile();
    app = module.createNestApplication();
    configureApplication(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (client) {
      await client.db(databaseName).dropDatabase();
      await client.close();
    }
  });

  const http = () => request(app.getHttpServer());

  async function create(data: Record<string, unknown> = tcc) {
    const response = await http()
      .post(root + '/documents')
      .send(data)
      .expect(201);
    return (response.body as { id: string }).id;
  }

  async function approve(id: string, revision = 0, doiEvidence?: string) {
    await http()
      .post(root + `/documents/${id}/approval`)
      .send({ reviewed: true, revision, doiEvidence })
      .expect(200);
  }

  async function folder(title: string) {
    const response = await http()
      .post(root + '/folders')
      .send({ title })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  it('rolls back authors when a later reference fails and rejects invalid nested shapes', async () => {
    const collection = client.db(databaseName).collection('authors');
    const initial = await collection.countDocuments();
    await http()
      .post(root + '/documents')
      .send({
        ...tcc,
        authors: [
          author,
          { ...author, authorId: new ObjectId().toHexString() },
        ],
      })
      .expect(400);
    expect(await collection.countDocuments()).toBe(initial);

    const id = await create({
      ...tcc,
      authors: [author, { name: 'Laboratório', entityType: 'organization' }],
    });
    expect(await collection.countDocuments()).toBe(initial + 2);
    for (const bad of [
      { authors: [[]] },
      { metadata: [] },
      { metadata: { advisor: [] } },
      { metadata: { institution: null } },
    ]) {
      await http()
        .post(root + '/documents')
        .send({ ...tcc, ...bad })
        .expect(400);
      await http()
        .patch(root + `/documents/${id}/metadata`)
        .send(bad)
        .expect(400);
    }
  });

  it('clears approved fields, invalidates stale review and recalculates protocol years', async () => {
    const id = await create();
    await approve(id);
    await http()
      .patch(root + `/documents/${id}/metadata`)
      .send({ revision: 1, clearMetadata: ['course'] })
      .expect(200)
      .expect(
        ({
          body,
        }: {
          body: { metadata: { course?: string }; validationStatus: string };
        }) => {
          expect(body.metadata.course).toBeUndefined();
          expect(body.validationStatus).toBe('quarantine');
        },
      );
    await http()
      .post(root + `/documents/${id}/approval`)
      .send({ reviewed: true, revision: 1 })
      .expect(409);
    await http()
      .post(root + `/documents/${id}/approval`)
      .send({ reviewed: true, revision: 2 })
      .expect(409)
      .expect(/metadata.course/);
    const protocol = await create({
      ...tcc,
      documentType: 'experimental_protocol',
      year: undefined,
      metadata: {
        laboratory: 'Laboratório',
        version: '1',
        protocolDate: '2025-05-22',
      },
    });
    const path = root + `/documents/${protocol}/metadata`;
    await http()
      .patch(path)
      .send({ metadata: { protocolDate: '2024-05-22' } })
      .expect(200)
      .expect(/"year":2024/);
    await http()
      .patch(path)
      .send({ year: 2001, metadata: { protocolDate: '2023-05-22' } })
      .expect(200)
      .expect(/"year":2001/);
    await http()
      .patch(path)
      .send({ year: null })
      .expect(200)
      .expect(/"year":2023/);
  });

  it('reserves normalized DOI under concurrent creation and after deletion', async () => {
    const article = {
      ...tcc,
      documentType: 'journal_article',
      metadata: { doi: 'https://doi.org/10.1000/INTEGRATION' },
    };
    const responses = await Promise.all([
      http()
        .post(root + '/documents')
        .send(article),
      http()
        .post(root + '/documents')
        .send(article),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const id = (
      responses.find(({ status }) => status === 201)?.body as { id: string }
    ).id;
    await http()
      .post(root + `/documents/${id}/approval`)
      .send({ reviewed: true, revision: 0 })
      .expect(409)
      .expect(/DOI_EVIDENCE_REQUIRED/);
    await approve(id, 0, 'Conferido na ficha bibliográfica da editora.');
    await http()
      .delete(root + `/documents/${id}`)
      .expect(204);
    await http()
      .post(root + '/documents')
      .send(article)
      .expect(409);
  });

  it('streams exact bytes, extracts pending references and shares one file across folders', async () => {
    const id = await create();
    const endpoint = root + `/documents/${id}/file`;
    const pdf = samplePdf();
    await http()
      .post(endpoint)
      .attach('file', Buffer.from('texto'), 'arquivo.pdf')
      .expect(400);
    await http()
      .post(endpoint)
      .attach('file', pdf, 'pesquisa.pdf')
      .expect(201)
      .expect(/"storageStatus":"ready"/);
    const download = await http()
      .get(endpoint + '?download=1')
      .buffer()
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
        response.on('error', callback);
      })
      .expect(200)
      .expect('Content-Type', /application\/pdf/)
      .expect('Content-Disposition', /attachment/);
    expect(download.body).toEqual(pdf);
    const documents = client
      .db(databaseName)
      .collection<ScientificDocument>('scientific_documents');
    const stored = await documents.findOne({ _id: new ObjectId(id) });
    expect(stored?.contentHash).toBe(
      createHash('sha256').update(pdf).digest('hex'),
    );

    await app.get(DocumentFilesService).sweep();
    const reviewed = await documents.findOne({ _id: new ObjectId(id) });
    expect(reviewed?.extraction.suggestions?.title).toBe(
      'Pesquisa sobre acervos',
    );
    expect(reviewed?.validationStatus).toBe('quarantine');
    await http()
      .get(root + `/documents/${id}/citations`)
      .expect(200)
      .expect(/"status":"pending"/);

    const [folderA, folderB] = await Promise.all([
      folder('Grupo A'),
      folder('Grupo B'),
    ]);
    const collectionUrl = (folderId: string) =>
      root + `/folders/${folderId}/documents`;
    await Promise.all([
      http()
        .put(collectionUrl(folderA) + '/' + id)
        .expect(204),
      http()
        .put(collectionUrl(folderA) + '/' + id)
        .expect(204),
      http()
        .put(collectionUrl(folderB) + '/' + id)
        .expect(204),
    ]);
    const response = await http()
      .get(collectionUrl(folderA) + '?fromYear=2026&toYear=2026')
      .expect(200);
    expect(response.body).toMatchObject({
      total: 1,
      items: [
        {
          document: {
            id,
            fileId: stored?.fileId?.toHexString(),
            validationStatus: 'quarantine',
          },
        },
      ],
    });
    await http()
      .delete(collectionUrl(folderA) + '/' + id)
      .expect(204);
    await http()
      .get(collectionUrl(folderA))
      .expect(200)
      .expect(/"total":0/);
    await http()
      .get(collectionUrl(folderB))
      .expect(200)
      .expect(/"total":1/);
    expect(
      await client
        .db(databaseName)
        .collection('fs.files')
        .countDocuments({ 'metadata.documentId': new ObjectId(id) }),
    ).toBe(1);

    await Promise.all([
      http()
        .delete(root + `/documents/${id}`)
        .expect(204),
      http().put(collectionUrl(folderB) + '/' + id),
    ]);
    await http()
      .get(collectionUrl(folderB))
      .expect(200)
      .expect(/"total":0/);
    await http()
      .put(collectionUrl(folderA) + '/' + id)
      .expect(404);
    await http().get(endpoint).expect(404);
    await app.get(DocumentFilesService).sweep();
    await http()
      .get(root + `/documents/${id}/history`)
      .expect(200)
      .expect(/"storageStatus":"removed"/);
    expect(
      await client
        .db(databaseName)
        .collection('fs.files')
        .countDocuments({ 'metadata.documentId': new ObjectId(id) }),
    ).toBe(0);
  });

  it('deletes empty folders, validates IDs and reports missing folders', async () => {
    const id = await folder('Pasta vazia descartável');
    await http()
      .delete(root + '/folders/invalid')
      .expect(400);
    await http()
      .get(root + `/folders/${id}`)
      .expect(200);
    await http()
      .delete(root + `/folders/${id}`)
      .expect(204);
    await http()
      .get(root + `/folders/${id}`)
      .expect(404);
    await http()
      .get(root + `/folders/${id}/documents`)
      .expect(404);
    await http()
      .delete(root + `/folders/${id}`)
      .expect(404);
    expect(
      await client
        .db(databaseName)
        .collection('folders')
        .findOne({
          _id: new ObjectId(id),
        }),
    ).toBeNull();
  });

  it('deletes populated folders while preserving documents, PDFs, citations and other memberships', async () => {
    const approved = await create({ ...tcc, title: 'Documento preservado' });
    const quarantined = await create({
      ...tcc,
      title: 'Quarentena preservada',
    });
    const pdf = samplePdf();
    await http()
      .post(root + `/documents/${approved}/file`)
      .attach('file', pdf, 'preservado.pdf')
      .expect(201);
    await app.get(DocumentFilesService).sweep();
    await approve(approved);
    const endpoint = root + `/documents/${approved}/citations`;
    const candidate = await http()
      .post(endpoint + '/candidates')
      .send({ rawReference: 'Referência externa preservada' })
      .expect(201);
    await http()
      .post(
        endpoint +
          `/candidates/${(candidate.body as { id: string }).id}/confirmation`,
      )
      .send({ reviewed: true })
      .expect(200);
    const [removed, kept] = await Promise.all([
      folder('Pasta a excluir'),
      folder('Pasta preservada'),
    ]);
    for (const [folderId, documentId] of [
      [removed, approved],
      [removed, quarantined],
      [kept, approved],
    ]) {
      await http()
        .put(root + `/folders/${folderId}/documents/${documentId}`)
        .expect(204);
    }
    const db = client.db(databaseName);
    const preservedCollections = [
      'scientific_documents',
      'authors',
      'citations',
      'citation_candidates',
      'fs.files',
      'fs.chunks',
    ];
    const snapshot = () =>
      Promise.all(
        preservedCollections.map((name) =>
          db.collection(name).find().sort({ _id: 1 }).toArray(),
        ),
      );
    const before = await snapshot();
    const beforeOtherLinks = await db
      .collection('folder_documents')
      .find({ folderId: new ObjectId(kept) })
      .toArray();
    await http()
      .delete(root + `/folders/${removed}`)
      .expect(204);
    expect(await snapshot()).toEqual(before);
    expect(
      await db
        .collection('folder_documents')
        .countDocuments({ folderId: new ObjectId(removed) }),
    ).toBe(0);
    expect(
      await db
        .collection('folder_documents')
        .find({ folderId: new ObjectId(kept) })
        .toArray(),
    ).toEqual(beforeOtherLinks);
    await http()
      .get(root + `/folders/${kept}/documents`)
      .expect(200)
      .expect(/"total":1/);
    await http()
      .get(root + `/documents/${approved}/file`)
      .expect(200)
      .expect('Content-Type', /application\/pdf/);
    const catalog = await http()
      .get(root + '/search/documents?q=preservado')
      .expect(200);
    expect(
      (catalog.body as { items: Array<{ id: string }> }).items.some(
        (document) => document.id === approved,
      ),
    ).toBe(true);
    await http()
      .get(root + `/documents/${approved}`)
      .expect(200)
      .expect(/"validationStatus":"approved"/);
    await http()
      .get(root + `/documents/${quarantined}`)
      .expect(200)
      .expect(/"validationStatus":"quarantine"/);
    await http()
      .put(root + `/folders/${removed}/documents/${approved}`)
      .expect(404);
  });

  it('rolls back folder and membership deletion together if the transaction fails', async () => {
    const id = await folder('Exclusão atômica');
    const documentId = await create();
    const path = root + `/folders/${id}`;
    await http()
      .put(path + `/documents/${documentId}`)
      .expect(204);
    const repository = app.get(FoldersRepository);
    const original = repository.delete.bind(repository);
    const failure = vi
      .spyOn(repository, 'delete')
      .mockImplementationOnce(async (folderId, session) => {
        await original(folderId, session);
        throw new Error('Falha simulada antes do commit');
      });
    try {
      await http().delete(path).expect(500);
    } finally {
      failure.mockRestore();
    }
    await http().get(path).expect(200);
    await http()
      .get(path + '/documents')
      .expect(200)
      .expect(/"total":1/);
    await http().delete(path).expect(204);
  });

  it('leaves no orphan memberships when linking races with folder deletion', async () => {
    const documentId = await create();
    for (let attempt = 0; attempt < 8; attempt++) {
      const id = await folder('Concorrência ' + attempt);
      const [deleted, linked] = await Promise.all([
        http().delete(root + `/folders/${id}`),
        http().put(root + `/folders/${id}/documents/${documentId}`),
      ]);
      expect(deleted.status).toBe(204);
      expect([204, 404]).toContain(linked.status);
      expect(
        await client
          .db(databaseName)
          .collection('folder_documents')
          .countDocuments({ folderId: new ObjectId(id) }),
      ).toBe(0);
    }
    await http()
      .get(root + `/documents/${documentId}`)
      .expect(200);
  });

  it('recovers a GridFS write interrupted after persisting the bytes', async () => {
    const id = await create();
    const documentId = new ObjectId(id);
    const fileId = new ObjectId();
    const now = new Date();
    await client
      .db(databaseName)
      .collection<ScientificDocument>('scientific_documents')
      .updateOne(
        { _id: documentId },
        {
          $set: {
            fileId,
            fileOperation: {
              correlationId: randomUUID(),
              startedAt: now,
              nextAttemptAt: now,
              attempts: 0,
            },
          },
        },
      );
    const pdf = samplePdf();
    await app
      .get(StorageService)
      .storePdf(fileId, documentId, 'interrompido.pdf', pdf);
    await app.get(DocumentFilesService).sweep();
    await http()
      .get(root + `/documents/${id}`)
      .expect(200)
      .expect(/"storageStatus":"ready"/);
  });

  it('cleans provisional chunks and accepts a new upload after an incomplete write', async () => {
    const documentId = new ObjectId(await create());
    const fileId = new ObjectId();
    const db = client.db(databaseName);
    const now = new Date();
    const documents = db.collection<ScientificDocument>('scientific_documents');
    await documents.updateOne(
      { _id: documentId },
      {
        $set: {
          fileId,
          fileOperation: {
            correlationId: randomUUID(),
            startedAt: now,
            nextAttemptAt: now,
            attempts: 0,
          },
        },
      },
    );
    await app
      .get(StorageService)
      .storePdf(fileId, documentId, 'chunks.pdf', samplePdf());
    await db
      .collection<{ _id: ObjectId }>('fs.files')
      .deleteOne({ _id: fileId });
    expect(
      await db.collection('fs.chunks').countDocuments({ files_id: fileId }),
    ).toBeGreaterThan(0);
    await app.get(DocumentFilesService).sweep();
    await http()
      .get(root + `/documents/${documentId.toHexString()}`)
      .expect(200)
      .expect(/"storageStatus":"unavailable"/);
    expect(
      await db.collection('fs.chunks').countDocuments({ files_id: fileId }),
    ).toBe(0);
    await http()
      .post(root + `/documents/${documentId.toHexString()}/file`)
      .attach('file', samplePdf(), 'reenvio')
      .expect(201);
    await http()
      .get(root + `/documents/${documentId.toHexString()}/file?download=1`)
      .expect(200)
      .expect('Content-Disposition', /reenvio\.pdf/);
  });

  it('accepts PDF ingestion and explicit approval for all seven document types', async () => {
    const types = [
      ['journal_article', { doi: '10.1000/test-journal' }],
      ['conference_paper', { doi: '10.1000/test-conference' }],
      ['thesis', { institution: 'UFAM', program: 'PPG', degree: 'doctorate' }],
      [
        'dissertation',
        { institution: 'UFAM', program: 'PPG', degree: 'masters' },
      ],
      [
        'undergraduate_thesis',
        { institution: 'UFAM', course: 'Sistemas de Informação' },
      ],
      ['technical_report', { organization: 'UFAM', version: 'v1' }],
      [
        'experimental_protocol',
        {
          laboratory: 'Laboratório',
          version: 'v1',
          protocolDate: '2026-11-01',
        },
      ],
    ] as const;
    const collection = client
      .db(databaseName)
      .collection<ScientificDocument>('scientific_documents');
    const ids: ObjectId[] = [];
    for (const [documentType, metadata] of types) {
      const id = await create({ ...tcc, documentType, metadata });
      ids.push(new ObjectId(id));
      await http()
        .post(root + `/documents/${id}/file`)
        .attach('file', samplePdf(), 'mesmo-conteudo.pdf')
        .expect(201)
        .expect(/"validationStatus":"quarantine"/);
      await approve(id, 0, 'Metadados conferidos na publicação original.');
    }
    const files = await collection.find({ _id: { $in: ids } }).toArray();
    expect(new Set(files.map(({ fileId }) => fileId?.toHexString())).size).toBe(
      7,
    );
    expect(new Set(files.map(({ contentHash }) => contentHash)).size).toBe(1);
  });

  it('flags repeated GridFS cleanup failures and safely resumes the task', async () => {
    const id = await create();
    await http()
      .post(root + `/documents/${id}/file`)
      .attach('file', samplePdf(), 'falha.pdf')
      .expect(201);
    await http()
      .delete(root + `/documents/${id}`)
      .expect(204);
    const documentId = new ObjectId(id);
    const documents = client
      .db(databaseName)
      .collection<ScientificDocument>('scientific_documents');
    const files = app.get(DocumentFilesService);
    const removal = vi
      .spyOn(app.get(StorageService), 'remove')
      .mockRejectedValue(new Error('Falha de armazenamento simulada'));
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        await documents.updateOne(
          { _id: documentId },
          { $set: { 'fileOperation.nextAttemptAt': new Date() } },
        );
        await files.sweep();
      }
      const failed = await documents.findOne({ _id: documentId });
      expect(failed?.fileOperation?.manualReviewAt).toBeInstanceOf(Date);
      expect(failed).toMatchObject({
        storageStatus: 'cleanup_pending',
        fileOperation: {
          attempts: 3,
          errorCode: 'PDF_CLEANUP_FAILED',
        },
      });
    } finally {
      removal.mockRestore();
    }
    await http()
      .post(root + `/documents/${id}/file/recovery`)
      .expect(202);
    await vi.waitFor(async () => {
      expect(
        (await documents.findOne({ _id: documentId }))?.storageStatus,
      ).toBe('removed');
    });
  });

  it('includes coauthors from approved shared works and excludes advisors and quarantine', async () => {
    const original = await create({
      ...tcc,
      authors: [{ ...author, name: 'Autora de coautoria' }],
    });
    await approve(original);
    const details = await http()
      .get(root + `/documents/${original}`)
      .expect(200);
    const authorId = (details.body as { authors: Array<{ authorId: string }> })
      .authors[0].authorId;
    const verified = await create({
      ...tcc,
      authors: [
        { ...author, authorId },
        { ...author, name: 'Coautora visível' },
      ],
      metadata: { ...tcc.metadata, advisor: { name: 'Pessoa orientadora' } },
    });
    await create({
      ...tcc,
      authors: [
        { ...author, authorId },
        { ...author, name: 'Autora restrita' },
      ],
    });
    await approve(verified);
    const result = await http()
      .get(root + `/search/authors/${authorId}/coauthors`)
      .expect(200);
    expect(result.body).toMatchObject({
      items: [{ name: 'Coautora visível', works: [{ id: verified }] }],
      truncated: false,
    });
    expect(JSON.stringify(result.body)).not.toMatch(/orientadora|restrita/);
  });

  it('enforces the per-document edge budget without exposing restricted nodes', async () => {
    const rootId = await create({ ...tcc, title: 'Raiz de rede densa' });
    const approvedId = new ObjectId(rootId);
    await approve(rootId);
    const rootResult = await http()
      .get(root + `/documents/${rootId}`)
      .expect(200);
    const authorId = (
      rootResult.body as { authors: Array<{ authorId: string }> }
    ).authors[0].authorId;
    const restricted = new ObjectId(await create());
    const db = client.db(databaseName);
    const documents = db.collection<ScientificDocument>('scientific_documents');
    const hidden = await documents.findOne({ _id: restricted });
    if (!hidden) throw new Error('O registro restrito de teste não foi criado');
    const hiddenIds = Array.from({ length: 2001 }, () => new ObjectId());
    await documents.insertMany(hiddenIds.map((_id) => ({ ...hidden, _id })));
    await db.collection('citations').insertMany(
      hiddenIds.map((citingDocumentId) => ({
        citingDocumentId,
        citedDocumentId: approvedId,
        snapshot: { rawReference: 'Contexto restrito' },
        origin: 'manual',
        confirmedAt: new Date(),
      })),
    );
    const result = await http()
      .get(root + `/search/authors/${authorId}/cited-by?depth=3`)
      .expect(200);
    expect(result.body).toMatchObject({
      nodes: [{ id: rootId, distance: 0 }],
      edges: [],
      truncated: true,
      reason: 'node_edge_limit',
      lastCompletedDepth: 0,
    });
    expect(JSON.stringify(result.body)).not.toMatch(
      /examinedEdges|Contexto restrito/,
    );
  });

  it('combines bibliographic filters and follows confirmed edges without crossing quarantine', async () => {
    const rootId = await create({
      ...tcc,
      title: 'Origem exclusiva',
      authors: [{ ...author, name: 'Autoria da obra raiz' }],
    });
    const detail = await http()
      .get(root + `/documents/${rootId}`)
      .expect(200);
    const authorId = (detail.body as { authors: Array<{ authorId: string }> })
      .authors[0].authorId;
    const citingId = await create({ ...tcc, title: 'Primeiro salto' });
    const secondId = await create({ ...tcc, title: 'Segundo salto' });
    const hiddenId = await create({ ...tcc, title: 'Intermediário privado' });
    await Promise.all([approve(rootId), approve(citingId), approve(secondId)]);

    async function cite(source: string, target: string) {
      const endpoint = root + `/documents/${source}/citations`;
      const response = await http()
        .post(endpoint + '/candidates')
        .send({ rawReference: 'Referência revisada' })
        .expect(201);
      const candidateId = (response.body as { id: string }).id;
      const confirmed = await http()
        .post(endpoint + `/candidates/${candidateId}/confirmation`)
        .send({ reviewed: true })
        .expect(200);
      const { citationId } = confirmed.body as { citationId: string };
      await http()
        .patch(endpoint + `/${citationId}/destination`)
        .send({
          documentId: target,
          evidence: 'Identidade verificada pelo pesquisador',
        })
        .expect(200);
    }
    await cite(citingId, rootId);
    await cite(secondId, citingId);
    await cite(hiddenId, rootId);
    await cite(rootId, secondId);

    await http()
      .get(root + '/search/documents')
      .query({ q: 'exclusiva', institution: 'UFAM', year: 2026, authorId })
      .expect(200)
      .expect(({ body }: { body: { total: number } }) =>
        expect(body.total).toBe(1),
      );
    await http()
      .get(root + '/search/documents')
      .query({ q: 'exclusiva', journal: 'Ausente' })
      .expect(200)
      .expect(/"total":0/);
    const response = await http()
      .get(root + `/search/authors/${authorId}/cited-by?depth=3`)
      .expect(200);
    expect(response.body).toMatchObject({
      nodes: [
        { id: rootId, distance: 0 },
        { id: citingId, distance: 1 },
        { id: secondId, distance: 2 },
      ],
      edges: [
        { from: citingId, to: rootId },
        { from: secondId, to: citingId },
      ],
      truncated: false,
    });
    expect(JSON.stringify(response.body)).not.toContain(hiddenId);
    await http()
      .delete(root + `/documents/${rootId}`)
      .expect(204);
    await http()
      .get(root + `/search/documents/${rootId}/cited-by`)
      .expect(404);
    await http()
      .get(root + `/search/documents/${rootId}/cited-by?historical=true`)
      .expect(200)
      .expect(/"historical":true/);
    await http()
      .get(root + `/documents/${citingId}/citations`)
      .expect(200)
      .expect(/Referência revisada/);
  });
});

function samplePdf(): Buffer {
  const stream = [
    'BT /F1 12 Tf 50 750 Td (Pesquisa sobre acervos) Tj',
    '0 -24 Td (References) Tj',
    '0 -24 Td ([1] A. Author. A scientific work. 2026.) Tj ET',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Title (Pesquisa sobre acervos) /Author (Pesquisadora) /Keywords (acervo; bibliografia) >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}
