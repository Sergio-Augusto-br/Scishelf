import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { DocumentType } from '../documents/domain/scientific-document.js';
import { MetadataExtractionService } from './metadata-extraction.service.js';

describe('MetadataExtractionService executable environment', () => {
  let directory: string;
  const service = new MetadataExtractionService();
  const pdf = Buffer.from('%PDF-1.4\nfixture');

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'scishelf-poppler-env-'));
    // MiKTeX's Poppler distribution requires HOME. Other application
    // environment variables must still not be inherited by PDF tools.
    const check =
      '#!/bin/sh\n[ -n "$HOME" ] && [ -z "$SCISHELF_TEST_SECRET" ] || exit 1\ncat > /dev/null\n';
    await writeFile(
      join(directory, 'pdfinfo'),
      check +
        "printf 'Title: Test paper\\nAuthor: Test author\\nKeywords: science, test\\n'\n",
      { mode: 0o700 },
    );
    await writeFile(
      join(directory, 'pdftotext'),
      check +
        "printf 'Ano: 2026\\nDOI: 10.1234/test\\nReferences\\n[1] Test reference.\\n'\n",
      { mode: 0o700 },
    );
  });

  beforeEach(() => {
    vi.stubEnv('PATH', `${directory}:${process.env.PATH}`);
    vi.stubEnv('HOME', directory);
    vi.stubEnv('SCISHELF_TEST_SECRET', 'must-not-reach-pdf-tools');
  });

  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => rm(directory, { recursive: true, force: true }));

  it('validates with HOME available while excluding unrelated variables', async () => {
    await expect(service.validatePdf(pdf)).resolves.toBeUndefined();
  });

  it('extracts suggestions and candidate references with the same environment', async () => {
    const result = await service.extract(DocumentType.JournalArticle, () =>
      Readable.from(pdf),
    );
    expect(result.extraction.metadataStatus).toBe('completed');
    expect(result.extraction.suggestions).toEqual({
      title: 'Test paper',
      authorNames: ['Test author'],
      year: 2026,
      metadata: { doi: '10.1234/test', keywords: ['science', 'test'] },
    });
    expect(result.references).toEqual(['[1] Test reference.']);
  });
});
