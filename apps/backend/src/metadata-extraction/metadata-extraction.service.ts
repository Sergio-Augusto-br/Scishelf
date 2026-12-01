import { execFile } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DocumentMetadata,
  DocumentType,
  ExtractionStatus,
} from '../documents/domain/scientific-document.js';

@Injectable()
export class MetadataExtractionService {
  async validatePdf(bytes: Buffer): Promise<void> {
    if (!/^%PDF-\d\.\d/.test(bytes.subarray(0, 8).toString('ascii'))) {
      throw new BadRequestException('O arquivo deve ser um PDF');
    }
    try {
      await runPoppler('pdfinfo', ['-'], Readable.from(bytes));
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new ServiceUnavailableException(
          'O validador de PDF está indisponível',
        );
      }
      throw new BadRequestException(
        'O PDF está ilegível, protegido ou excedeu o tempo de validação',
      );
    }
  }

  async extract(
    type: DocumentType,
    open: () => Readable,
  ): Promise<{ extraction: ExtractionStatus; references: string[] }> {
    const [info, text] = await Promise.allSettled([
      runPoppler('pdfinfo', ['-'], open()),
      runPoppler('pdftotext', ['-layout', '-enc', 'UTF-8', '-', '-'], open()),
    ]);
    const fields = info.status === 'fulfilled' ? info.value : '';
    const content = text.status === 'fulfilled' ? text.value : '';
    const firstPage = content.split('\f', 1)[0] ?? '';
    const title = infoField(fields, 'Title')?.slice(0, 1000);
    const authorNames = infoField(fields, 'Author')
      ?.split(/\s*;\s*/)
      .slice(0, 100)
      .map((name) => name.slice(0, 500));
    const keywords = infoField(fields, 'Keywords')
      ?.split(/[,;]/)
      .map((keyword) => keyword.trim())
      .filter(Boolean)
      .slice(0, 100);
    const doi = firstPage
      .match(/(?:doi\s*:\s*|doi\.org\/)(10\.\d{4,9}\/[^\s<>"]+)/i)?.[1]
      ?.replace(/[.,;]+$/, '')
      .slice(0, 500);
    const metadata = {
      ...typeMetadata(type, firstPage),
      ...(keywords?.length ? { keywords } : {}),
      ...(doi ? { doi } : {}),
    };
    const textYear = infoField(firstPage, '(?:Ano|Year)');
    const year =
      textYear && /^[1-9]\d{3}$/.test(textYear) ? Number(textYear) : undefined;
    const suggestions = {
      ...(year ? { year } : {}),
      ...(title ? { title } : {}),
      ...(authorNames?.length ? { authorNames } : {}),
      ...(Object.keys(metadata).length ? { metadata } : {}),
    };
    const referenceResult = extractReferences(content);
    const references = referenceResult.references;
    const metadataStatus =
      title && authorNames?.length
        ? 'completed'
        : Object.keys(suggestions).length
          ? 'partial'
          : 'failed';
    const referencesStatus = !content.trim()
      ? 'failed'
      : !references.length || referenceResult.limited
        ? 'partial'
        : 'completed';
    return {
      extraction: {
        metadataStatus,
        referencesStatus,
        processedAt: new Date(),
        source: 'poppler',
        suggestions,
        ...(metadataStatus !== 'completed'
          ? {
              metadataErrorCode:
                info.status === 'rejected'
                  ? 'PDF_INFO_FAILED'
                  : 'INCOMPLETE_PDF_METADATA',
            }
          : {}),
        ...(referencesStatus !== 'completed'
          ? {
              referencesErrorCode:
                text.status === 'rejected'
                  ? 'PDF_TEXT_FAILED'
                  : !content.trim()
                    ? 'NO_TEXT_LAYER'
                    : referenceResult.limited
                      ? 'REFERENCE_LIMIT'
                      : 'REFERENCES_NOT_DETECTED',
            }
          : {}),
      },
      references,
    };
  }
}

const metadataLabels = {
  journal: '(?:Periódico|Journal)',
  conference: '(?:Conferência|Conference)',
  institution: '(?:Instituição|Institution)',
  program: '(?:Programa|Program)',
  course: '(?:Curso|Course)',
  organization: '(?:Organização emissora|Issuing organization)',
  laboratory: '(?:Laboratório|Laboratory)',
  version: '(?:Versão|Version)',
  reportNumber: '(?:Número do relatório|Report number)',
  protocolId: '(?:Identificador do protocolo|Protocol ID)',
} as const;

type ExtractedKey = keyof typeof metadataLabels;

const keysByType: Record<DocumentType, ExtractedKey[]> = {
  [DocumentType.JournalArticle]: ['journal'],
  [DocumentType.ConferencePaper]: ['conference'],
  [DocumentType.Thesis]: ['institution', 'program'],
  [DocumentType.Dissertation]: ['institution', 'program'],
  [DocumentType.UndergraduateThesis]: ['institution', 'course'],
  [DocumentType.TechnicalReport]: ['organization', 'version', 'reportNumber'],
  [DocumentType.ExperimentalProtocol]: [
    'institution',
    'laboratory',
    'version',
    'protocolId',
  ],
};

function typeMetadata(type: DocumentType, firstPage: string): DocumentMetadata {
  const metadata: DocumentMetadata = {};
  for (const key of keysByType[type]) {
    const value = infoField(firstPage, metadataLabels[key]);
    if (value) metadata[key] = value.slice(0, 2000);
  }
  return metadata;
}

function infoField(info: string, key: string): string | undefined {
  return (
    info.match(new RegExp(`^[ \\t]*${key}:[ \\t]*(.*)$`, 'im'))?.[1]?.trim() ||
    undefined
  );
}

function extractReferences(text: string): {
  references: string[];
  limited: boolean;
} {
  const section = text
    .split(
      /^\s*(?:\d+\.?\s+)?(?:referências(?: bibliográficas)?|references|bibliography)\s*$/im,
    )
    .at(1);
  if (!section) return { references: [], limited: false };
  const body = section.split(
    /^\s*(?:appendix|apêndice|anexo|acknowledgements|agradecimentos)\b.*$/im,
  )[0];
  const values = body
    .split(/\n(?=\s*(?:\[\d+\]|\d+[.)]\s)|\s*\n\s*\S)/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return {
    references: [...new Set(values)]
      .slice(0, 200)
      .map((line) => line.slice(0, 4000)),
    limited: values.length > 200 || values.some((line) => line.length > 4000),
  };
}

function runPoppler(
  command: string,
  args: string[],
  input: Readable,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      command,
      args,
      {
        timeout: 15_000,
        maxBuffer: 4 * 1024 * 1024,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          LC_ALL: 'C.UTF-8',
        },
      },
      (error, stdout) => {
        if (error)
          reject(
            error instanceof Error
              ? error
              : new Error('Falha no processamento do PDF'),
          );
        else resolve(stdout);
      },
    );
    if (!child.stdin) {
      input.destroy();
      return;
    }
    // A tool that rejects the PDF may close stdin early. Its own exit status is authoritative.
    void pipeline(input, child.stdin).catch((error: unknown) => {
      if (input.errored && input.errored !== error) reject(input.errored);
      if (
        (error as NodeJS.ErrnoException).code !== 'EPIPE' &&
        error instanceof Error
      )
        reject(error);
    });
  });
}
