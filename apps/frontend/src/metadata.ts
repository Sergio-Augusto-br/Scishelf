import type { DocumentType } from './api/documents';

export const metadataLabels = {
  doi: 'DOI',
  keywords: 'Palavras-chave',
  journal: 'Periódico',
  issn: 'ISSN',
  volume: 'Volume',
  issue: 'Número',
  pages: 'Páginas',
  conference: 'Conferência',
  proceedings: 'Anais',
  isbn: 'ISBN',
  location: 'Local',
  institution: 'Instituição',
  program: 'Programa',
  degree: 'Nível',
  advisor: 'Orientação',
  course: 'Curso',
  organization: 'Organização emissora',
  reportNumber: 'Número ou código do relatório',
  version: 'Versão',
  laboratory: 'Laboratório',
  protocolDate: 'Data do protocolo',
  institutionalId: 'Identificador institucional',
  protocolId: 'Identificador do protocolo',
  equipment: 'Equipamentos',
  variables: 'Variáveis',
} as const;

export type MetadataKey = keyof typeof metadataLabels;

export const typeMetadata = {
  journal_article: ['journal', 'issn', 'volume', 'issue', 'pages'],
  conference_paper: ['conference', 'proceedings', 'isbn', 'location', 'pages'],
  thesis: ['institution', 'program', 'degree', 'advisor', 'institutionalId'],
  dissertation: [
    'institution',
    'program',
    'degree',
    'advisor',
    'institutionalId',
  ],
  undergraduate_thesis: ['institution', 'course', 'advisor', 'institutionalId'],
  technical_report: ['organization', 'reportNumber', 'version'],
  experimental_protocol: [
    'institution',
    'laboratory',
    'protocolDate',
    'version',
    'protocolId',
    'equipment',
    'variables',
  ],
} as const satisfies Record<DocumentType, readonly MetadataKey[]>;
