import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { MongoClient, ObjectId } from 'mongodb';

const directory = process.argv[2];
assert.ok(
  directory?.startsWith('docs/testes/AV2-'),
  'Informe docs/testes/AV2-...',
);
const json = async (name) =>
  JSON.parse(await readFile(join(directory, name), 'utf8'));
const manifest = await json('manifest.json');
const ui = await json('ui-results.json');
const gates = await json('quality-gates.json');
const load = await json('load-results.json');
const functional = await json('functional-results.json');
assert.equal(ui.runId, manifest.runId);
const client = await new MongoClient(process.env.MONGODB_URI).connect();
const db = client.db(process.env.MONGODB_DATABASE);
assert.equal(db.databaseName, manifest.database);
const results = db.collection('scishelf_test_results');
const oid = (id) => new ObjectId(id);
const counts = (cases) =>
  Object.fromEntries(
    ['pass', 'fail', 'blocked'].map((s) => [
      s,
      cases.filter((c) => c.status === s).length,
    ]),
  );
const cell = (value) =>
  String(value ?? '')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ');
const app = (resource, id) => `http://localhost:5173/#${resource}/${id}`;
const docs = db.collection('scientific_documents');
try {
  await results.createIndex({ runId: 1, caseId: 1 }, { unique: true });
  for (const result of ui.cases) {
    await results.updateOne(
      { runId: manifest.runId, caseId: result.caseId },
      { $set: { ...result, category: 'ui' } },
      { upsert: true },
    );
  }
  for (const gate of gates) {
    await results.updateOne(
      { runId: manifest.runId, caseId: `GATE-${gate.name}` },
      {
        $set: {
          category: 'quality',
          title: gate.command,
          status: gate.exitCode === 0 ? 'pass' : 'fail',
          evidence: gate,
        },
      },
      { upsert: true },
    );
  }
  // Group this session's examples without changing their bibliographic data.
  const organization = [];
  for (const record of Object.values(ui.documents)) {
    const current = await docs.findOne({ _id: oid(record.id) });
    assert.ok(
      current && current.title.includes(manifest.runId),
      'A organização final só pode alterar exemplos identificados desta execução.',
    );
    if (current.deletedAt) continue;
    const response = await fetch(
      `${manifest.base}/folders/${ui.folders.ui.id}/documents/${record.id}`,
      { method: 'PUT' },
    );
    assert.equal(response.status, 204);
    organization.push({
      documentId: record.id,
      folderId: ui.folders.ui.id,
      status: response.status,
    });
  }
  const sharedExample = manifest.documents['pdf-complete'].id;
  const sharedFolder = manifest.folders.shared.id;
  assert.ok(
    (await docs.findOne({ _id: oid(sharedExample) })).title.includes(
      manifest.runId,
    ),
  );
  const sharedResponse = await fetch(
    `${manifest.base}/folders/${sharedFolder}/documents/${sharedExample}`,
    { method: 'PUT' },
  );
  assert.equal(sharedResponse.status, 204);
  organization.push({
    documentId: sharedExample,
    folderId: sharedFolder,
    status: sharedResponse.status,
    purpose:
      'Exemplo N:N preservado após comprovar remoção de vínculo no teste.',
  });
  const allIds = [
    ...new Set(
      [
        ...Object.values(manifest.documents),
        ...Object.values(ui.documents),
      ].map((d) => d.id),
    ),
  ];
  const records = await docs.find({ _id: { $in: allIds.map(oid) } }).toArray();
  assert.equal(records.length, allIds.length);
  const byId = new Map(records.map((d) => [d._id.toHexString(), d]));
  const folderRows = [];
  for (const folder of [
    ...Object.values(manifest.folders),
    ...Object.values(ui.folders),
  ]) {
    const links = await db
      .collection('folder_documents')
      .find({ folderId: oid(folder.id) })
      .toArray();
    const contents = await docs
      .find({ _id: { $in: links.map((l) => l.documentId) }, deletedAt: null })
      .toArray();
    folderRows.push({
      id: folder.id,
      title: folder.title,
      total: contents.length,
      approved: contents.filter((d) => d.validationStatus === 'approved')
        .length,
      quarantine: contents.filter((d) => d.validationStatus === 'quarantine')
        .length,
      pdfReady: contents.filter((d) => d.storageStatus === 'ready').length,
    });
  }
  const citations = await db
    .collection('citations')
    .find({ citingDocumentId: { $in: allIds.map(oid) } })
    .toArray();
  const candidates = await db
    .collection('citation_candidates')
    .find({ citingDocumentId: { $in: allIds.map(oid) } })
    .toArray();
  const files = await db
    .collection('fs.files')
    .find({ 'metadata.documentId': { $in: allIds.map(oid) } })
    .toArray();
  const domainCounts = {
    documents: records.length,
    approved: records.filter(
      (d) => !d.deletedAt && d.validationStatus === 'approved',
    ).length,
    quarantine: records.filter(
      (d) => !d.deletedAt && d.validationStatus === 'quarantine',
    ).length,
    historical: records.filter((d) => d.deletedAt).length,
    repositories: folderRows.length,
    gridFsFiles: files.length,
    sourcePdfs: Object.keys(manifest.files).length,
    citations: citations.length,
    candidates: candidates.length,
    pendingCandidates: candidates.filter((c) => c.status === 'pending').length,
    confirmedCandidates: candidates.filter((c) => c.status === 'confirmed')
      .length,
    rejectedCandidates: candidates.filter((c) => c.status === 'rejected')
      .length,
  };
  const loadDb = client.db(load.dataset.databaseName);
  const retainedLoad = {};
  for (const collection of [
    'scientific_documents',
    'authors',
    'citations',
    'folders',
    'folder_documents',
  ])
    retainedLoad[collection] = await loadDb
      .collection(collection)
      .estimatedDocumentCount();
  assert.equal(retainedLoad.scientific_documents, 100000);
  assert.equal(retainedLoad.citations, 1000000);
  const indexes = (await docs.listIndexes().toArray()).map((i) => ({
    name: i.name,
    key: i.key,
    unique: i.unique ?? false,
  }));
  const sourceHashes = {};
  async function hashes(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const filename = join(path, entry.name);
      if (entry.isDirectory()) await hashes(filename);
      else
        sourceHashes[filename] = createHash('sha256')
          .update(await readFile(filename))
          .digest('hex');
    }
  }
  await hashes('apps/backend/src');
  await hashes('apps/frontend/src');
  const unitLog = await readFile(join(directory, 'logs/unit.log'), 'utf8');
  const e2eLog = await readFile(join(directory, 'logs/e2e.log'), 'utf8');
  const unitTests = Number(unitLog.match(/Tests\s+(\d+) passed/)?.[1]);
  const integrationTests = Number(e2eLog.match(/Tests\s+(\d+) passed/)?.[1]);
  assert.ok(
    unitTests > 0 && integrationTests > 0,
    'Contagens devem vir dos logs reais.',
  );
  const realPdfExtractions = [
    'journal_article',
    'conference_paper',
    'av2-real-pdf',
  ].map((key) => {
    const record = byId.get(manifest.documents[key].id);
    return {
      id: record._id.toHexString(),
      title: record.title,
      reviewedAuthorCount: record.authors.length,
      extraction: record.extraction,
    };
  });
  const summary = {
    runId: manifest.runId,
    functional: counts(functional),
    ui: counts(ui.cases),
    qualityGates: {
      passed: gates.filter((g) => g.exitCode === 0).length,
      total: gates.length,
    },
    unitTests,
    integrationTests,
    realPdfExtractions,
    domain: domainCounts,
    loadDatabase: load.dataset.databaseName,
    retainedLoad,
    finishedAt: new Date(),
    commit: execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim(),
    sourceHashes,
    organization,
  };
  await writeFile(
    join(directory, 'summary.json'),
    JSON.stringify(summary, null, 2),
  );
  await writeFile(
    join(directory, 'final-domain-records.json'),
    JSON.stringify(records, null, 2),
  );
  await writeFile(
    join(directory, 'indexes.json'),
    JSON.stringify(indexes, null, 2),
  );

  const rf = [
    [
      'RF01',
      'Relacionamentos e coautorias',
      'Parcial',
      'Grafo confirmado, visibilidade, distância e ciclo funcionam; Q01/Q02/Q03 têm divergências de contrato/ordem.',
      'GRAPH-*, COAUTHORS-*, EXTRA-CITATIONS-SEVEN-TYPES, UI-14/15',
    ],
    [
      'RF02',
      'Metadados polimórficos',
      'Parcial',
      'Sete tipos e campos implementados persistem. Departamento/projeto e materiais/etapas previstos na matriz são rejeitados.',
      'TYPE-*, META-OPTIONAL-*, EXTRA-COMMON-SEVEN-TYPES, UI-03/04',
    ],
    [
      'RF03',
      'Criar e consultar repositórios',
      'Conforme nos cenários',
      'Nome vazio rejeitado, nomes iguais têm IDs distintos, busca e criação pela interface funcionam.',
      'FOLDER-*, UI-01/02',
    ],
    [
      'RF04',
      'Ingestão de PDFs',
      'Conforme nos cenários',
      'PDF válido, arquivo inválido, vazio, >25 MiB, duplicidade, arraste e retomada verificados.',
      'PDF-*, RECOVERY-*, UI-04/10/11',
    ],
    [
      'RF05',
      'Extração de metadados e referências',
      'Conforme ao fluxo; alcance limitado',
      'Sugestões e candidatos, estados parcial/falha e correção manual comprovados. Não mede precisão geral nem faz OCR.',
      'PDF-UPLOAD-VALID/PARTIAL/NO-TEXT/RETRY-EXTRACTION, EXTRA-CONFIRM-EXTRACTED, UI-12',
    ],
    [
      'RF06',
      'Revisar, corrigir e aprovar',
      'Conforme nos cenários',
      'Matriz mínima, evidência para artigos, revisão explícita e versão atual exigidas; edição invalida aprovação.',
      'TYPE-*, VALIDATE-*, EXTRA-report-*, EXTRA-protocol-*, UI-05/06',
    ],
    [
      'RF07',
      'Visualizar e baixar arquivo',
      'Conforme nos cenários',
      'Bytes, SHA-256 e cabeçalhos conferidos; cadastro sem arquivo ou excluído não entrega outro PDF.',
      'PDF-BYTES/UNAVAILABLE, DELETE-HISTORY, UI-19',
    ],
    [
      'RF08',
      'Citações e revisão de candidatos',
      'Conforme nos cenários',
      'Manual/extraída, confirmação/rejeição, edição, conflito de versão, destino externo, resolução e par único verificados.',
      'CITATION-*, EXTRA-CITATIONS-SEVEN-TYPES/CONFIRM-EXTRACTED/CITATION-PAGINATION, UI-07/08/09',
    ],
    [
      'RF09',
      'Organização N:N em pastas',
      'Parcial',
      'Mesmo documento/fileId em duas pastas; vínculo idempotente e remoção preservam arquivo. Desempate de Q04 diverge.',
      'FOLDER-MANY-TO-MANY/UNLINK/YEAR-TYPE/TIE-ORDER, PAGINATION-*, UI-13/18',
    ],
    [
      'RF10',
      'Busca bibliográfica',
      'Conforme nos cenários',
      'Texto/palavra-chave, DOI normalizado, identidade, tipo, ano e oito metadados; AND e visibilidade obrigatórios.',
      'AUTHORS-*, SEARCH-*, PAGINATION-Q04-Q05, UI-16/17',
    ],
    [
      'RF11',
      'Exclusão e histórico',
      'Conforme nos cenários',
      'Tombstones e snapshots mantidos, pastas desvinculadas e arquivo limpo posteriormente. Não reativa histórico.',
      'DELETE-*, FINAL-INTEGRITY, UI-19/21',
    ],
    [
      'RF12',
      'Visualização de redes',
      'Parcial em relação a Q02/Q03',
      'Canvas e listas equivalentes, distâncias, coautorias e histórico renderizam; faltam paginação materializada e ordenação/contagem previstas.',
      'GRAPH-*, COAUTHORS-*, UI-14/15/19',
    ],
  ];
  const rn = [
    [
      'RN01/RN05',
      'Artigos incompletos ficam em quarentena; revisão e evidência para DOI',
      'Conforme nos cenários',
      'TYPE-journal_article/conference_paper, VALIDATE-journal-no-doi/conference-no-doi/invalid-doi/no-title/no-authors',
    ],
    [
      'RN02/RN09',
      'Exclusão preserva relações, identidade e snapshots',
      'Conforme nos cenários',
      'DELETE-HISTORY, UI-21, auditoria final de integridade',
    ],
    [
      'RN03/RN08',
      'Várias pastas sem copiar PDF; par único',
      'Conforme nos cenários',
      'FOLDER-MANY-TO-MANY/UNLINK; concorrência real em par idêntico',
    ],
    [
      'RN04',
      'ID interno independente do DOI e do hash',
      'Conforme nos cenários',
      'IDENTITY-01; PDF-SAME-BYTES-DIFFERENT-DOCS; aprovação não muda ID',
    ],
    [
      'RN06',
      'Matriz mínima dos sete tipos',
      'Conforme nos cenários',
      'TYPE-*, VALIDATE-*, alternativas relatório/número/versão e protocolo/instituição/laboratório',
    ],
    [
      'RN07',
      'DOI normalizado único, inclusive após exclusão',
      'Conforme nos cenários',
      'Concorrência no NumPy; EXTRA-DOI-NORMALIZATION; teste E2E isolado de DOI após tombstone',
    ],
    [
      'RN10',
      'Referência automática é candidata até revisão; resolver é decisão separada',
      'Conforme nos cenários',
      'PDF-UPLOAD-VALID, EXTRA-CONFIRM-EXTRACTED, CITATION-CONFIRM-IDEMPOTENT/SUGGEST-RESOLVE',
    ],
    [
      'RN11',
      'Quarentena não aparece no catálogo/rede nem é atravessada',
      'Conforme nos cenários',
      'SEARCH-CATALOG-VISIBILITY, GRAPH-Q01-VISIBILITY/Q02-DEPTH-*/QUARANTINE-ROOT; E2E denso com nós restritos',
    ],
  ];
  const rnf = [
    [
      'RNF01',
      'Latência Q04/Q05 e prazo de 2s',
      'Parcial',
      'Amostra local normal/pico abaixo dos p95 de 500ms/1s; não reproduz a metodologia completa nem separa tempo no servidor.',
    ],
    [
      'RNF02',
      'Redes: p95 2s e limites de travessia',
      'Parcial; limite de desempenho observado',
      'Profundidade/visibilidade/ciclos e limite por nó testados. No pico local Q02 p95=5122,6ms, com 22 deadlines. Outros orçamentos não foram todos esgotados individualmente.',
    ],
    [
      'RNF03',
      'Capacidade e dimensionamento',
      'Parcial',
      '100 mil obras, 50 mil autores e 1 milhão de arestas preservados no banco de carga. Apenas 200 pastas/5 mil vínculos, tipos homogêneos e nenhum PDF de 2MiB por obra nessa massa.',
    ],
    [
      'RNF04',
      'Evolução para replicação/particionamento',
      'Inspeção e planejamento',
      'Monólito e coleções preservados. Instância rs0 de um membro; nenhum sharding/failover de três membros ensaiado. AV2 não exige implantação distribuída.',
    ],
    [
      'RNF05',
      '99,5% mensal em implantação redundante',
      'Não verificado',
      'Uma sessão local e nó único não permitem atestar disponibilidade mensal; requer redundância e sondas por um mês.',
    ],
    [
      'RNF06',
      'Integridade histórica',
      'Conforme nos cenários',
      'Exclusões reais mantiveram arestas/snapshots e destinos existentes ou tombstones.',
    ],
    [
      'RNF07',
      'Unicidade e transações',
      'Conforme nos cenários',
      'DOI e pares concorrentes, rollback de autoria, exclusão versus associação e GridFS exercitados; não equivale a toda interleaving possível.',
    ],
    [
      'RNF08',
      'Evolução de metadados/tipos',
      'Parcial',
      'Polimorfismo dos sete tipos comprovado; quatro grupos opcionais da matriz rejeitados. Extensão com um oitavo tipo não foi implementada nem ensaiada.',
    ],
    [
      'RNF09',
      'Isolamento de quarentena',
      'Conforme nos cenários',
      'Catálogo obrigatório e rede com filtragem antes da expansão; cenários negativos não expuseram os nós restritos.',
    ],
    [
      'RNF10',
      'Falha de extração sem aprovação automática',
      'Conforme nos cenários',
      'PDF de imagem e extração parcial/falha mantidos em quarentena; revisão/salvamento não equivalem à aprovação.',
    ],
    [
      'RNF11',
      'Origem, confirmação e datas de citações',
      'Conforme nos cenários',
      'Arestas manuais e extraídas e candidatos tiveram origem, snapshots e datas auditados no banco.',
    ],
    [
      'RNF12',
      'Logs críticos com correlação, sem conteúdo integral',
      'Parcial',
      'Log de falha de limpeza do E2E contém documentId/correlationId/tentativa; cobertura de logs críticos de persistência/extração não foi comprovada integralmente.',
    ],
    [
      'RNF13',
      'Detecção, reconciliação e tarefa manual',
      'Conforme nos cenários de recuperação; cobertura parcial de falhas',
      'Agendador real recuperou gravação completa e chunks incompletos; endpoint retomou tarefa manual. Três falhas de limpeza e alerta foram simulados na suíte isolada. Sem ensaio distribuído.',
    ],
    [
      'RNF14',
      'Novo tipo por configuração/validador',
      'Não demonstrado por extensão nova',
      'Sete tipos são contratos explícitos. Foi comprovada convivência polimórfica, não a adição de um tipo novo durante o ensaio.',
    ],
  ];
  const issues = [
    [
      'META-OPTIONAL-REPORT',
      'AV2 §1.4.2; RF02/RNF08',
      'Departamento e projeto de relatório',
      'PATCH com department/project retorna 400: propriedades não permitidas.',
      'Incluir esses campos no contrato/validação/formulário ou revisar formalmente o escopo da matriz.',
    ],
    [
      'META-OPTIONAL-PROTOCOL',
      'AV2 §1.4.2; RF02/RNF08',
      'Materiais e etapas de protocolo',
      'PATCH com materials/steps retorna 400.',
      'Implementar os campos opcionais previstos e seus contratos de revisão.',
    ],
    [
      'FOLDER-TIE-ORDER',
      'AV2 §4.2.4; Q04',
      'Desempate das associações',
      'Com addedAt igual, o retorno usa ID decrescente; AV2 prescreve crescente.',
      'Alinhar a ordenação e o índice/contrato; README atual também descreve decrescente e conflita com o PDF.',
    ],
    [
      'GRAPH-Q01-ORDER',
      'AV2 §4.2.1; Q01',
      'Ordenação dos citantes',
      'Citante de 2021 precede o de 2025, seguindo ordem das arestas.',
      'Ordenar por ano decrescente e ID crescente, com ano ausente ao final.',
    ],
    [
      'GRAPH-Q01-FIELDS',
      'AV2 §4.2.1; Q01',
      'Informações bibliográficas no resultado',
      'Nós expõem id/title/distance/historical, sem authors/documentType/year.',
      'Entregar os campos de saída de Q01 e refletir sua tipagem/visualização.',
    ],
    [
      'GRAPH-Q02-PAGINATION',
      'AV2 §4.2.2; Q02',
      'Paginação materializada da rede',
      'page=1 é rejeitado com 400; não há token nem páginas de 20 no contrato.',
      'Implementar resposta materializada com token vinculado à mesma execução/consulta e paginação.',
    ],
    [
      'COAUTHORS-ORDER-COUNT',
      'AV2 §4.2.3; Q03',
      'Ordem e quantidade das coautorias',
      'Coautor com uma obra precede o de duas; resposta oferece works, sem count explícito.',
      'Ordenar por quantidade decrescente/authorId crescente e expor a quantidade documentada.',
    ],
  ];
  const labels = { pass: 'PASSOU', fail: 'DIVERGIU', blocked: 'BLOQUEADO' };
  const types = [
    'journal_article',
    'conference_paper',
    'thesis',
    'dissertation',
    'undergraduate_thesis',
    'technical_report',
    'experimental_protocol',
  ];
  const recovery = functional.filter((c) =>
    [
      'RECOVERY-COMPLETE',
      'RECOVERY-CHUNKS',
      'RECOVERY-MANUAL',
      'DELETE-HISTORY',
    ].includes(c.caseId),
  );
  function render(filename) {
    const link = (target, label) =>
      `[${label}](${relative(dirname(filename), target).replaceAll(' ', '%20')})`;
    const row = (values) => '| ' + values.map(cell).join(' | ') + ' |';
    const table = (headers, rows) =>
      [row(headers), row(headers.map(() => '---')), ...rows.map(row)].join(
        '\n',
      );
    return (
      `# SciShelf — relatório de testes funcionais e conformidade\n\n` +
      `Execução **${manifest.runId}**, em **29/11/2026**. Preparação: ${manifest.startedAt}; fechamento: ${summary.finishedAt.toISOString()}. Datas de evidência estão em UTC; a interface exibe America/Manaus. A janela inclui a pausa entre as solicitações do usuário; os tempos individuais estão nos arquivos de resultado.\n\n` +
      `## 1. Conclusão\n\n` +
      `**A aplicação funciona nos principais fluxos, mas não está integralmente conforme a AV2.** Foram executados **${functional.length} cenários funcionais com API e MongoDB reais: ${summary.functional.pass} passaram e ${summary.functional.fail} divergiram**. Na interface: **${summary.ui.pass} passaram, ${summary.ui.fail} falharam e ${summary.ui.blocked} ficaram bloqueados**, após corrigir o instrumento de automação. As verificações de qualidade passaram (${summary.qualityGates.passed}/${summary.qualityGates.total}), incluindo **${unitTests} testes unitários e ${integrationTests} de integração**, estes com replica set/GridFS reais em banco temporário isolado.\n\n` +
      `Os sete cenários divergentes identificam lacunas de metadados opcionais, ordenação e campos de Q01, paginação de Q02 e ordenação/quantidade de Q03. Não houve correção desses comportamentos durante a auditoria: a intenção foi mapear e preservar a evidência. A alteração em evaluate-av2.mjs apenas permite manter o banco de carga quando solicitado.\n\n` +
      `## 2. Base e limites da verificação\n\n` +
      `- Fonte normativa: PDF local AV2_BDII_Overleaf_ABNT__4_.pdf, especialmente §§1.4, 2.1.3, 2.2, 2.3 e 4.2; fonte operacional: README atual e contratos da aplicação. Registros antigos em docs/ descrevem versões anteriores e não substituem a AV2.\n` +
      `- Commit de referência: \`${summary.commit}\`. Há alterações da sessão anterior ainda sem commit; este SHA sozinho não identifica todo o código testado. Hashes finais dos fontes estão em ${link(join(directory, 'summary.json'), 'summary.json')}.\n` +
      `- Ambiente medido: Node ${load.environment.node}, MongoDB ${load.environment.mongo}, Linux ${load.environment.kernel}, ${load.environment.cpus} CPUs disponíveis e ${(load.environment.memoryBytes / 1024 ** 3).toFixed(2)} GiB de RAM do host. O protocolo de referência propõe 16GiB; não foram reservados 8vCPUs/16GiB exclusivamente para o ensaio.\n` +
      `- Massa funcional foi criada pela API e mantida em \`${db.databaseName}\`. Escritas diretas ocorreram apenas para preparar falhas/empates nos próprios IDs de teste; cada caso identifica a simulação. Dados preexistentes não foram alterados.\n` +
      `- Testes unitários incluem substituições controladas. A suíte E2E cria e remove apenas seu banco aleatório \`scishelf_it_...\`; seus logs foram preservados. Seus resultados não devem ser confundidos com os exemplos visíveis no catálogo.\n` +
      `- A automação visual usa Firefox real, eventos DOM e eventos de arquivo sintetizados. Falha de associação foi simulada no cliente; o upload, a extração e a retomada seguintes usaram a API real. Os ajustes no instrumento (interceptação recursiva, rótulos e espera de carregamento) estão registrados em previousAttempts do JSON e não são defeitos do produto.\n` +
      `- Artigos funcionais usam DOIs reais e evidência bibliográfica externa. O SciShelf não consultou automaticamente Crossref/arXiv: o executor conferiu as fontes e simulou a revisão autorizada. Não se afirma precisão geral da extração, validação externa automática ou conformidade total dos RNFs.\n\n` +
      `## 3. Dados preservados para você visualizar\n\n` +
      table(
        ['Dado', 'Quantidade'],
        Object.entries(domainCounts).map(([k, v]) => [k, v]),
      ) +
      '\n\n' +
      `Abra http://localhost:5173, mantenha o filtro **Repositórios** e busque **TESTES AV2** ou **${manifest.runId}**. Quarentena continua acessível pelo filtro próprio. Um mesmo documento pode aparecer em mais de uma pasta sem copiar o PDF.\n\n` +
      table(
        [
          'Repositório',
          'Documentos',
          'Aprovados',
          'Quarentena',
          'PDF disponível',
        ],
        folderRows.map((f) => [
          `[${f.title}](${app('folders', f.id)})`,
          f.total,
          f.approved,
          f.quarantine,
          f.pdfReady,
        ]),
      ) +
      '\n\n' +
      `Os dois repositórios com nomes iguais são exemplos intencionais da regra RF03 e podem estar vazios. Após comprovar a remoção de um vínculo no teste, foi preservado um [exemplo do mesmo documento em duas pastas](${app('documents', sharedExample)}), nos repositórios 03 e 05, sem duplicar seu arquivo. Há também um registro de **intervenção manual simulada**, preservado para inspeção: [abrir exemplo](${app('documents', manifest.documents['recovery-manual-pending'].id)}). Clicar para recuperar altera esse estado didático, como previsto no teste.\n\n` +
      `### Exemplos dos sete tipos\n\n` +
      table(
        ['Tipo', 'Documento', 'Estado atual', 'PDF', 'Extração de metadados'],
        types.map((type) => {
          const d = byId.get(manifest.documents[type].id);
          return [
            type,
            `[${d.title}](${app('documents', d._id)})`,
            d.validationStatus,
            d.storageStatus,
            d.extraction.metadataStatus,
          ];
        }),
      ) +
      '\n\n' +
      `### Alcance da extração em PDFs reais\n\n` +
      `No preprint NumPy, a extração de metadados terminou em failed/INCOMPLETE_PDF_METADATA e a de referências em partial/REFERENCES_NOT_DETECTED. No ResNet, o título foi reconhecido, mas os quatro nomes do campo Author vieram juntos em uma única sugestão de autoria, e as referências não foram detectadas. O PDF real da AV2 teve extração concluída, com autoria sugerida como equipe. Esses estados estão preservados nos documentos. Os cadastros aprovados dos artigos foram preenchidos e conferidos separadamente nas fontes; não se deve aplicar a sugestão de autoria agregada como se fosse uma pessoa. Portanto, o estado completed significa que o extrator encontrou seus campos mínimos, **não que a precisão bibliográfica tenha sido comprovada**. O fallback manual e os estados parciais/falhos funcionaram, mas a qualidade geral do parser ainda exige evolução e um corpus maior.\n\n` +
      `### Histórico preservado\n\n` +
      records
        .filter((d) => d.deletedAt)
        .map(
          (d) =>
            `- [${d.title ?? d._id}](${app('history', d._id)}): identidade e snapshots mantidos; PDF indisponível após exclusão.`,
        )
        .join('\n') +
      '\n\n' +
      `### PDFs incluídos\n\n` +
      `Há **${domainCounts.sourcePdfs} arquivos de origem**: dois artigos científicos reais, o PDF real da AV2 e oito amostras sintéticas identificadas. Vários documentos reutilizam os mesmos bytes para testar ausência de fusão automática; isso não significa cópia por associação de pasta. Arquivos ativos no GridFS: **${domainCounts.gridFsFiles}**. PDFs dos tombstones foram limpos pela aplicação, conforme a regra de exclusão; os arquivos de entrada continuam na pasta local de testes.\n\n` +
      table(
        ['Arquivo', 'Bytes', 'SHA-256', 'Finalidade'],
        Object.entries(manifest.files).map(([name, file]) => [
          link(file.path, name),
          file.bytes,
          file.sha256,
          file.purpose,
        ]),
      ) +
      '\n\n' +
      `Fontes dos artigos: [NumPy — referência bibliográfica](https://numpy.org/citing-numpy/), [preprint NumPy](https://arxiv.org/abs/2006.10256), [ResNet — CVPR/CVF](https://www.cv-foundation.org/openaccess/content_cvpr_2016/html/He_Deep_Residual_Learning_CVPR_2016_paper.html), [metadados Crossref do DOI ResNet](https://api.crossref.org/works/10.1109/CVPR.2016.90). O PDF da AV2 foi fornecido localmente no projeto. As relações sintéticas adicionadas nos testes **não afirmam que esses artigos reais citam as obras da massa**; snapshots e evidências identificam o ensaio.\n\n` +
      `## 4. Matriz de funcionalidades — RF01 a RF12\n\n` +
      table(
        ['Requisito', 'Funcionalidade', 'Resultado', 'Observação', 'Casos'],
        rf,
      ) +
      '\n\n' +
      `## 5. Divergências comprovadas\n\n` +
      table(
        ['Caso', 'Base', 'Lacuna', 'Resultado observado', 'Próximo trabalho'],
        issues,
      ) +
      '\n\n' +
      `Evidências HTTP e respostas completas desses casos: ${link(join(directory, 'functional-results.json'), 'functional-results.json')}. Os PATCHs opcionais rejeitados não modificaram os documentos aprovados. A ordenação de Q04 apresenta conflito explícito entre README e PDF: nesta análise, a AV2 é a referência normativa.\n\n` +
      `## 6. Regras de negócio — RN01 a RN11\n\n` +
      table(['Regra', 'Comportamento', 'Resultado', 'Provas'], rn) +
      '\n\n' +
      `## 7. Requisitos não funcionais — RNF01 a RNF14\n\n` +
      table(['Requisito', 'Tema', 'Resultado', 'Limite da conclusão'], rnf) +
      '\n\n' +
      `### Recuperação observada\n\n` +
      table(
        ['Caso', 'Tempo total do caso (ms)', 'Evidência'],
        recovery.map((c) => [
          c.caseId,
          c.durationMs,
          JSON.stringify(
            c.evidence?.elapsedMs !== undefined
              ? { elapsedMs: c.evidence.elapsedMs }
              : c.evidence?.recoveryMs !== undefined
                ? { recoveryMs: c.evidence.recoveryMs }
                : c.evidence?.cleanupMs !== undefined
                  ? { cleanupMs: c.evidence.cleanupMs }
                  : { status: c.status },
          ),
        ]),
      ) +
      '\n\n' +
      `Os tempos de recuperação são observações locais, não uma garantia para toda falha. O exemplo manual persistente foi preparado para demonstração; a prova das três tentativas que levam à intervenção está na suíte E2E com falha de armazenamento simulada.\n\n` +
      `## 8. Ensaio de carga local preservado\n\n` +
      `Banco separado: \`${load.dataset.databaseName}\`. Documentos/citações/autores continuam disponíveis para inspeção pelo cliente MongoDB. **Não conecte a API de uso normal a essa massa como se fosse acervo revisado.** O gerador insere diretamente dados sintéticos, incluindo DOIs de ensaio e estados approved; ele testa consultas e índices, não existência de DOI ou aprovação bibliográfica.\n\n` +
      table(['Coleção', 'Contagem confirmada'], Object.entries(retainedLoad)) +
      '\n\n' +
      `Metodologia executada pelo script existente: aquecimento de **5s**, normal com **5 workers/15s**, pico com **20 workers/15s**, **uma repetição**, mistura uniforme Q01–Q05. Referência AV2: aquecimento de **5min**, medições de **30min**, **três execuções**, mistura 60/20/10/5/5, taxa de chegada controlada, pico de 10min, 1.000 pastas/200mil associações e tempo de servidor separado da latência de rede. O script usa concorrência fechada sem modelar fila/taxa de chegada. Não houve ensaio de failover em três membros.\n\n` +
      table(
        [
          'Consulta',
          'Normal p50/p95/p99 (ms)',
          'Pico p50/p95/p99 (ms)',
          'Deadlines no pico',
          'Resultados parciais no pico',
        ],
        Object.keys(load.results.normal.queries).map((q) => {
          const a = load.results.normal.queries[q],
            b = load.results.peak.queries[q];
          return [
            q,
            `${a.p50Ms} / ${a.p95Ms} / ${a.p99Ms}`,
            `${b.p50Ms} / ${b.p95Ms} / ${b.p99Ms}`,
            b.timeouts,
            b.truncated,
          ];
        }),
      ) +
      '\n\n' +
      `Normal: ${Object.values(load.results.normal.queries).reduce((n, q) => n + q.requests, 0)} requisições em ${load.results.normal.elapsedSeconds}s. Pico: ${Object.values(load.results.peak.queries).reduce((n, q) => n + q.requests, 0)} em ${load.results.peak.elapsedSeconds}s. As amostras medidas somam ${Object.values(load.results.normal.queries).reduce((n, q) => n + q.requests, 0) + Object.values(load.results.peak.queries).reduce((n, q) => n + q.requests, 0)} requisições; o aquecimento é separado. Erros HTTP/cliente contabilizados: zero; isso **não elimina os 22 deadlines de Q02**, que retornaram truncamento controlado. Q02 no pico excedeu o alvo de p95=2s na amostra local. A latência ponta a ponta de ~5,1s não comprova, por si só, violação do prazo interno de 5s.\n\n` +
      table(
        [
          'Consulta',
          'Índices vistos no plano',
          'Documentos examinados',
          'Chaves examinadas',
          'Retornados',
        ],
        Object.entries(load.queryPlans).map(([q, p]) => [
          q,
          p.indexes.join(', '),
          p.documentsExamined,
          p.keysExamined,
          p.returned,
        ]),
      ) +
      '\n\n' +
      `Tamanho lógico da massa: ${(load.dataset.dataBytes / 1024 ** 2).toFixed(1)}MiB; armazenamento de coleções: ${(load.dataset.storageBytes / 1024 ** 2).toFixed(1)}MiB; índices: ${(load.dataset.indexBytes / 1024 ** 2).toFixed(1)}MiB. Esses números não incluem os 100mil PDFs de 2MiB do cenário teórico (aproximadamente 195,3GiB, antes de redundância). CPU/RSS do JSON pertencem ao processo que reúne API e gerador; não isolam todos os recursos do MongoDB. Resultado bruto: ${link(join(directory, 'load-results.json'), 'load-results.json')}.\n\n` +
      `## 9. Verificações de qualidade\n\n` +
      table(
        ['Comando', 'Resultado', 'Duração (s)', 'Log'],
        gates.map((g) => [
          g.command,
          g.exitCode === 0 ? 'PASSOU' : `FALHOU (${g.exitCode})`,
          (g.durationMs / 1000).toFixed(2),
          link(g.log, 'abrir'),
        ]),
      ) +
      '\n\n' +
      `A suíte unitária executou ${unitTests} casos; a E2E executou ${integrationTests} casos, incluindo rollback, formas inválidas, unicidade após tombstone, bytes/GridFS, recuperação, sete tipos, coautoria, limite de arestas e visibilidade. O ERROR de limpeza no log E2E é a falha intencional usada para provar a recuperação; o comando terminou com exitCode=0. Não há suíte unitária de componentes React configurada; os fluxos visuais foram cobertos pelos ${ui.cases.length} casos de navegador.\n\n` +
      `## 10. Casos funcionais executados\n\n` +
      table(
        ['Caso', 'Resultado', 'Requisitos', 'Funcionalidade', 'Esperado'],
        functional.map((c) => [
          c.caseId,
          labels[c.status],
          c.requirements.join(', '),
          c.title,
          c.expected,
        ]),
      ) +
      '\n\n' +
      `## 11. Casos executados na interface\n\n` +
      table(
        ['Caso', 'Resultado', 'Requisitos', 'Fluxo'],
        ui.cases
          .slice()
          .sort((a, b) => a.caseId.localeCompare(b.caseId))
          .map((c) => [
            c.caseId,
            labels[c.status],
            c.requirements.join(', '),
            c.title,
          ]),
      ) +
      '\n\n' +
      `Screenshots em ${link(join(directory, 'screenshots'), 'screenshots')}; interações e respostas em ${link(join(directory, 'ui-results.json'), 'ui-results.json')}. Os eventos de drag-and-drop foram sintetizados no navegador; seleção de arquivo também foi exercitada pelo protocolo WebDriver.\n\n` +
      `## 12. Consulta dos resultados no MongoDB\n\n` +
      `Use a conexão do seu .env no cliente MongoDB; credenciais não foram copiadas para este relatório. Banco da aplicação: \`${db.databaseName}\`.\n\n` +
      '```javascript\n' +
      `db.scishelf_test_runs.findOne({ runId: "${manifest.runId}" })\n` +
      `db.scishelf_test_results.find(\n  { runId: "${manifest.runId}", status: "fail" },\n  { caseId: 1, title: 1, requirements: 1, expected: 1, error: 1, requests: 1 }\n)\n` +
      `db.scishelf_test_results.find(\n  { runId: "${manifest.runId}", category: "ui" },\n  { caseId: 1, title: 1, status: 1, evidence: 1 }\n)\n` +
      '```\n\n' +
      `scishelf_test_runs contém o resumo, manifesto de IDs, este Markdown e metodologia. scishelf_test_results contém cada caso, esperado, observado, requisições/respostas e evidências. Essas coleções são diagnósticas, separadas do modelo funcional previsto pela AV2.\n\n` +
      `## 13. Artefatos e próximos passos\n\n` +
      `- ${link(join(directory, 'manifest.json'), 'Manifesto dos documentos e pastas da API')}; ${link(join(directory, 'summary.json'), 'resumo e hashes do código')}; ${link(join(directory, 'final-domain-records.json'), 'estado final dos registros')}.\n` +
      `- ${link(join(directory, 'functional-results.json'), '100 casos funcionais detalhados')}; ${link(join(directory, 'ui-results.json'), '22 casos de interface')}; ${link(join(directory, 'quality-gates.json'), 'verificações de qualidade')}; ${link(join(directory, 'indexes.json'), 'índices da coleção de documentos')}.\n` +
      `- ${link('scripts/audit-functionalities.mjs', 'Executor funcional')}; ${link(join(directory, 'additional.mjs'), 'complemento da matriz e citações nos sete tipos')}; ${link('scripts/audit-ui.py', 'executor de interface')}; ${link('scripts/finalize-audit.mjs', 'geração deste relatório e gravação das evidências')}.\n` +
      `- Próximo trabalho sugerido: corrigir/alinhar os sete cenários divergentes, repetir seus testes e executar o protocolo RNF completo em ambiente apropriado. Nenhuma dessas correções foi presumida nesta auditoria.\n\n` +
      `Nenhum commit foi criado. Dados, PDFs e bancos de teste solicitados foram preservados; a aplicação permaneceu em execução. docs/ e uploads/ continuam ignorados pelo Git conforme a configuração existente.\n`
    );
  }
  const primary = 'docs/relatorio-testes-funcionais.md';
  const markdown = render(primary);
  await writeFile(primary, markdown);
  await writeFile(
    join(directory, 'relatorio.md'),
    render(join(directory, 'relatorio.md')),
  );
  await db.collection('scishelf_test_runs').updateOne(
    { runId: manifest.runId },
    {
      $set: {
        status: 'complete',
        summary,
        uiManifest: { documents: ui.documents, folders: ui.folders },
        qualityGates: gates,
        load,
        reportPath: primary,
        reportMarkdown: markdown,
        finishedAt: summary.finishedAt,
      },
    },
  );
  console.log(
    JSON.stringify(
      {
        report: primary,
        summary: {
          functional: summary.functional,
          ui: summary.ui,
          domain: domainCounts,
          loadDatabase: summary.loadDatabase,
        },
        persistedResults: await results.countDocuments({
          runId: manifest.runId,
        }),
      },
      null,
      2,
    ),
  );
} finally {
  await client.close();
}
