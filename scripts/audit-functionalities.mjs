import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { availableParallelism, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { GridFSBucket, MongoClient, ObjectId } from 'mongodb';

// Opt in: this audit intentionally retains its examples in the application's DB.
if (process.env.SCISHELF_PRESERVE_TEST_DATA !== '1') {
  throw new Error(
    'Execute com SCISHELF_PRESERVE_TEST_DATA=1 para preservar os exemplos de teste.',
  );
}
const runId =
  process.env.SCISHELF_AUDIT_RUN_ID ??
  `AV2-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`;
assert.match(runId, /^AV2-[\d-]+$/);
const base =
  process.env.SCISHELF_AUDIT_API_URL ?? 'http://localhost:3000/api/v1';
const directory = join('docs', 'testes', runId);
const pdfDirectory = join('uploads', 'testes-scishelf', runId);
await mkdir(directory, { recursive: true });
await mkdir(pdfDirectory, { recursive: true });
const client = new MongoClient(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 5000,
});
await client.connect();
const db = client.db(process.env.MONGODB_DATABASE);
const runs = db.collection('scishelf_test_runs');
const results = db.collection('scishelf_test_results');
assert.equal(
  await runs.countDocuments({ runId }),
  0,
  'Use outro runId; uma execução existente nunca é sobrescrita.',
);
const manifest = {
  runId,
  startedAt: new Date(),
  database: db.databaseName,
  base,
  environment: {
    node: process.version,
    kernel: release(),
    cpus: availableParallelism(),
    memoryBytes: totalmem(),
  },
  folders: {},
  documents: {},
  authors: {},
  files: {},
  cases: [],
  scope:
    'Dados de demonstração preservados; escritas diretas de falha restritas aos IDs desta execução.',
};
await runs.insertOne({ ...manifest, status: 'running' });
const docs = db.collection('scientific_documents');
const oid = (id) => new ObjectId(id);
let activeCalls = [];
const compact = (value) => {
  const text = JSON.stringify(value);
  return text?.length > 14000
    ? { truncated: true, preview: text.slice(0, 14000) }
    : value;
};
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function checkpoint() {
  await writeFile(
    join(directory, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
  );
  await runs.updateOne(
    { runId },
    {
      $set: {
        folders: manifest.folders,
        documents: manifest.documents,
        authors: manifest.authors,
        files: manifest.files,
        updatedAt: new Date(),
      },
    },
  );
}
async function http(method, path, body, expected = 200) {
  const started = performance.now();
  const response = await fetch(base + path, {
    method,
    headers:
      body instanceof FormData
        ? undefined
        : body === undefined
          ? undefined
          : { 'Content-Type': 'application/json' },
    body:
      body instanceof FormData
        ? body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : contentType.includes('application/pdf')
      ? Buffer.from(await response.arrayBuffer())
      : await response.text();
  const capture = {
    method,
    path,
    expectedStatus: expected,
    actualStatus: response.status,
    elapsedMs: Math.round((performance.now() - started) * 100) / 100,
    request:
      body instanceof FormData
        ? [...body.entries()].map(([field, file]) => ({
            field,
            name: file.name,
            size: file.size,
          }))
        : compact(body),
    response: Buffer.isBuffer(data)
      ? { bytes: data.length, sha256: hash(data) }
      : compact(data),
  };
  activeCalls.push(capture);
  assert.ok(
    (Array.isArray(expected) ? expected : [expected]).includes(response.status),
    `${method} ${path}: esperado HTTP ${expected}, recebido ${response.status}: ${JSON.stringify(compact(data))}`,
  );
  return {
    body: data,
    headers: Object.fromEntries(response.headers),
    status: response.status,
  };
}
const get = async (id) => (await http('GET', `/documents/${id}`)).body;
async function test(
  id,
  requirements,
  title,
  expected,
  fn,
  mode = 'API e MongoDB reais',
) {
  activeCalls = [];
  const record = {
    runId,
    caseId: id,
    requirements,
    title,
    expected,
    mode,
    startedAt: new Date(),
  };
  const start = performance.now();
  try {
    record.evidence = compact(await fn());
    record.status = 'pass';
  } catch (error) {
    record.status = error.name === 'DependencyError' ? 'blocked' : 'fail';
    record.error = error.message;
  }
  record.durationMs = Math.round(performance.now() - start);
  record.requests = activeCalls;
  record.finishedAt = new Date();
  await results.insertOne(record);
  manifest.cases.push({
    id,
    title,
    status: record.status,
    requirements,
    durationMs: record.durationMs,
    error: record.error,
  });
  await checkpoint();
  console.log(
    `${record.status.toUpperCase()} ${id} ${title}${record.error ? ': ' + record.error.slice(0, 190) : ''}`,
  );
}
function requireDoc(key) {
  const document = manifest.documents[key];
  if (!document) {
    const error = new Error(`Cenário depende do documento ${key}`);
    error.name = 'DependencyError';
    throw error;
  }
  return document.id;
}
const folder = (key) => manifest.folders[key].id;
function person(key) {
  return manifest.authors[key]
    ? {
        authorId: manifest.authors[key].id,
        name: manifest.authors[key].name,
        entityType: 'person',
      }
    : { name: `${key} — TESTE ${runId}`, entityType: 'person' };
}
const tcc = (title, overrides = {}) => ({
  documentType: 'undergraduate_thesis',
  title: `[TESTE ${runId}] ${title}`,
  year: 2026,
  authors: [person('Alice')],
  metadata: {
    institution: 'UFAM — MASSA DE TESTE',
    course: 'Sistemas de Informação',
    keywords: ['testescishelf', runId],
  },
  ...overrides,
});
async function create(key, payload, folderKey = 'quarantine') {
  const created = (await http('POST', '/documents', payload, 201)).body;
  manifest.documents[key] = {
    id: created.id,
    title: payload.title ?? 'Sem título (teste)',
    type: payload.documentType,
    folderKey,
  };
  await checkpoint();
  if (folderKey)
    await http(
      'PUT',
      `/folders/${folder(folderKey)}/documents/${created.id}`,
      undefined,
      204,
    );
  return get(created.id);
}
async function approve(id, evidence) {
  const current = await get(id);
  return (
    await http('POST', `/documents/${id}/approval`, {
      revision: current.revision,
      reviewed: true,
      ...(evidence ? { doiEvidence: evidence } : {}),
    })
  ).body;
}
async function upload(id, filename, bytes = undefined, expected = 201) {
  const data = new FormData();
  data.set(
    'file',
    new File(
      [bytes ?? (await readFile(join(pdfDirectory, filename)))],
      filename,
      { type: 'application/pdf' },
    ),
  );
  return (await http('POST', `/documents/${id}/file`, data, expected)).body;
}
async function patch(id, changes, expected = 200) {
  const current = await get(id);
  return (
    await http(
      'PATCH',
      `/documents/${id}/metadata`,
      { revision: current.revision, ...changes },
      expected,
    )
  ).body;
}
async function waitFor(id, predicate, seconds = 80, historical = false) {
  const started = performance.now();
  while (performance.now() - started < seconds * 1000) {
    const current = (
      await http('GET', `/documents/${id}${historical ? '/history' : ''}`)
    ).body;
    if (predicate(current))
      return {
        document: current,
        elapsedMs: Math.round(performance.now() - started),
      };
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.fail(`O estado esperado não foi atingido em ${seconds}s para ${id}`);
}
function pdfEscape(text) {
  return text
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/([\\()])/g, '\\$1');
}
function samplePdf(
  title,
  lines = [],
  { metadata = true, author = `Alice - TESTE ${runId}`, image = false } = {},
) {
  const text = [
    'DOCUMENTO SINTETICO DE TESTE - SEM VALOR ACADEMICO',
    title,
    ...lines,
  ];
  const content = image
    ? Buffer.from('q 480 0 0 180 50 500 cm /Im1 Do Q')
    : Buffer.from(
        `BT /F1 10 Tf 45 790 Td ${text.map((line, i) => `${i ? '0 -17 Td ' : ''}(${pdfEscape(line)}) Tj`).join('\n')} ET`,
      );
  const imageBytes = deflateSync(
    Buffer.from(
      Array.from({ length: 128 * 64 }, (_, index) =>
        Math.floor(index / 128) % 10 < 4 && index % 128 > 10 ? 40 : 245,
      ),
    ),
  );
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    ),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    Buffer.concat([
      Buffer.from(`<< /Length ${content.length} >>\nstream\n`),
      content,
      Buffer.from('\nendstream'),
    ]),
    Buffer.from(
      metadata
        ? `<< /Title (${pdfEscape(title)}) /Author (${pdfEscape(author)}) /Keywords (testescishelf; ${runId}) >>`
        : '<< >>',
    ),
  ];
  if (image) {
    objects[2] = Buffer.from(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im1 7 0 R >> >> /Contents 5 0 R >>',
    );
    objects.push(
      Buffer.concat([
        Buffer.from(
          `<< /Type /XObject /Subtype /Image /Width 128 /Height 64 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${imageBytes.length} >>\nstream\n`,
        ),
        imageBytes,
        Buffer.from('\nendstream'),
      ]),
    );
  }
  let result = Buffer.from('%PDF-1.4\n');
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(result.length);
    result = Buffer.concat([
      result,
      Buffer.from(`${i + 1} 0 obj\n`),
      object,
      Buffer.from('\nendobj\n'),
    ]);
  }
  const xref = result.length;
  return Buffer.concat([
    result,
    Buffer.from(
      `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets
        .slice(1)
        .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
        .join(
          '',
        )}trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
    ),
  ]);
}
async function savePdf(name, bytes, purpose) {
  await writeFile(join(pdfDirectory, name), bytes);
  manifest.files[name] = {
    path: join(pdfDirectory, name),
    bytes: bytes.length,
    sha256: hash(bytes),
    purpose,
  };
}
async function cite(key, source, target, snapshot = undefined) {
  const endpoint = `/documents/${source}/citations`;
  const candidate = (
    await http(
      'POST',
      `${endpoint}/candidates`,
      snapshot ?? {
        rawReference: `Relação sintética de teste ${key} — ${runId}`,
        title:
          manifest.documents[
            Object.keys(manifest.documents).find(
              (k) => manifest.documents[k].id === target,
            )
          ]?.title,
      },
      201,
    )
  ).body;
  const confirmed = (
    await http('POST', `${endpoint}/candidates/${candidate.id}/confirmation`, {
      reviewed: true,
      updatedAt: candidate.updatedAt,
    })
  ).body;
  if (target)
    await http('PATCH', `${endpoint}/${confirmed.citationId}/destination`, {
      documentId: target,
      evidence: `Cenário sintético explicitamente revisado na auditoria ${runId}; não representa citação científica real.`,
    });
  return {
    candidateId: candidate.id,
    citationId: confirmed.citationId,
    source,
    target,
  };
}

try {
  await test(
    'ENV-01',
    ['README'],
    'API, banco e documentação HTTP disponíveis',
    'Health ok e Swagger HTTP 200',
    async () => {
      const health = (await http('GET', '/health')).body;
      assert.equal(health.database, 'up');
      const swagger = await fetch(base.replace('/api/v1', '/api/docs'));
      assert.equal(swagger.status, 200);
      return { health, swagger: swagger.status };
    },
  );
  const groups = {
    types: '01 — Sete tipos documentais',
    quarantine: '02 — Quarentena e validações',
    pdf: '03 — PDFs e extração',
    network: '04 — Citações e coautoria',
    shared: '05 — Associação em várias pastas',
    recovery: '06 — Recuperação de arquivos',
    pages: '07 — Paginação e busca',
  };
  for (const [key, label] of Object.entries(groups)) {
    await test(
      `FOLDER-${key}`,
      ['RF03'],
      `Criar repositório ${label}`,
      'Nome, descrição e identidade persistidos',
      async () => {
        const created = (
          await http(
            'POST',
            '/folders',
            {
              title: `TESTES AV2 ${runId} — ${label}`,
              description: `Massa de teste preservada a pedido do usuário. Execução ${runId}. Dados sintéticos são identificados; artigos reais têm fontes no relatório. Não são documentos de produção.`,
            },
            201,
          )
        ).body;
        manifest.folders[key] = created;
        assert.equal(
          (await http('GET', `/folders/${created.id}`)).body.title,
          created.title,
        );
        return created;
      },
    );
  }
  await test(
    'FOLDER-EMPTY',
    ['RF03'],
    'Rejeitar nome de repositório vazio',
    'HTTP 400, nenhum repositório criado',
    async () => {
      const count = await db.collection('folders').countDocuments();
      for (const title of ['', '   '])
        await http('POST', '/folders', { title }, 400);
      assert.equal(await db.collection('folders').countDocuments(), count);
    },
  );
  await test(
    'FOLDER-DUPLICATE-NAME',
    ['RF03'],
    'Nomes iguais mantêm identidades distintas',
    'Dois IDs diferentes',
    async () => {
      const title = `TESTES AV2 ${runId} — nomes iguais`;
      const a = (await http('POST', '/folders', { title }, 201)).body;
      const b = (await http('POST', '/folders', { title }, 201)).body;
      manifest.folders.sameA = a;
      manifest.folders.sameB = b;
      assert.notEqual(a.id, b.id);
      return { a, b };
    },
  );
  await test(
    'IDENTITY-01',
    ['RF02', 'RN04'],
    'Criar rascunho sem DOI e resolver autoria',
    'ID interno, quarentena e identidade de autor',
    async () => {
      const record = await create(
        'identity',
        tcc('Identidade interna e autoria'),
      );
      manifest.authors.Alice = {
        id: record.authors[0].authorId,
        name: record.authors[0].nameSnapshot,
      };
      assert.equal(record.validationStatus, 'quarantine');
      assert.equal(record.visibility, 'restricted');
      assert.equal(record.normalizedDoi, undefined);
      return record;
    },
  );
  await savePdf(
    'completo-sintetico.pdf',
    samplePdf(`TESTE ${runId} - Metadados completos`, [
      'Ano: 2026',
      'Institution: UFAM - MASSA DE TESTE',
      'Course: Sistemas de Informacao',
      'References',
      '[1] Obra externa sintetica para revisao. 2026.',
      '',
      '[2] Outra referencia sintetica. 2025.',
    ]),
    'Extração de título, autoria, ano, campos específicos e candidatos; não contém DOI fictício.',
  );
  await savePdf(
    'parcial-sintetico.pdf',
    samplePdf(`TESTE ${runId} - Extracao parcial`, ['Ano: 2026'], {
      author: '',
    }),
    'Título e ano disponíveis, autoria ausente: extração parcial.',
  );
  await savePdf(
    'imagem-sem-texto.pdf',
    samplePdf('', [], { metadata: false, image: true }),
    'PDF de imagem sintética sem camada textual nem metadados bibliográficos; não é um scanner real.',
  );
  for (const name of ['numpy-real.pdf', 'resnet-real.pdf']) {
    const bytes = await readFile(join(pdfDirectory, name));
    manifest.files[name] = {
      path: join(pdfDirectory, name),
      bytes: bytes.length,
      sha256: hash(bytes),
      purpose:
        'PDF científico real de fonte primária aberta; origem no relatório.',
    };
  }
  const numpyAuthors = [
    'Charles R. Harris',
    'K. Jarrod Millman',
    'Stéfan J. van der Walt',
    'Ralf Gommers',
    'Pauli Virtanen',
    'David Cournapeau',
    'Eric Wieser',
    'Julian Taylor',
    'Sebastian Berg',
    'Nathaniel J. Smith',
    'Robert Kern',
    'Matti Picus',
    'Stephan Hoyer',
    'Marten H. van Kerkwijk',
    'Matthew Brett',
    'Allan Haldane',
    'Jaime Fernández del Río',
    'Mark Wiebe',
    'Pearu Peterson',
    'Pierre Gérard-Marchant',
    'Kevin Sheppard',
    'Tyler Reddy',
    'Warren Weckesser',
    'Hameer Abbasi',
    'Christoph Gohlke',
    'Travis E. Oliphant',
  ];
  const typePayloads = {
    journal_article: {
      documentType: 'journal_article',
      title: 'Array programming with NumPy',
      year: 2020,
      authors: numpyAuthors.map((name) => ({ name, entityType: 'person' })),
      metadata: {
        doi: 'https://doi.org/10.1038/S41586-020-2649-2',
        journal: 'Nature',
        volume: '585',
        issue: '7825',
        pages: '357–362',
        keywords: ['numpy', 'testescishelf', runId],
      },
    },
    conference_paper: {
      documentType: 'conference_paper',
      title: 'Deep Residual Learning for Image Recognition',
      year: 2016,
      authors: ['Kaiming He', 'Xiangyu Zhang', 'Shaoqing Ren', 'Jian Sun'].map(
        (name) => ({ name, entityType: 'person' }),
      ),
      metadata: {
        doi: '10.1109/CVPR.2016.90',
        conference: 'CVPR',
        pages: '770–778',
        keywords: ['resnet', 'testescishelf', runId],
      },
    },
    thesis: tcc('Tese sintética', {
      documentType: 'thesis',
      metadata: {
        institution: 'UFAM — MASSA DE TESTE',
        program: 'Computação — TESTE',
        degree: 'doctorate',
        advisor: { name: `Orientador não coautor ${runId}` },
      },
    }),
    dissertation: tcc('Dissertação sintética', {
      documentType: 'dissertation',
      metadata: {
        institution: 'UFAM — MASSA DE TESTE',
        program: 'Computação — TESTE',
        degree: 'masters',
      },
    }),
    undergraduate_thesis: tcc('TCC sintético aprovado'),
    technical_report: tcc('Relatório técnico sintético', {
      documentType: 'technical_report',
      authors: [
        {
          name: `Instituição responsável — TESTE ${runId}`,
          entityType: 'organization',
        },
      ],
      metadata: {
        organization: 'UFAM — MASSA DE TESTE',
        reportNumber: 'AV2-TESTE-01',
        version: 'v1',
      },
    }),
    experimental_protocol: tcc('Protocolo experimental sintético', {
      documentType: 'experimental_protocol',
      year: undefined,
      metadata: {
        laboratory: 'Laboratório — MASSA DE TESTE',
        version: 'v1',
        protocolDate: '2026-11-29',
        equipment: ['Equipamento de teste'],
        variables: ['Temperatura de teste'],
      },
    }),
  };
  for (const [type, payload] of Object.entries(typePayloads)) {
    await test(
      `TYPE-${type}`,
      ['RF02', 'RF04', 'RF06', 'RN01', 'RN05', 'RN06'],
      `Cadastro, PDF e aprovação: ${type}`,
      'Upload mantém quarentena; revisão explícita aprova campos mínimos do tipo',
      async () => {
        let record;
        if (type === 'journal_article') {
          const responses = await Promise.all([
            http('POST', '/documents', payload, [201, 409]),
            http('POST', '/documents', payload, [201, 409]),
          ]);
          assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
          const created = responses.find((r) => r.status === 201).body;
          manifest.documents[type] = {
            id: created.id,
            title: payload.title,
            type,
            folderKey: 'types',
          };
          await checkpoint();
          await http(
            'PUT',
            `/folders/${folder('types')}/documents/${created.id}`,
            undefined,
            204,
          );
          record = await get(created.id);
          assert.equal(record.normalizedDoi, '10.1038/s41586-020-2649-2');
        } else record = await create(type, payload, 'types');
        const filename =
          type === 'journal_article'
            ? 'numpy-real.pdf'
            : type === 'conference_paper'
              ? 'resnet-real.pdf'
              : `${type}-sintetico.pdf`;
        if (!manifest.files[filename])
          await savePdf(
            filename,
            samplePdf(payload.title, [
              'Ano: 2026',
              'References',
              '[1] Referencia sintetica de teste.',
            ]),
            'Exemplo sintético identificado; metadados revisados conforme a matriz AV2.',
          );
        assert.equal(
          (await upload(record.id, filename)).validationStatus,
          'quarantine',
        );
        if (['journal_article', 'conference_paper'].includes(type)) {
          const refusal = await http(
            'POST',
            `/documents/${record.id}/approval`,
            { revision: record.revision, reviewed: true },
            409,
          );
          assert.ok(
            refusal.body.validationIssues.some(
              (issue) => issue.code === 'DOI_EVIDENCE_REQUIRED',
            ),
          );
        }
        const evidence =
          type === 'journal_article'
            ? 'Teste autorizado simulando revisão do Pesquisador. Título, 26 autores, Nature e DOI conferidos em https://numpy.org/citing-numpy/ e https://arxiv.org/abs/2006.10256. PDF é o preprint relacionado; não há consulta automática ao registro pelo SciShelf.'
            : type === 'conference_paper'
              ? 'Teste autorizado simulando revisão do Pesquisador. Título, autores, CVPR 2016 e DOI conferidos em https://www.cv-foundation.org/openaccess/content_cvpr_2016/html/He_Deep_Residual_Learning_CVPR_2016_paper.html e https://api.crossref.org/works/10.1109/CVPR.2016.90.'
              : undefined;
        const approved = await approve(record.id, evidence);
        assert.equal(approved.validationStatus, 'approved');
        assert.equal(approved.visibility, 'public');
        assert.equal(approved.id, record.id);
        if (type === 'experimental_protocol') {
          assert.equal(approved.year, 2026);
          assert.equal(approved.yearSource, 'protocol_date');
        }
        return {
          id: record.id,
          type,
          file: filename,
          approved,
          doiExistence: evidence
            ? 'Evidência externa obtida pelo executor; não é verificação automática da API.'
            : 'Não exigido para este tipo.',
        };
      },
    );
  }
  const invalidCases = [
    [
      'journal-no-doi',
      { documentType: 'journal_article', metadata: {} },
      'MISSING_DOI',
    ],
    [
      'conference-no-doi',
      { documentType: 'conference_paper', metadata: { isbn: '9780000000000' } },
      'MISSING_DOI',
    ],
    [
      'invalid-doi',
      { documentType: 'journal_article', metadata: { doi: 'nao-e-um-doi' } },
      'INVALID_DOI_SYNTAX',
    ],
    ['no-title', { title: undefined }, 'MISSING_TITLE'],
    ['no-authors', { authors: [] }, 'MISSING_AUTHOR'],
    [
      'thesis-no-institution',
      {
        documentType: 'thesis',
        metadata: { program: 'Teste', degree: 'doctorate' },
      },
      'MISSING_REQUIRED_FIELD',
    ],
    [
      'thesis-no-program',
      {
        documentType: 'thesis',
        metadata: { institution: 'Teste', degree: 'doctorate' },
      },
      'MISSING_REQUIRED_FIELD',
    ],
    [
      'thesis-wrong-degree',
      {
        documentType: 'thesis',
        metadata: { institution: 'Teste', program: 'Teste', degree: 'masters' },
      },
      'INVALID_DEGREE',
    ],
    [
      'dissertation-wrong-degree',
      {
        documentType: 'dissertation',
        metadata: {
          institution: 'Teste',
          program: 'Teste',
          degree: 'doctorate',
        },
      },
      'INVALID_DEGREE',
    ],
    [
      'tcc-no-course',
      { metadata: { institution: 'Teste' } },
      'MISSING_REQUIRED_FIELD',
    ],
    ['tcc-no-year', { year: undefined }, 'MISSING_YEAR'],
    [
      'report-no-number-version',
      { documentType: 'technical_report', metadata: { organization: 'Teste' } },
      'MISSING_REPORT_IDENTIFIER',
    ],
    [
      'protocol-no-responsible',
      {
        documentType: 'experimental_protocol',
        metadata: { version: 'v1', protocolDate: '2026-11-29' },
      },
      'MISSING_PROTOCOL_RESPONSIBLE',
    ],
    [
      'protocol-no-version',
      {
        documentType: 'experimental_protocol',
        metadata: { laboratory: 'Teste', protocolDate: '2026-11-29' },
      },
      'MISSING_REQUIRED_FIELD',
    ],
    [
      'protocol-no-date',
      {
        documentType: 'experimental_protocol',
        metadata: { laboratory: 'Teste', version: 'v1' },
      },
      'MISSING_PROTOCOL_DATE',
    ],
  ];
  for (const [key, overrides, code] of invalidCases) {
    await test(
      `VALIDATE-${key}`,
      ['RF06', 'RN01', 'RN05', 'RN06'],
      `Impedir aprovação: ${key}`,
      'HTTP 409 com pendência; mantém quarentena',
      async () => {
        const record = await create(key, tcc(`Negativo ${key}`, overrides));
        const response = await http(
          'POST',
          `/documents/${record.id}/approval`,
          { revision: record.revision, reviewed: true },
          409,
        );
        assert.ok(
          response.body.validationIssues?.some((issue) => issue.code === code),
          `Esperada pendência ${code}; recebidas ${JSON.stringify(response.body.validationIssues)}`,
        );
        assert.equal((await get(record.id)).validationStatus, 'quarantine');
        return response.body;
      },
    );
  }
  await test(
    'VALIDATE-REVIEW',
    ['RF06', 'RN05'],
    'Exigir revisão explícita e revisão atual',
    'Sem aceite HTTP 400; revisão antiga HTTP 409',
    async () => {
      const id = requireDoc('identity');
      await http(
        'POST',
        `/documents/${id}/approval`,
        { revision: 0, reviewed: false },
        400,
      );
      await patch(id, { title: `[TESTE ${runId}] Revisão atualizada` });
      await http(
        'POST',
        `/documents/${id}/approval`,
        { revision: 0, reviewed: true },
        409,
      );
    },
  );
  await test(
    'VALIDATE-EDIT-APPROVED',
    ['RF06', 'RNF10'],
    'Editar aprovado exige nova revisão',
    'Volta à quarentena; campo removido impede nova aprovação',
    async () => {
      const record = await create('edit-approved', tcc('Edição de aprovado'));
      await approve(record.id);
      const changed = await patch(record.id, {
        clearMetadata: ['course'],
        title: null,
      });
      assert.equal(changed.validationStatus, 'quarantine');
      assert.equal(changed.title, undefined);
      assert.equal(changed.metadata.course, undefined);
      await http(
        'POST',
        `/documents/${record.id}/approval`,
        { reviewed: true, revision: changed.revision },
        409,
      );
      return changed;
    },
  );
  await test(
    'VALIDATE-PROTOCOL-YEAR',
    ['RF02', 'RN06'],
    'Recalcular ano do protocolo sem sobrepor ano explícito',
    'Data derivada muda; ano explícito prevalece; null restaura derivação',
    async () => {
      const record = await create(
        'protocol-years',
        tcc('Anos do protocolo', {
          documentType: 'experimental_protocol',
          year: undefined,
          metadata: {
            institution: 'UFAM',
            version: 'v1',
            protocolDate: '2025-02-01',
          },
        }),
      );
      assert.equal(
        (await patch(record.id, { metadata: { protocolDate: '2024-02-01' } }))
          .year,
        2024,
      );
      assert.equal(
        (
          await patch(record.id, {
            year: 2001,
            metadata: { protocolDate: '2023-02-01' },
          })
        ).year,
        2001,
      );
      assert.equal((await patch(record.id, { year: null })).year, 2023);
    },
  );
  await test(
    'VALIDATE-NESTED',
    ['RF02', 'RNF07'],
    'Rejeitar formas inválidas e rollback de autores',
    'HTTP 400 e nenhum autor órfão',
    async () => {
      for (const bad of [
        { authors: [[]] },
        { metadata: [] },
        { metadata: { advisor: [] } },
        { metadata: { institution: null } },
        { year: 'abc' },
        { documentType: 'book' },
        { title: 42 },
        { metadata: { keywords: [[]] } },
      ])
        await http(
          'POST',
          '/documents',
          { ...tcc('Entrada inválida'), ...bad },
          400,
        );
      const before = await db
        .collection('authors')
        .countDocuments({ canonicalName: `Autor rollback ${runId}` });
      await http(
        'POST',
        '/documents',
        {
          ...tcc('Rollback'),
          authors: [
            { name: `Autor rollback ${runId}`, entityType: 'person' },
            {
              authorId: 'ffffffffffffffffffffffff',
              name: 'Inexistente',
              entityType: 'person',
            },
          ],
        },
        400,
      );
      assert.equal(
        await db
          .collection('authors')
          .countDocuments({ canonicalName: `Autor rollback ${runId}` }),
        before,
      );
    },
  );
  await test(
    'META-OPTIONAL-REPORT',
    ['RF02', 'RNF08', 'AV2 §1.4.2'],
    'Persistir departamento e projeto opcionais de relatório',
    'Metadados opcionais documentados são armazenados',
    async () => {
      const id = requireDoc('technical_report');
      const response = await http('PATCH', `/documents/${id}/metadata`, {
        revision: (await get(id)).revision,
        metadata: {
          department: 'Departamento de teste',
          project: 'Projeto de teste',
        },
      });
      assert.equal(response.body.metadata.department, 'Departamento de teste');
    },
  );
  await test(
    'META-OPTIONAL-PROTOCOL',
    ['RF02', 'RNF08', 'AV2 §1.4.2'],
    'Persistir materiais e etapas opcionais de protocolo',
    'Campos opcionais documentados são armazenados',
    async () => {
      const id = requireDoc('experimental_protocol');
      await http('PATCH', `/documents/${id}/metadata`, {
        revision: (await get(id)).revision,
        metadata: {
          materials: ['Amostra de teste'],
          steps: ['Etapa de teste'],
        },
      });
    },
  );
  await test(
    'PDF-UPLOAD-VALID',
    ['RF04', 'RF05', 'RF07', 'RNF10'],
    'Enviar PDF sintético completo sem aprovar automaticamente',
    'GridFS ready, sugestões e referências pendentes',
    async () => {
      const record = await create(
        'pdf-complete',
        tcc('PDF sintético para extração', {
          title: undefined,
          authors: [],
          metadata: {},
        }),
        'pdf',
      );
      const uploaded = await upload(record.id, 'completo-sintetico.pdf');
      assert.equal(uploaded.storageStatus, 'ready');
      assert.equal(uploaded.validationStatus, 'quarantine');
      const value = await waitFor(
        record.id,
        (d) => d.extraction.metadataStatus !== 'pending',
      );
      assert.equal(value.document.extraction.metadataStatus, 'completed');
      assert.equal(value.document.title, undefined); // Suggestions are not applied silently.
      assert.ok(value.document.extraction.suggestions.authorNames.length);
      const references = (
        await http('GET', `/documents/${record.id}/citations`)
      ).body;
      assert.ok(
        references.candidates.some(
          (c) => c.origin === 'extracted' && c.status === 'pending',
        ),
      );
      assert.equal(references.citations.length, 0);
      return {
        id: record.id,
        extraction: value.document.extraction,
        elapsedMs: value.elapsedMs,
        references,
      };
    },
  );
  await test(
    'PDF-REVIEW-SUGGESTIONS',
    ['RF05', 'RF06'],
    'Aplicar sugestões somente após revisão',
    'PATCH persiste sugestões, continua em quarentena',
    async () => {
      const id = requireDoc('pdf-complete'),
        record = await get(id),
        s = record.extraction.suggestions;
      const updated = await patch(id, {
        title: s.title,
        year: s.year,
        authors: s.authorNames.map((name) => ({ name, entityType: 'person' })),
        metadata: s.metadata,
      });
      assert.equal(updated.title, s.title);
      assert.equal(updated.validationStatus, 'quarantine');
      return updated;
    },
  );
  await test(
    'PDF-PARTIAL',
    ['RF05', 'RNF10'],
    'Registrar extração parcial',
    'Título e ano sugeridos; autoria faltante não é inventada',
    async () => {
      const record = await create(
        'pdf-partial',
        tcc('PDF com metadados parciais'),
        'pdf',
      );
      await upload(record.id, 'parcial-sintetico.pdf');
      const { document } = await waitFor(
        record.id,
        (d) => d.extraction.metadataStatus !== 'pending',
      );
      assert.equal(document.extraction.metadataStatus, 'partial');
      assert.equal(document.validationStatus, 'quarantine');
      return document.extraction;
    },
  );
  await test(
    'PDF-NO-TEXT',
    ['RF05', 'RNF10'],
    'PDF de imagem sem camada textual',
    'Falha registrada e preenchimento manual disponível, sem aprovação',
    async () => {
      const record = await create(
        'pdf-image',
        tcc('PDF de imagem: preencher manualmente'),
        'pdf',
      );
      await upload(record.id, 'imagem-sem-texto.pdf');
      const { document } = await waitFor(
        record.id,
        (d) => d.extraction.referencesStatus !== 'pending',
      );
      assert.equal(document.extraction.referencesErrorCode, 'NO_TEXT_LAYER');
      assert.equal(document.validationStatus, 'quarantine');
      return document.extraction;
    },
  );
  await test(
    'PDF-RETRY-EXTRACTION',
    ['RF05', 'RNF13'],
    'Repetir extração que falhou',
    'HTTP 202; reprocessa sem inventar texto nem aprovar',
    async () => {
      const id = requireDoc('pdf-image');
      await http('POST', `/documents/${id}/extraction`, undefined, 202);
      const { document } = await waitFor(
        id,
        (d) => d.extraction.referencesStatus === 'failed',
      );
      assert.equal(document.validationStatus, 'quarantine');
      return document.extraction;
    },
  );
  await test(
    'PDF-BYTES',
    ['RF07'],
    'Visualizar e baixar os mesmos bytes',
    'SHA-256 e tamanho iguais ao arquivo original; download como anexo',
    async () => {
      const id = requireDoc('pdf-complete'),
        original = await readFile(join(pdfDirectory, 'completo-sintetico.pdf'));
      const inline = await http('GET', `/documents/${id}/file`),
        download = await http('GET', `/documents/${id}/file?download=1`);
      assert.deepEqual(inline.body, original);
      assert.deepEqual(download.body, original);
      assert.match(inline.headers['content-disposition'], /^inline/);
      assert.match(download.headers['content-disposition'], /^attachment/);
      assert.equal((await get(id)).contentHash, hash(original));
      return { bytes: original.length, sha256: hash(original) };
    },
  );
  await test(
    'PDF-REJECT-NONPDF',
    ['RF04'],
    'Rejeitar texto disfarçado de PDF',
    'HTTP 400 e sem arquivo no GridFS',
    async () => {
      const record = await create(
        'pdf-invalid',
        tcc('Tentativa de arquivo inválido'),
        'pdf',
      );
      await upload(record.id, 'falso.pdf', Buffer.from('Isto nao e PDF'), 400);
      assert.equal(
        await db
          .collection('fs.files')
          .countDocuments({ 'metadata.documentId': oid(record.id) }),
        0,
      );
    },
  );
  await test(
    'PDF-LIMIT',
    ['RF04', 'README'],
    'Rejeitar arquivo acima de 25 MiB',
    'HTTP 413 e sem arquivo associado',
    async () => {
      const id = requireDoc('pdf-invalid');
      await upload(
        id,
        'grande.pdf',
        Buffer.alloc(25 * 1024 * 1024 + 1, 32),
        413,
      );
      assert.equal((await get(id)).fileId, undefined);
    },
  );
  await test(
    'PDF-MULTIPART',
    ['RF04'],
    'Rejeitar envio vazio ou campo multipart incorreto',
    'HTTP 400',
    async () => {
      const id = requireDoc('pdf-invalid');
      await http('POST', `/documents/${id}/file`, new FormData(), 400);
      const data = new FormData();
      data.set('arquivo', new File(['%PDF-1.4'], 'a.pdf'));
      await http('POST', `/documents/${id}/file`, data, 400);
    },
  );
  await test(
    'PDF-DUPLICATE',
    ['RF04', 'RN04'],
    'Impedir segundo arquivo no mesmo cadastro',
    'HTTP 409 sem substituir os bytes existentes',
    async () => {
      await upload(
        requireDoc('pdf-complete'),
        'completo-sintetico.pdf',
        undefined,
        409,
      );
    },
  );
  await test(
    'PDF-UNAVAILABLE',
    ['RF07'],
    'Indicar indisponibilidade quando não há PDF',
    'HTTP 409 e sem entregar bytes de outro documento',
    async () => {
      await http(
        'GET',
        `/documents/${requireDoc('identity')}/file`,
        undefined,
        409,
      );
    },
  );
  await test(
    'PDF-SAME-BYTES-DIFFERENT-DOCS',
    ['RN04', 'RF04'],
    'Bytes iguais não fundem obras automaticamente',
    'IDs e fileIds distintos, mesmo hash',
    async () => {
      const a = await create(
        'same-bytes-a',
        tcc('Obra sintética A com mesmos bytes'),
        'shared',
      );
      const b = await create(
        'same-bytes-b',
        tcc('Obra sintética B com mesmos bytes'),
        'shared',
      );
      const x = await upload(a.id, 'completo-sintetico.pdf'),
        y = await upload(b.id, 'completo-sintetico.pdf');
      assert.notEqual(x.id, y.id);
      assert.notEqual(x.fileId, y.fileId);
      assert.equal(x.contentHash, y.contentHash);
      return { a: x.id, b: y.id, hash: x.contentHash };
    },
  );
  await test(
    'FOLDER-MANY-TO-MANY',
    ['RF09', 'RN03', 'RN08'],
    'Associar em duas pastas e repetir par concorrentemente',
    'Um vínculo por par e um único PDF do documento',
    async () => {
      const id = requireDoc('pdf-complete'),
        path = `/folders/${folder('shared')}/documents/${id}`;
      await Promise.all([
        http('PUT', path, undefined, 204),
        http('PUT', path, undefined, 204),
      ]);
      assert.equal(
        await db.collection('folder_documents').countDocuments({
          folderId: oid(folder('shared')),
          documentId: oid(id),
        }),
        1,
      );
      const a = (
        await http('GET', `/folders/${folder('pdf')}/documents`)
      ).body.items.find((i) => i.document.id === id);
      const b = (
        await http('GET', `/folders/${folder('shared')}/documents`)
      ).body.items.find((i) => i.document.id === id);
      assert.equal(a.document.fileId, b.document.fileId);
      assert.equal(
        await db
          .collection('fs.files')
          .countDocuments({ 'metadata.documentId': oid(id) }),
        1,
      );
      return { documentId: id, fileId: a.document.fileId };
    },
  );
  await test(
    'FOLDER-UNLINK',
    ['RF09', 'RN03'],
    'Remover associação sem excluir documento nem outra pasta',
    'Documento e PDF continuam disponíveis na outra pasta',
    async () => {
      const id = requireDoc('pdf-complete');
      await http(
        'DELETE',
        `/folders/${folder('shared')}/documents/${id}`,
        undefined,
        204,
      );
      assert.equal(
        await db.collection('folder_documents').countDocuments({
          folderId: oid(folder('pdf')),
          documentId: oid(id),
        }),
        1,
      );
      assert.equal((await get(id)).storageStatus, 'ready');
    },
  );
  await test(
    'FOLDER-YEAR-TYPE',
    ['RF09', 'Q04'],
    'Combinar filtros por tipo e intervalo de ano',
    'Só documentos do tipo e período solicitado; ano ausente não corresponde',
    async () => {
      const a = await create(
        'folder-year-a',
        tcc('Filtro 2024', { year: 2024 }),
        'pages',
      );
      await create(
        'folder-year-b',
        tcc('Filtro 2025', { year: 2025 }),
        'pages',
      );
      await create(
        'folder-no-year',
        tcc('Filtro sem ano', { year: undefined }),
        'pages',
      );
      const response = (
        await http(
          'GET',
          `/folders/${folder('pages')}/documents?documentType=undergraduate_thesis&fromYear=2024&toYear=2024`,
        )
      ).body;
      assert.deepEqual(
        response.items.map((i) => i.document.id),
        [a.id],
      );
      await http(
        'GET',
        `/folders/${folder('pages')}/documents?fromYear=2026&toYear=2020`,
        undefined,
        400,
      );
      return response;
    },
  );
  await test(
    'FOLDER-TIE-ORDER',
    ['Q04', 'AV2 §4.2.4'],
    'Desempate de associações pelo ID crescente',
    'Mesmo addedAt: _id crescente conforme AV2',
    async () => {
      await db
        .collection('folder_documents')
        .updateMany(
          { folderId: oid(folder('pages')) },
          { $set: { addedAt: new Date('2026-11-29T00:00:00Z') } },
        );
      const actual = (
        await http('GET', `/folders/${folder('pages')}/documents`)
      ).body.items.map((i) => i.id);
      assert.deepEqual(actual, [...actual].sort());
      return { actual };
    },
    'API e MongoDB reais; empate de horário preparado somente nos vínculos de teste',
  );
  await test(
    'AUTHORS-HOMONYMS',
    ['RF10', 'Q05'],
    'Homônimos não são fundidos pelo nome',
    'Duas identidades e escolha por authorId',
    async () => {
      const name = `Homônimo de teste ${runId}`;
      const a = await create(
        'homonym-a',
        tcc('Homônimo A', { authors: [{ name, entityType: 'person' }] }),
      );
      const b = await create(
        'homonym-b',
        tcc('Homônimo B', { authors: [{ name, entityType: 'person' }] }),
      );
      assert.notEqual(a.authors[0].authorId, b.authors[0].authorId);
      const identities = (
        await http('GET', `/authors?name=${encodeURIComponent(name)}`)
      ).body;
      assert.equal(identities.items.length, 2);
      return identities;
    },
  );
  await test(
    'AUTHORS-ENTITY-TYPE',
    ['RF02', 'Q03'],
    'Impedir tipo incompatível com identidade de autoria',
    'HTTP 400 ao usar pessoa como organização',
    async () => {
      await http(
        'POST',
        '/documents',
        tcc('Tipo de autoria inválido', {
          authors: [{ ...person('Alice'), entityType: 'organization' }],
        }),
        400,
      );
    },
  );
  const graph = {};
  await test(
    'GRAPH-SEED',
    ['RF01', 'RF08', 'RF12'],
    'Preparar grafo controlado com ciclo, quarentena e quatro saltos',
    'Obras e citações de teste persistidas para inspeção',
    async () => {
      const configurations = [
        ['root', 'Raiz Alice', 2020, [person('Alice')]],
        ['one', 'Primeiro salto antigo', 2021, [person('Bruno')]],
        ['two', 'Segundo salto', 2022, [person('Carla')]],
        ['three', 'Terceiro salto', 2023, [person('Diego')]],
        ['four', 'Quarto salto fora do limite', 2024, [person('Elisa')]],
        ['newer', 'Primeiro salto recente', 2025, [person('Fabio')]],
        ['hidden', 'Intermediário em quarentena', 2026, [person('Gina')]],
        ['beyond-hidden', 'Atrás da quarentena', 2026, [person('Helena')]],
        ['historical', 'Intermediário histórico', 2019, [person('Igor')]],
        ['beyond-history', 'Atrás do histórico', 2018, [person('Joana')]],
      ];
      for (const [key, title, year, authors] of configurations) {
        const record = await create(
          `graph-${key}`,
          tcc(title, { year, authors }),
          'network',
        );
        graph[key] = record.id;
        if (key !== 'hidden') await approve(record.id);
      }
      for (const [from, to] of [
        ['one', 'root'],
        ['two', 'one'],
        ['three', 'two'],
        ['four', 'three'],
        ['root', 'three'],
        ['newer', 'root'],
        ['hidden', 'root'],
        ['beyond-hidden', 'hidden'],
        ['historical', 'root'],
        ['beyond-history', 'historical'],
      ])
        await cite(`${from}->${to}`, graph[from], graph[to]);
      graph.external = await cite('externa', graph.root, null, {
        rawReference: `Referência externa sintética ${runId}`,
        title: 'Obra externa de teste sem destino cadastrado',
      });
      return graph;
    },
  );
  await test(
    'CITATION-MANUAL',
    ['RF08', 'RN10'],
    'Corrigir candidato e exigir revisão atual',
    'Sem revisão 400; revisão antiga 409; corrigido ainda pendente',
    async () => {
      const source = graph.root,
        endpoint = `/documents/${source}/citations`;
      const c = (
        await http(
          'POST',
          `${endpoint}/candidates`,
          { rawReference: 'Referência sintética inicial' },
          201,
        )
      ).body;
      await http(
        'POST',
        `${endpoint}/candidates/${c.id}/confirmation`,
        { reviewed: false },
        400,
      );
      const edited = (
        await http('PATCH', `${endpoint}/candidates/${c.id}`, {
          rawReference: 'Referência sintética corrigida',
          title: 'Obra de teste corrigida',
        })
      ).body;
      await http(
        'POST',
        `${endpoint}/candidates/${c.id}/confirmation`,
        { reviewed: true, updatedAt: '2000-01-01T00:00:00.000Z' },
        409,
      );
      assert.equal(edited.status, 'pending');
      return edited;
    },
  );
  await test(
    'CITATION-REJECTION',
    ['RF08', 'RN10'],
    'Rejeitar candidato sem criar citação',
    'Estado rejected e número de arestas não aumenta',
    async () => {
      const endpoint = `/documents/${graph.root}/citations`,
        before = await db
          .collection('citations')
          .countDocuments({ citingDocumentId: oid(graph.root) });
      const c = (
        await http(
          'POST',
          `${endpoint}/candidates`,
          { rawReference: `Referência a rejeitar ${runId}` },
          201,
        )
      ).body;
      const rejected = (
        await http('POST', `${endpoint}/candidates/${c.id}/rejection`, {
          reviewed: true,
          updatedAt: c.updatedAt,
        })
      ).body;
      assert.equal(rejected.status, 'rejected');
      assert.equal(
        await db
          .collection('citations')
          .countDocuments({ citingDocumentId: oid(graph.root) }),
        before,
      );
      await http(
        'PATCH',
        `${endpoint}/candidates/${c.id}`,
        { rawReference: 'Não deve alterar' },
        409,
      );
      return rejected;
    },
  );
  await test(
    'CITATION-CONFIRM-IDEMPOTENT',
    ['RF08', 'RN10'],
    'Repetir confirmação conserva a mesma aresta externa',
    'Mesmo citationId; destino continua nulo; snapshot e origem preservados',
    async () => {
      const c = graph.external,
        endpoint = `/documents/${graph.root}/citations`;
      const again = (
        await http(
          'POST',
          `${endpoint}/candidates/${c.candidateId}/confirmation`,
          { reviewed: true },
        )
      ).body;
      assert.equal(again.citationId, c.citationId);
      const stored = await db
        .collection('citations')
        .findOne({ _id: oid(c.citationId) });
      assert.equal(stored.citedDocumentId, null);
      assert.equal(stored.origin, 'manual');
      assert.ok(stored.confirmedAt);
      return stored;
    },
  );
  await test(
    'CITATION-SUGGEST-RESOLVE',
    ['RF08', 'RN09'],
    'Sugerir destino por DOI e resolver após confirmação',
    'DOI normalizado sugere a obra; vínculo guarda evidência',
    async () => {
      const source = graph.two,
        c = await cite('destino-numpy', source, null, {
          rawReference: 'Harris et al. Array programming with NumPy. 2020.',
          doi: 'https://doi.org/10.1038/S41586-020-2649-2',
          title: 'Array programming with NumPy',
        }),
        endpoint = `/documents/${source}/citations/${c.citationId}`;
      const suggestions = (await http('GET', `${endpoint}/suggestions`)).body;
      assert.ok(
        suggestions.some((s) => s.id === requireDoc('journal_article')),
      );
      await http('PATCH', `${endpoint}/destination`, {
        documentId: requireDoc('journal_article'),
        evidence:
          'Referência sintética da massa de teste resolvida para a publicação real conferida.',
      });
      const duplicate = await cite('duplicado-numpy', source, null, {
        rawReference: 'Outra referência para a mesma obra real',
        doi: '10.1038/s41586-020-2649-2',
      });
      await http(
        'PATCH',
        `/documents/${source}/citations/${duplicate.citationId}/destination`,
        {
          documentId: requireDoc('journal_article'),
          evidence: 'Teste de par duplicado',
        },
        409,
      );
      assert.equal(
        (
          await db
            .collection('citations')
            .findOne({ _id: oid(duplicate.citationId) })
        ).citedDocumentId,
        null,
      );
      return { suggestions, duplicate };
    },
  );
  await test(
    'CITATION-INVALID',
    ['RF08'],
    'Rejeitar referência vazia, autor inválido e autorreferência',
    'HTTP 400',
    async () => {
      const endpoint = `/documents/${graph.root}/citations`;
      for (const body of [
        {},
        { rawReference: '   ' },
        { rawReference: 'Teste', authors: [[]] },
        { title: 'Teste', doi: 'invalido' },
      ])
        await http('POST', `${endpoint}/candidates`, body, 400);
      const c = await cite('autorreferência', graph.root, null, {
        rawReference: 'Tentativa sintética de destino igual à origem',
      });
      await http(
        'PATCH',
        `${endpoint}/${c.citationId}/destination`,
        { documentId: graph.root, evidence: 'Teste' },
        400,
      );
      await http(
        'PATCH',
        `${endpoint}/${c.citationId}/destination`,
        { documentId: graph.one, evidence: '   ' },
        400,
      );
    },
  );
  const authorId = manifest.authors.Alice?.id;
  await test(
    'GRAPH-Q01-VISIBILITY',
    ['RF01', 'RN11', 'Q01'],
    'Q01 retorna citantes elegíveis e omite quarentena',
    'Citantes aprovados presentes, oculto ausente em nós, snapshots e contagens',
    async () => {
      const result = (
        await http('GET', `/search/documents/${graph.root}/cited-by`)
      ).body;
      assert.ok(result.nodes.some((n) => n.id === graph.one));
      assert.ok(result.nodes.some((n) => n.id === graph.newer));
      assert.ok(!JSON.stringify(result).includes(graph.hidden));
      assert.equal(result.examinedEdges, undefined);
      return result;
    },
  );
  await test(
    'GRAPH-Q01-ORDER',
    ['Q01', 'AV2 §4.2.1'],
    'Q01 ordena citantes por ano decrescente',
    'Citante de 2025 precede citante de 2021',
    async () => {
      const nodes = (
        await http('GET', `/search/documents/${graph.root}/cited-by`)
      ).body.nodes;
      assert.ok(
        nodes.findIndex((n) => n.id === graph.newer) <
          nodes.findIndex((n) => n.id === graph.one),
        'Citantes retornados na ordem de criação/aresta, não por ano decrescente.',
      );
      return nodes;
    },
  );
  await test(
    'GRAPH-Q01-FIELDS',
    ['Q01', 'AV2 §4.2.1'],
    'Q01 fornece autoria, tipo e ano previstos',
    'Nó citante contém authors, documentType e year',
    async () => {
      const result = (
        await http('GET', `/search/documents/${graph.root}/cited-by`)
      ).body;
      const node = result.nodes.find((n) => n.id === graph.one);
      assert.ok(
        node.authors && node.documentType && node.year,
        'A resposta contém id, title, distance e historical; faltam autoria, tipo e ano.',
      );
    },
  );
  for (const depth of [1, 2, 3])
    await test(
      `GRAPH-Q02-DEPTH-${depth}`,
      ['RF01', 'RF12', 'Q02', 'RN11'],
      `Q02: menor distância em ${depth} salto(s)`,
      'Respeita profundidade, evita ciclo e não atravessa quarentena',
      async () => {
        const result = (
          await http(
            'GET',
            `/search/authors/${authorId}/cited-by?depth=${depth}`,
          )
        ).body;
        const byId = new Map(result.nodes.map((n) => [n.id, n.distance]));
        assert.equal(byId.get(graph.root), 0);
        assert.equal(byId.get(graph.one), 1);
        if (depth >= 2) assert.equal(byId.get(graph.two), 2);
        else assert.ok(!byId.has(graph.two));
        if (depth >= 3) assert.equal(byId.get(graph.three), 3);
        else assert.ok(!byId.has(graph.three));
        assert.ok(!byId.has(graph.four));
        assert.ok(!byId.has(graph.hidden));
        assert.ok(!byId.has(graph['beyond-hidden']));
        assert.equal(
          new Set(result.nodes.map((n) => n.id)).size,
          result.nodes.length,
        );
        return result;
      },
    );
  await test(
    'GRAPH-Q02-INVALID-DEPTH',
    ['Q02', 'RNF02'],
    'Rejeitar profundidade fora de 1–3',
    'HTTP 400 para zero, quatro e texto',
    async () => {
      for (const depth of ['0', '4', 'x'])
        await http(
          'GET',
          `/search/authors/${authorId}/cited-by?depth=${depth}`,
          undefined,
          400,
        );
    },
  );
  await test(
    'GRAPH-Q02-PAGINATION',
    ['Q02', 'AV2 §4.2.2'],
    'Paginação materializada de rede em páginas de 20',
    'Contrato aceita página/token e não retorna tudo de uma vez',
    async () => {
      const response = await http(
        'GET',
        `/search/authors/${authorId}/cited-by?depth=3&page=1`,
      );
      assert.ok(
        response.body.nextToken !== undefined || response.body.page === 1,
        'Não há contrato de paginação/token na resposta.',
      );
    },
  );
  await test(
    'GRAPH-QUARANTINE-ROOT',
    ['RN11', 'Q01'],
    'Raiz em quarentena nunca aprovada é inelegível',
    'HTTP 404 mesmo com historical=true',
    async () => {
      for (const suffix of ['', '?historical=true'])
        await http(
          'GET',
          `/search/documents/${graph.hidden}/cited-by${suffix}`,
          undefined,
          404,
        );
    },
  );
  await test(
    'COAUTHORS-SEED',
    ['RF01', 'Q03'],
    'Preparar coautorias compartilhadas sem usar orientador',
    'Alice compartilha duas obras com B e uma com C',
    async () => {
      const b = await create(
        'coauthor-b',
        tcc('Identidade B', { authors: [person('Beatriz')] }),
        'network',
      );
      manifest.authors.Beatriz = {
        id: b.authors[0].authorId,
        name: b.authors[0].nameSnapshot,
      };
      const c = await create(
        'coauthor-c',
        tcc('Identidade C', { authors: [person('Clara')] }),
        'network',
      );
      manifest.authors.Clara = {
        id: c.authors[0].authorId,
        name: c.authors[0].nameSnapshot,
      };
      for (const [key, others] of [
        ['shared-c', [person('Clara')]],
        ['shared-b1', [person('Beatriz')]],
        ['shared-b2', [person('Beatriz')]],
      ]) {
        const record = await create(
          key,
          tcc(`Coautoria ${key}`, {
            authors: [person('Alice'), ...others],
            metadata: {
              ...tcc('').metadata,
              advisor: { name: `Orientador de teste ${runId}` },
            },
          }),
          'network',
        );
        await approve(record.id);
      }
      await create(
        'hidden-coauthor',
        tcc('Coautoria em quarentena', {
          authors: [person('Alice'), person('Oculta')],
        }),
        'network',
      );
    },
  );
  await test(
    'COAUTHORS-ELIGIBILITY',
    ['RF01', 'RF12', 'Q03', 'RN11'],
    'Coautoria deriva de obras aprovadas e exclui orientador',
    'B tem duas obras; C tem uma; orientador e quarentena ausentes',
    async () => {
      const result = (
        await http('GET', `/search/authors/${authorId}/coauthors`)
      ).body;
      assert.equal(
        result.items.find((a) => a.id === manifest.authors.Beatriz.id).works
          .length,
        2,
      );
      assert.equal(
        result.items.find((a) => a.id === manifest.authors.Clara.id).works
          .length,
        1,
      );
      assert.ok(!JSON.stringify(result).includes('Orientador de teste'));
      assert.ok(!JSON.stringify(result).includes('Oculta'));
      return result;
    },
  );
  await test(
    'COAUTHORS-ORDER-COUNT',
    ['Q03', 'AV2 §4.2.3'],
    'Ordenar coautores por quantidade e informar contagem',
    'B (duas obras) precede C (uma obra), count explícito',
    async () => {
      const result = (
        await http('GET', `/search/authors/${authorId}/coauthors`)
      ).body;
      assert.ok(
        result.items.findIndex((a) => a.id === manifest.authors.Beatriz.id) <
          result.items.findIndex((a) => a.id === manifest.authors.Clara.id),
        'Coautores não estão ordenados pela quantidade de trabalhos em comum.',
      );
      assert.equal(
        result.items.find((a) => a.id === manifest.authors.Beatriz.id).count,
        2,
      );
    },
  );
  await test(
    'SEARCH-METADATA',
    ['RF10', 'Q05'],
    'Buscar por cada metadado específico permitido',
    'Documento alvo é retornado por igualdade exata',
    async () => {
      const keys = {
        journal: 'journal_article',
        conference: 'conference_paper',
        institution: 'undergraduate_thesis',
        program: 'thesis',
        course: 'undergraduate_thesis',
        organization: 'technical_report',
        reportNumber: 'technical_report',
        version: 'experimental_protocol',
      };
      const checks = [];
      for (const [key, type] of Object.entries(keys)) {
        const target = await get(requireDoc(type)),
          value = target.metadata[key];
        const response = (
          await http(
            'GET',
            `/search/documents?${new URLSearchParams({ [key]: value, documentType: type })}`,
          )
        ).body;
        assert.ok(
          response.items.some((d) => d.id === target.id),
          `${key} não retornou ${target.id}`,
        );
        checks.push({ key, value, id: target.id });
      }
      return checks;
    },
  );
  await test(
    'SEARCH-CONJUNCTION',
    ['RF10', 'Q05'],
    'Combinar texto, ano, tipo, autor e metadados com AND',
    'Correspondência positiva e zero resultados para metadado incompatível',
    async () => {
      const query = new URLSearchParams({
        q: 'numpy',
        doi: 'https://doi.org/10.1038/S41586-020-2649-2',
        year: '2020',
        documentType: 'journal_article',
        journal: 'Nature',
        authorId: (await get(requireDoc('journal_article'))).authors[0]
          .authorId,
      });
      assert.deepEqual(
        (await http('GET', `/search/documents?${query}`)).body.items.map(
          (d) => d.id,
        ),
        [requireDoc('journal_article')],
      );
      query.set('journal', 'Inexistente — TESTE');
      assert.equal(
        (await http('GET', `/search/documents?${query}`)).body.total,
        0,
      );
    },
  );
  await test(
    'SEARCH-KEYWORDS-EMPTY',
    ['RF10', 'Q05'],
    'Busca textual por palavra-chave e ausência de correspondência',
    'Termo em keywords encontra; termo inexistente retorna lista vazia',
    async () => {
      assert.ok(
        (await http('GET', '/search/documents?q=testescishelf')).body.items
          .length > 0,
      );
      const result = (
        await http(
          'GET',
          `/search/documents?q=ausente${runId.replace(/-/g, '')}`,
        )
      ).body;
      assert.equal(result.total, 0);
    },
  );
  await test(
    'SEARCH-WHITELIST',
    ['RF10', 'RN11', 'Q05'],
    'Cliente não desativa visibilidade nem injeta caminhos',
    'HTTP 400 em parâmetros não permitidos',
    async () => {
      for (const query of [
        'visibility=restricted',
        'validationStatus=quarantine',
        'deletedAt=null',
        'metadata.foo=bar',
        'doi[$ne]=x',
        'authorId=invalid',
      ])
        await http('GET', `/search/documents?${query}`, undefined, 400);
    },
  );
  await test(
    'SEARCH-CATALOG-VISIBILITY',
    ['RN11', 'RNF09'],
    'Catálogo principal exclui todos os exemplos em quarentena',
    'Apenas approved/public/deletedAt=null',
    async () => {
      const response = (await http('GET', '/search/documents?q=testescishelf'))
        .body;
      assert.ok(
        response.items.every(
          (d) =>
            d.validationStatus === 'approved' &&
            d.visibility === 'public' &&
            d.deletedAt === null,
        ),
      );
      const quarantine = (
        await http(
          'GET',
          `/documents/quarantine?authorId=${authorId}&limit=100`,
        )
      ).body;
      assert.ok(
        quarantine.items.every(
          (d) =>
            d.validationStatus === 'quarantine' &&
            d.visibility === 'restricted',
        ),
      );
      return {
        catalogTotal: response.total,
        quarantineTotal: quarantine.total,
      };
    },
  );
  await test(
    'PAGINATION-SEED',
    ['RF03', 'RF09', 'RF10'],
    'Preparar mais de vinte documentos para paginação',
    '23 cadastros aprovados ligados à mesma pasta',
    async () => {
      for (let i = 0; i < 23; i++) {
        const record = await create(
          `page-${i}`,
          tcc(
            `Pagina auditpage${runId.replace(/-/g, '')} ${String(i).padStart(2, '0')}`,
            { year: 2020 + (i % 6) },
          ),
          'pages',
        );
        await approve(record.id);
      }
      return { count: 23, folderId: folder('pages') };
    },
  );
  await test(
    'PAGINATION-Q04-Q05',
    ['Q04', 'Q05'],
    'Paginar pastas e catálogo de 20 em 20 sem repetição',
    'Primeira página 20; próxima distinta; totais consistentes',
    async () => {
      const q = `q=auditpage${runId.replace(/-/g, '')}`;
      const a = (await http('GET', `/search/documents?${q}&page=1`)).body,
        b = (await http('GET', `/search/documents?${q}&page=2`)).body;
      assert.equal(a.items.length, 20);
      assert.equal(b.items.length, 3);
      assert.equal(a.total, 23);
      assert.equal(new Set([...a.items, ...b.items].map((d) => d.id)).size, 23);
      const fa = (
          await http('GET', `/folders/${folder('pages')}/documents?page=1`)
        ).body,
        fb = (await http('GET', `/folders/${folder('pages')}/documents?page=2`))
          .body;
      assert.equal(fa.items.length, 20);
      assert.equal(
        new Set([...fa.items, ...fb.items].map((d) => d.id)).size,
        fa.total,
      );
      for (const query of ['page=0', 'page=x', 'limit=101'])
        await http('GET', `/search/documents?${query}`, undefined, 400);
      return { catalog: a.total, folder: fa.total };
    },
  );
  await test(
    'SEARCH-YEAR-ORDER',
    ['Q05'],
    'Ordenar busca sem texto por ano decrescente e ID crescente',
    'Ordem determinística',
    async () => {
      const response = (
        await http('GET', `/search/documents?authorId=${authorId}`)
      ).body;
      const expected = [...response.items].sort(
        (a, b) => (b.year ?? -1) - (a.year ?? -1) || a.id.localeCompare(b.id),
      );
      assert.deepEqual(
        response.items.map((d) => d.id),
        expected.map((d) => d.id),
      );
    },
  );
  await test(
    'DELETE-HISTORY',
    ['RF11', 'RN02', 'RN09', 'RNF06'],
    'Excluir intermediário aprovado sem perder citações e snapshots',
    'Tombstone preservado; links removidos; não atravessa histórico',
    async () => {
      const id = graph.historical;
      const before = await db
        .collection('citations')
        .find({
          $or: [{ citingDocumentId: oid(id) }, { citedDocumentId: oid(id) }],
        })
        .toArray();
      await upload(id, 'completo-sintetico.pdf');
      await http('DELETE', `/documents/${id}`, undefined, 204);
      await http('GET', `/documents/${id}`, undefined, 404);
      await http('GET', `/documents/${id}/file`, undefined, 404);
      await http(
        'PUT',
        `/folders/${folder('network')}/documents/${id}`,
        undefined,
        404,
      );
      assert.equal(
        await db
          .collection('folder_documents')
          .countDocuments({ documentId: oid(id) }),
        0,
      );
      const after = await db
        .collection('citations')
        .find({
          $or: [{ citingDocumentId: oid(id) }, { citedDocumentId: oid(id) }],
        })
        .toArray();
      assert.deepEqual(after, before);
      const h = (await http('GET', `/documents/${id}/history`)).body;
      assert.ok(h.deletedAt);
      assert.equal(h.wasApproved, true);
      const network = (
        await http(
          'GET',
          `/search/authors/${authorId}/cited-by?depth=3&historical=true`,
        )
      ).body;
      assert.ok(network.nodes.some((n) => n.id === id && n.historical));
      assert.ok(!network.nodes.some((n) => n.id === graph['beyond-history']));
      await http('GET', `/search/documents/${id}/cited-by`, undefined, 404);
      assert.equal(
        (await http('GET', `/search/documents/${id}/cited-by?historical=true`))
          .body.nodes[0].historical,
        true,
      );
      const cleaned = await waitFor(
        id,
        (d) => d.storageStatus === 'removed',
        80,
        true,
      );
      assert.equal(
        await db
          .collection('fs.files')
          .countDocuments({ 'metadata.documentId': oid(id) }),
        0,
      );
      return {
        history: h,
        cleanupMs: cleaned.elapsedMs,
        preservedCitations: after.length,
      };
    },
  );
  await test(
    'DELETE-NEVER-APPROVED',
    ['RN11', 'Q01', 'Q02'],
    'Tombstone nunca aprovado não entra na rede histórica',
    'Histórico existe; raiz de rede permanece inelegível',
    async () => {
      const record = await create(
        'deleted-unapproved',
        tcc('Excluído sem aprovação'),
      );
      await http('DELETE', `/documents/${record.id}`, undefined, 204);
      await http(
        'GET',
        `/search/documents/${record.id}/cited-by?historical=true`,
        undefined,
        404,
      );
      return (await http('GET', `/documents/${record.id}/history`)).body;
    },
  );
  await test(
    'RECOVERY-COMPLETE',
    ['RF04', 'RNF13'],
    'Recuperar arquivo gravado antes da confirmação do cadastro',
    'Varredura real restabelece ready com mesmo fileId e hash em até 60s',
    async () => {
      const record = await create(
        'recovery-complete',
        tcc('Recuperação de gravação completa'),
        'recovery',
      );
      const uploaded = await upload(record.id, 'completo-sintetico.pdf');
      const now = new Date();
      await docs.updateOne(
        { _id: oid(record.id) },
        {
          $set: {
            storageStatus: 'pending',
            fileOperation: {
              correlationId: randomUUID(),
              startedAt: now,
              nextAttemptAt: now,
              attempts: 0,
            },
          },
        },
      );
      const recovered = await waitFor(
        record.id,
        (d) => d.storageStatus === 'ready',
      );
      assert.equal(recovered.document.fileId, uploaded.fileId);
      assert.equal(recovered.document.contentHash, uploaded.contentHash);
      assert.ok(recovered.elapsedMs <= 60000);
      return recovered;
    },
    'Falha preparada via MongoDB apenas no documento de teste; recuperação real pelo agendador da API',
  );
  await test(
    'RECOVERY-CHUNKS',
    ['RF04', 'RNF13'],
    'Limpar chunks incompletos e aceitar novo envio',
    'Libera unavailable, elimina chunks órfãos e reutiliza o documento',
    async () => {
      const record = await create(
          'recovery-incomplete',
          tcc('Recuperação de chunks incompletos'),
          'recovery',
        ),
        uploaded = await upload(record.id, 'completo-sintetico.pdf'),
        fileId = oid(uploaded.fileId),
        now = new Date();
      await client.withSession((session) =>
        session.withTransaction(async () => {
          await docs.updateOne(
            { _id: oid(record.id) },
            {
              $set: {
                storageStatus: 'pending',
                fileOperation: {
                  correlationId: randomUUID(),
                  startedAt: now,
                  nextAttemptAt: now,
                  attempts: 0,
                },
              },
            },
            { session },
          );
          await db
            .collection('fs.files')
            .deleteOne({ _id: fileId }, { session });
        }),
      );
      const recovered = await waitFor(
        record.id,
        (d) => d.storageStatus === 'unavailable',
      );
      assert.equal(
        await db.collection('fs.chunks').countDocuments({ files_id: fileId }),
        0,
      );
      assert.equal(
        (await upload(record.id, 'completo-sintetico.pdf')).id,
        record.id,
      );
      return { recoveryMs: recovered.elapsedMs };
    },
    'Interrupção simulada atomicamente nos registros de teste; limpeza e reenvio reais',
  );
  await test(
    'RECOVERY-MANUAL',
    ['RNF13', 'README'],
    'Retomar tarefa manual de recuperação',
    'HTTP 202 e retorno a ready sem outro cadastro',
    async () => {
      const record = await create(
          'recovery-manual-resumed',
          tcc('Tarefa manual simulada e retomada'),
          'recovery',
        ),
        uploaded = await upload(record.id, 'completo-sintetico.pdf'),
        now = new Date();
      await docs.updateOne(
        { _id: oid(record.id) },
        {
          $set: {
            storageStatus: 'pending',
            fileOperation: {
              correlationId: randomUUID(),
              startedAt: now,
              nextAttemptAt: now,
              attempts: 3,
              errorCode: 'PDF_RECOVERY_FAILED',
              manualReviewAt: now,
            },
          },
        },
      );
      await http(
        'POST',
        `/documents/${record.id}/file/recovery`,
        undefined,
        202,
      );
      const recovered = await waitFor(
        record.id,
        (d) => d.storageStatus === 'ready',
      );
      assert.equal(recovered.document.fileId, uploaded.fileId);
      return recovered;
    },
    'Estado de intervenção preparado via MongoDB; endpoint e agendador reais',
  );
  await test(
    'RECOVERY-MANUAL-EXAMPLE',
    ['RNF13'],
    'Preservar exemplo visual de intervenção manual',
    'Registro de teste permanece sinalizado para inspeção do usuário',
    async () => {
      const record = await create(
        'recovery-manual-pending',
        tcc('INTERVENÇÃO MANUAL SIMULADA — exemplo preservado'),
        'recovery',
      );
      await upload(record.id, 'completo-sintetico.pdf');
      const now = new Date();
      await docs.updateOne(
        { _id: oid(record.id) },
        {
          $set: {
            storageStatus: 'pending',
            fileOperation: {
              correlationId: randomUUID(),
              startedAt: now,
              nextAttemptAt: now,
              attempts: 3,
              errorCode: 'PDF_RECOVERY_FAILED',
              manualReviewAt: now,
            },
          },
        },
      );
      return get(record.id);
    },
    'Estado didático injetado apenas neste documento de teste; não é uma falha real do banco',
  );
  await test(
    'RECOVERY-INVALID',
    ['RNF13'],
    'Rejeitar recuperação quando não há tarefa manual pendente',
    'HTTP 409',
    async () => {
      await http(
        'POST',
        `/documents/${requireDoc('pdf-complete')}/file/recovery`,
        undefined,
        409,
      );
    },
  );
  await test(
    'FINAL-INTEGRITY',
    ['RNF06', 'RNF07', 'RNF09', 'RNF11'],
    'Auditar vínculos, arestas, arquivos e estados finais da massa',
    'Sem par duplicado ou referência interna órfã; estados finais rastreáveis',
    async () => {
      const ids = Object.values(manifest.documents).map((d) => oid(d.id));
      const citations = await db
        .collection('citations')
        .find({ citingDocumentId: { $in: ids } })
        .toArray();
      const internal = citations.filter((c) => c.citedDocumentId);
      for (const c of internal)
        assert.ok(await docs.findOne({ _id: c.citedDocumentId }));
      for (const c of citations) {
        assert.ok(c.origin);
        assert.ok(c.confirmedAt);
        assert.ok(c.snapshot);
      }
      const duplicatePairs = await db
        .collection('folder_documents')
        .aggregate([
          { $match: { documentId: { $in: ids } } },
          {
            $group: {
              _id: { folderId: '$folderId', documentId: '$documentId' },
              count: { $sum: 1 },
            },
          },
          { $match: { count: { $gt: 1 } } },
        ])
        .toArray();
      assert.equal(duplicatePairs.length, 0);
      const records = await docs.find({ _id: { $in: ids } }).toArray();
      for (const r of records) {
        if (r.deletedAt) assert.equal(r.visibility, 'removed');
        if (r.validationStatus === 'quarantine' && !r.deletedAt)
          assert.equal(r.visibility, 'restricted');
      }
      return {
        documents: records.length,
        citations: citations.length,
        approved: records.filter(
          (d) => d.validationStatus === 'approved' && !d.deletedAt,
        ).length,
        quarantine: records.filter(
          (d) => d.validationStatus === 'quarantine' && !d.deletedAt,
        ).length,
        historical: records.filter((d) => d.deletedAt).length,
      };
    },
  );
} finally {
  manifest.finishedAt = new Date();
  manifest.summary = Object.fromEntries(
    ['pass', 'fail', 'blocked'].map((status) => [
      status,
      manifest.cases.filter((c) => c.status === status).length,
    ]),
  );
  await checkpoint();
  await runs.updateOne(
    { runId },
    {
      $set: {
        status: 'functional-complete',
        finishedAt: manifest.finishedAt,
        summary: manifest.summary,
        cases: manifest.cases,
      },
    },
  );
  await writeFile(
    join(directory, 'functional-results.json'),
    JSON.stringify(
      await results.find({ runId }, { projection: { _id: 0 } }).toArray(),
      null,
      2,
    ),
  );
  await client.close();
  console.log(
    JSON.stringify({
      runId,
      directory,
      summary: manifest.summary,
      preserved: true,
    }),
  );
}
