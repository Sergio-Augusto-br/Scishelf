import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { arch, availableParallelism, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { MongoClient, ObjectId } from 'mongodb';
import { NestFactory } from '@nestjs/core';

const uri = process.env.SCISHELF_INTEGRATION_MONGODB_URI;
const preserveDatabase = process.env.SCISHELF_KEEP_EVALUATION_DATABASE === '1';
if (!uri)
  throw new Error(
    'Informe SCISHELF_INTEGRATION_MONGODB_URI com um replica set de teste.',
  );

const documentCount = 100_000;
const authorCount = 50_000;
const citationsPerDocument = 10;
const folderCount = 200;
const databaseName = 'scishelf_load_' + randomUUID().replaceAll('-', '');
const populations = {
  authors: authorCount,
  documents: documentCount,
  citations: documentCount * citationsPerDocument,
  folders: folderCount,
};
const normal = { workers: 5, seconds: 15 };
const peak = { workers: 20, seconds: 15 };
const now = new Date();
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
let app;

try {
  await client.connect();
  const database = client.db(databaseName);
  const indexes = execFileSync(
    process.execPath,
    ['scripts/create-indexes.mjs'],
    {
      env: { ...process.env, MONGODB_URI: uri, MONGODB_DATABASE: databaseName },
      encoding: 'utf8',
    },
  );
  console.error(indexes.trim());
  await seed(database);
  const stats = await database.stats();
  const buildInfo = await database.command({ buildInfo: 1 });

  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DATABASE = databaseName;
  process.env.CORS_ORIGIN = 'http://localhost:5173';
  const [{ AppModule }, { configureApplication }] = await Promise.all([
    import('../apps/backend/dist/app.module.js'),
    import('../apps/backend/dist/bootstrap.js'),
  ]);
  app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  configureApplication(app);
  await app.listen(0, '127.0.0.1');
  const base = `${await app.getUrl()}/api/v1`;
  await measure(base, { workers: 5, seconds: 5 });
  const results = {
    normal: await measure(base, normal),
    peak: await measure(base, peak),
  };
  const plans = {
    Q01: await database
      .collection('citations')
      .find({ citedDocumentId: id('03', 25001) })
      .sort({ _id: 1 })
      .limit(2000)
      .explain('executionStats'),
    Q04: await database
      .collection('folder_documents')
      .find({ folderId: id('04', 1) })
      .sort({ addedAt: -1, _id: -1 })
      .limit(20)
      .explain('executionStats'),
    Q05: await database
      .collection('scientific_documents')
      .find({
        validationStatus: 'approved',
        visibility: 'public',
        deletedAt: null,
        normalizedDoi: { $eq: '10.5555/scishelf-25001', $type: 'string' },
      })
      .limit(1)
      .explain('executionStats'),
  };
  console.log(
    JSON.stringify(
      {
        environment: {
          architecture: arch(),
          kernel: release(),
          cpus: availableParallelism(),
          memoryBytes: totalmem(),
          mongo: buildInfo.version,
          node: process.version,
        },
        dataset: {
          databaseName,
          preserved: preserveDatabase,
          ...populations,
          folderLinks: 5000,
          dataBytes: stats.dataSize,
          storageBytes: stats.storageSize,
          indexBytes: stats.indexSize,
        },
        methodology: {
          warmupSeconds: 5,
          normal,
          peak,
          repetitions: 1,
          mix: 'Q01–Q05 em rotação uniforme',
        },
        results,
        queryPlans: Object.fromEntries(
          Object.entries(plans).map(([query, plan]) => [
            query,
            {
              documentsExamined: plan.executionStats.totalDocsExamined,
              keysExamined: plan.executionStats.totalKeysExamined,
              returned: plan.executionStats.nReturned,
              indexes: [
                ...new Set(
                  [
                    ...JSON.stringify(plan.queryPlanner.winningPlan).matchAll(
                      /"indexName":"([^"]+)"/g,
                    ),
                  ].map((match) => match[1]),
                ),
              ],
            },
          ]),
        ),
      },
      null,
      2,
    ),
  );
} finally {
  await app?.close();
  try {
    if (!preserveDatabase) await client.db(databaseName).dropDatabase();
    else console.error(`Banco de avaliação preservado: ${databaseName}`);
  } finally {
    await client.close();
  }
}

function id(prefix, number) {
  return new ObjectId(prefix + number.toString(16).padStart(22, '0'));
}

