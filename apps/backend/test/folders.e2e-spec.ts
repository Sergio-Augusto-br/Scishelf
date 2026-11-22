import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApplication } from '../src/bootstrap.js';
import { DatabaseService } from '../src/database/database.service.js';
import { Folder } from '../src/folders/domain/folder.js';
import { ListFoldersQueryDto } from '../src/folders/dto/list-folders-query.dto.js';
import { FoldersRepository } from '../src/folders/folders.repository.js';

describe('Folders API (e2e)', () => {
  let app: INestApplication<App>;
  let stored: Folder[];

  beforeEach(async () => {
    stored = [];
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DatabaseService)
      .useValue({ ping: vi.fn().mockResolvedValue(undefined) })
      .overrideProvider(FoldersRepository)
      .useValue({
        create: (folder: Folder) => {
          stored.push(folder);
          return Promise.resolve();
        },
        findPage: (query: ListFoldersQueryDto) =>
          Promise.resolve({
            items: stored.slice(
              (query.page - 1) * query.limit,
              query.page * query.limit,
            ),
            total: stored.length,
          }),
      })
      .compile();
    app = module.createNestApplication();
    configureApplication(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('creates and retrieves a repository with normalized text and dates', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/folders')
      .send({ title: '  Biologia  ', description: '  Artigos e protocolos  ' })
      .expect(201);
    const body = created.body as {
      id: string;
      title: string;
      description: string;
      createdAt: string;
      updatedAt: string;
    };
    expect(body.title).toBe('Biologia');
    expect(body.description).toBe('Artigos e protocolos');
    expect(body.id).toMatch(/^[a-f\d]{24}$/);
    expect(body.updatedAt).toBe(body.createdAt);
    await request(app.getHttpServer())
      .get('/api/v1/folders')
      .expect(200)
      .expect({ items: [body], page: 1, limit: 20, total: 1 });
  });

  it('rejects blank names and invalid field types without creating a folder', async () => {
    for (const title of ['', '   ', [], { name: 'Inválido' }]) {
      await request(app.getHttpServer())
        .post('/api/v1/folders')
        .send({ title })
        .expect(400);
    }
    expect(stored).toHaveLength(0);
  });

  it('keeps equal names as distinct repositories and paginates results', async () => {
    for (let index = 0; index < 2; index++) {
      await request(app.getHttpServer())
        .post('/api/v1/folders')
        .send({ title: 'Acervo' })
        .expect(201);
    }
    expect(stored[0]._id.equals(stored[1]._id)).toBe(false);
    const response = await request(app.getHttpServer())
      .get('/api/v1/folders?page=2&limit=1')
      .expect(200);
    const body = response.body as {
      items: unknown[];
      page: number;
      total: number;
    };
    expect(body.items).toHaveLength(1);
    expect(body.page).toBe(2);
    expect(body.total).toBe(2);
  });

  it('rejects invalid pagination and query shapes', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/folders?limit=101')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/folders?page=0')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/folders?q[a]=b')
      .expect(400);
  });
});
