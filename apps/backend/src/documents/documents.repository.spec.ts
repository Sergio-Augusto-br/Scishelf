import { DatabaseService } from '../database/database.service.js';
import { DocumentsRepository } from './documents.repository.js';

describe('DocumentsRepository', () => {
  it('always excludes quarantine and deleted documents from the main catalog', async () => {
    let receivedFilter: unknown;
    const cursor = {
      sort: () => cursor,
      skip: () => cursor,
      limit: () => cursor,
      toArray: () => Promise.resolve([]),
    };
    const collection = {
      find: (filter: unknown) => {
        receivedFilter = filter;
        return cursor;
      },
      countDocuments: () => Promise.resolve(0),
    };
    const databaseService = {
      db: { collection: () => collection },
    } as unknown as DatabaseService;
    const repository = new DocumentsRepository(databaseService);

    await repository.findCatalog({ page: 1, limit: 20 });

    expect(receivedFilter).toEqual({
      validationStatus: 'approved',
      visibility: 'public',
      deletedAt: null,
    });
  });

  it.each([
    ['catalog', 'approved', 'public'],
    ['quarantine', 'quarantine', 'restricted'],
  ])(
    'preserves the %s visibility filter when searching text',
    async (context, status, visibility) => {
      let receivedFilter: unknown;
      const cursor = {
        sort: () => cursor,
        skip: () => cursor,
        limit: () => cursor,
        toArray: () => Promise.resolve([]),
      };
      const databaseService = {
        db: {
          collection: () => ({
            find: (filter: unknown) => {
              receivedFilter = filter;
              return cursor;
            },
            countDocuments: () => Promise.resolve(0),
          }),
        },
      } as unknown as DatabaseService;
      const repository = new DocumentsRepository(databaseService);
      const options = { page: 1, limit: 20, q: 'biologia' };
      if (context === 'catalog') await repository.findCatalog(options);
      else await repository.findQuarantine(options);
      expect(receivedFilter).toEqual({
        validationStatus: status,
        visibility,
        deletedAt: null,
        $text: { $search: 'biologia' },
      });
    },
  );
});