async function seed(database) {
  const authors = database.collection('authors');
  const documents = database.collection('scientific_documents');
  const citations = database.collection('citations');
  const folders = database.collection('folders');
  const links = database.collection('folder_documents');
  const name = (index) => `Autoria sintética ${index}`;
  await insertBatches(authors, authorCount, (index) => ({
    _id: id('02', index),
    canonicalName: name(index),
    entityType: 'person',
    createdAt: now,
    updatedAt: now,
  }));
  await insertBatches(documents, documentCount, (index) => {
    const quarantine = index % 20 === 0;
    const removed = index % 100 === 99;
    const authors = [index % authorCount, (index + 1) % authorCount].map(
      (author) => ({
        authorId: id('02', author),
        nameSnapshot: name(author),
        entityType: 'person',
      }),
    );
    return {
      _id: id('03', index),
      authors,
      schemaVersion: 1,
      revision: 1,
      documentType: 'journal_article',
      title: `Obra sintética acervo${index % 100} referência ${index}`,
      year: 2010 + (index % 16),
      yearSource: 'explicit',
      metadata: {
        doi: `10.5555/scishelf-${index}`,
        journal: `Periódico ${index % 50}`,
        keywords: [`tema${index % 250}`],
      },
      normalizedDoi: `10.5555/scishelf-${index}`,
      storageStatus: 'pending',
      visibility: removed ? 'removed' : quarantine ? 'restricted' : 'public',
      validationStatus: quarantine ? 'quarantine' : 'approved',
      wasApproved: !quarantine,
      deletedAt: removed ? now : null,
      createdAt: now,
      updatedAt: now,
      validationIssues: [],
      doiValidation: { syntaxStatus: 'valid', registryStatus: 'not_checked' },
      extraction: { metadataStatus: 'pending', referencesStatus: 'pending' },
    };
  });
  await insertBatches(citations, populations.citations, (index) => {
    const source = Math.floor(index / citationsPerDocument);
    const target =
      (source + 1 + 971 * (index % citationsPerDocument)) % documentCount;
    return {
      citingDocumentId: id('03', source),
      citedDocumentId: id('03', target),
      snapshot: {
        title: `Obra sintética ${target}`,
        doi: `10.5555/scishelf-${target}`,
      },
      confirmedAt: now,
      origin: 'manual',
    };
  });
  await insertBatches(folders, folderCount, (index) => ({
    _id: id('04', index),
    title: `Repositório ${index}`,
    createdAt: now,
    updatedAt: now,
  }));
  await insertBatches(links, 5000, (index) => ({
    folderId: id('04', index % folderCount),
    documentId: id('03', index * 20 + 1),
    addedAt: new Date(now.getTime() - index * 1000),
  }));
}

async function insertBatches(collection, total, make) {
  const batchSize = 5000;
  for (let offset = 0; offset < total; offset += batchSize) {
    const size = Math.min(batchSize, total - offset);
    await collection.insertMany(
      Array.from({ length: size }, (_, index) => make(offset + index)),
      { ordered: false },
    );
  }
  console.error(`${collection.collectionName}: ${total}`);
}

async function measure(base, { workers, seconds }) {
  const queries = {
    Q01: (index) => `/search/documents/${id('03', index)}/cited-by`,
    Q02: (index) =>
      `/search/authors/${id('02', index % authorCount)}/cited-by?depth=3`,
    Q03: (index) =>
      `/search/authors/${id('02', index % authorCount)}/coauthors`,
    Q04: (index) =>
      `/folders/${id('04', index % folderCount)}/documents?documentType=journal_article&fromYear=2013&toYear=2025`,
    Q05: (index) =>
      index % 2
        ? `/search/documents?doi=10.5555/scishelf-${index}`
        : `/search/documents?q=acervo${index % 100}&documentType=journal_article`,
  };
  const kinds = Object.keys(queries);
  const report = Object.fromEntries(
    kinds.map((kind) => [
      kind,
      { durations: [], errors: 0, timeouts: 0, truncated: 0 },
    ]),
  );
  let sequence = 0;
  const usage = process.resourceUsage();
  const start = performance.now();
  const end = start + seconds * 1000;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (performance.now() < end) {
        const request = sequence++;
        const kind = kinds[request % kinds.length];
        const result = report[kind];
        const index = (request * 29 + 1) % (documentCount - 2);
        const eligible =
          index % 20 === 0 || index % 100 === 99
            ? index + 1 + (index % 100 === 99 ? 1 : 0)
            : index;
        const time = performance.now();
        try {
          const response = await fetch(base + queries[kind](eligible), {
            signal: AbortSignal.timeout(6000),
          });
          const data = await response.json();
          if (!response.ok) result.errors++;
          if (response.status === 504) result.timeouts++;
          if (data.truncated) result.truncated++;
          if (data.reason === 'deadline') result.timeouts++;
        } catch (error) {
          result.errors++;
          if (error?.name === 'TimeoutError') result.timeouts++;
        } finally {
          result.durations.push(performance.now() - time);
        }
      }
    }),
  );
  const runtime = (performance.now() - start) / 1000;
  const resources = process.resourceUsage();
  return {
    elapsedSeconds: Math.round(runtime * 100) / 100,
    apiAndClientCpuMs: Math.round(
      (resources.userCPUTime +
        resources.systemCPUTime -
        usage.userCPUTime -
        usage.systemCPUTime) /
        1000,
    ),
    apiAndClientPeakRssKiB: resources.maxRSS,
    queries: Object.fromEntries(
      Object.entries(report).map(([kind, { durations, ...result }]) => {
        durations.sort((a, b) => a - b);
        const percentile = (fraction) =>
          Math.round(
            durations[Math.max(0, Math.ceil(durations.length * fraction) - 1)] *
              10,
          ) / 10;
        return [
          kind,
          {
            ...result,
            requests: durations.length,
            perSecond: Math.round((durations.length / runtime) * 10) / 10,
            p50Ms: percentile(0.5),
            p95Ms: percentile(0.95),
            p99Ms: percentile(0.99),
          },
        ];
      }),
    ),
  };
}
