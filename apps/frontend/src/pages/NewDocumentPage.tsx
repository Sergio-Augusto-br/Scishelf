import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import {
  createDocument,
  documentTypeLabels,
  type CreateDocumentPayload,
  type CreateDocumentResponse,
  type DocumentType,
} from '../api/documents';

type SubmissionState =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'success'; result: CreateDocumentResponse }
  | { status: 'error'; messages: string[] };

const articleTypes: DocumentType[] = ['journal_article', 'conference_paper'];

const yearTypes: DocumentType[] = [
  'thesis',
  'dissertation',
  'undergraduate_thesis',
  'technical_report',
];

export function NewDocumentPage() {
  const [documentType, setDocumentType] =
    useState<DocumentType>('journal_article');
  const [submission, setSubmission] = useState<SubmissionState>({
    status: 'idle',
  });

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const result = buildPayload(new FormData(form), documentType);

    if ('errors' in result) {
      setSubmission({ status: 'error', messages: result.errors });
      return;
    }

    setSubmission({ status: 'submitting' });
    try {
      const response = await createDocument(result.payload);
      setSubmission({ status: 'success', result: response });
      form.reset();
      setDocumentType('journal_article');
    } catch (error: unknown) {
      const messages =
        error instanceof ApiError && error.details.length > 0
          ? error.details
          : [
              error instanceof Error
                ? error.message
                : 'Não foi possível cadastrar o documento.',
            ];
      setSubmission({ status: 'error', messages });
    }
  }

  return (
    <section
      aria-labelledby="new-document-title"
      className="page-section card card-border bg-base-100 p-5 sm:p-8"
    >
      <div className="page-heading page-heading--compact mb-8 max-w-3xl">
        <div>
          <p className="eyebrow mb-2 text-xs font-semibold tracking-wider text-base-content/70 uppercase">
            Cadastro manual
          </p>
          <h2
            className="text-2xl font-bold tracking-tight sm:text-3xl"
            id="new-document-title"
          >
            Novo documento
          </h2>
          <p className="mt-3 text-base-content/70">
            Preencha os dados conforme o tipo do documento. O registro ficará
            restrito até a revisão do Pesquisador.
          </p>
        </div>
      </div>

      <form
        aria-busy={submission.status === 'submitting'}
        className="document-form grid max-w-4xl gap-6"
        onSubmit={(event) => void submit(event)}
      >
        <fieldset
          className="fieldset rounded-box border border-base-300 bg-base-100 p-4 text-base sm:p-6"
          disabled={submission.status === 'submitting'}
        >
          <legend className="fieldset-legend text-base">Dados comuns</legend>
          <div className="form-grid grid gap-5 sm:grid-cols-2">
            <div className="field field--wide col-span-full grid min-w-0 content-start gap-2">
              <label className="text-sm font-semibold" htmlFor="documentType">
                Tipo de documento
              </label>
              <select
                className="select w-full"
                id="documentType"
                name="documentType"
                value={documentType}
                onChange={(event) => {
                  setDocumentType(event.target.value as DocumentType);
                  setSubmission({ status: 'idle' });
                }}
              >
                {Object.entries(documentTypeLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field field--wide col-span-full grid min-w-0 content-start gap-2">
              <label className="text-sm font-semibold" htmlFor="title">
                Título
              </label>
              <input
                className="input w-full"
                id="title"
                maxLength={1000}
                name="title"
                required
                type="text"
              />
            </div>

            <div className="field grid min-w-0 content-start gap-2">
              <label className="text-sm font-semibold" htmlFor="authorName">
                Autor ou responsável
              </label>
              <input
                className="input w-full"
                id="authorName"
                name="authorName"
                required
                type="text"
              />
            </div>

            <div className="field grid min-w-0 content-start gap-2">
              <label className="text-sm font-semibold" htmlFor="entityType">
                Natureza da autoria
              </label>
              <select
                className="select w-full"
                id="entityType"
                name="entityType"
              >
                <option value="person">Pessoa</option>
                <option value="organization">Organização</option>
              </select>
            </div>

            {yearTypes.includes(documentType) && (
              <div className="field grid min-w-0 content-start gap-2">
                <label className="text-sm font-semibold" htmlFor="year">
                  Ano
                </label>
                <input
                  className="input w-full"
                  id="year"
                  max="9999"
                  min="1000"
                  name="year"
                  required
                  type="number"
                />
              </div>
            )}

            <div className="field field--wide col-span-full grid min-w-0 content-start gap-2">
              <label className="text-sm font-semibold" htmlFor="keywords">
                Palavras-chave
              </label>
              <input
                className="input w-full"
                aria-describedby="keywords-help"
                id="keywords"
                name="keywords"
                type="text"
              />
              <small
                className="text-sm text-base-content/70"
                id="keywords-help"
              >
                Separe os termos com vírgulas.
              </small>
            </div>
          </div>
        </fieldset>

        <fieldset
          className="fieldset rounded-box border border-base-300 bg-base-100 p-4 text-base sm:p-6"
          disabled={submission.status === 'submitting'}
          key={documentType}
        >
          <legend className="fieldset-legend text-base">
            Dados específicos
          </legend>
          <div className="form-grid grid gap-5 sm:grid-cols-2">
            {articleTypes.includes(documentType) && (
              <ArticleFields documentType={documentType} />
            )}
            {(documentType === 'thesis' || documentType === 'dissertation') && (
              <GraduateWorkFields documentType={documentType} />
            )}
            {documentType === 'undergraduate_thesis' && (
              <UndergraduateWorkFields />
            )}
            {documentType === 'technical_report' && <TechnicalReportFields />}
            {documentType === 'experimental_protocol' && <ProtocolFields />}
          </div>
        </fieldset>

        {submission.status === 'error' && (
          <div
            className="feedback feedback--error alert alert-error alert-soft text-base-content block space-y-3"
            role="alert"
          >
            <strong>Revise os dados informados:</strong>
            <ul className="list-disc space-y-1 pl-5">
              {submission.messages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
        )}

        {submission.status === 'success' && (
          <div
            className="feedback feedback--success alert alert-success alert-soft text-base-content mb-5 block space-y-3"
            role="status"
          >
            <h3 className="text-lg font-semibold">Documento recebido</h3>
            <dl className="result-details grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-base-content/70">
                  Identificador
                </dt>
                <dd className="mt-1">
                  <code>{submission.result.id}</code>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-base-content/70">
                  Estado
                </dt>
                <dd className="mt-1">Quarentena / restrito</dd>
              </div>
            </dl>
            <IssueList issues={submission.result.validationIssues} />
            <div className="action-row mt-4 flex flex-wrap items-center gap-3">
              <a className="btn" href={`#documents/${submission.result.id}`}>
                Ver registro
              </a>
              <a className="text-link link font-semibold" href="#catalog">
                Voltar ao catálogo
              </a>
            </div>
          </div>
        )}

        <button
          className="btn"
          disabled={submission.status === 'submitting'}
          type="submit"
        >
          {submission.status === 'submitting' && (
            <span
              aria-hidden="true"
              className="loading loading-spinner loading-sm"
            />
          )}
          {submission.status === 'submitting'
            ? 'Enviando…'
            : 'Cadastrar documento'}
        </button>
      </form>
    </section>
  );
}

function ArticleFields({ documentType }: { documentType: DocumentType }) {
  return (
    <>
      <div className="field field--wide col-span-full grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="doi">
          DOI
        </label>
        <input
          className="input w-full"
          aria-describedby="doi-help"
          id="doi"
          name="doi"
          type="text"
        />
        <small className="text-sm text-base-content/70" id="doi-help">
          Aceita 10.xxxx/..., doi:... ou URL doi.org. Sem DOI, o artigo será
          cadastrado com uma pendência.
        </small>
      </div>
      {documentType === 'journal_article' ? (
        <div className="field grid min-w-0 content-start gap-2">
          <label className="text-sm font-semibold" htmlFor="journal">
            Periódico
          </label>
          <input
            className="input w-full"
            id="journal"
            name="journal"
            type="text"
          />
        </div>
      ) : (
        <div className="field grid min-w-0 content-start gap-2">
          <label className="text-sm font-semibold" htmlFor="conference">
            Conferência
          </label>
          <input
            className="input w-full"
            id="conference"
            name="conference"
            type="text"
          />
        </div>
      )}
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="pages">
          Páginas
        </label>
        <input className="input w-full" id="pages" name="pages" type="text" />
      </div>
    </>
  );
}

function GraduateWorkFields({ documentType }: { documentType: DocumentType }) {
  return (
    <>
      <RequiredTextField id="institution" label="Instituição" />
      <RequiredTextField id="program" label="Programa" />
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="advisor">
          Orientador
        </label>
        <input
          className="input w-full"
          id="advisor"
          name="advisor"
          type="text"
        />
      </div>
      <input
        name="degree"
        type="hidden"
        value={documentType === 'thesis' ? 'doctorate' : 'masters'}
      />
    </>
  );
}

function UndergraduateWorkFields() {
  return (
    <>
      <RequiredTextField id="institution" label="Instituição" />
      <RequiredTextField id="course" label="Curso" />
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="advisor">
          Orientador
        </label>
        <input
          className="input w-full"
          id="advisor"
          name="advisor"
          type="text"
        />
      </div>
    </>
  );
}

function TechnicalReportFields() {
  return (
    <>
      <RequiredTextField id="organization" label="Organização" />
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="reportNumber">
          Número ou código
        </label>
        <input
          className="input w-full"
          aria-describedby="report-id-help"
          id="reportNumber"
          name="reportNumber"
          type="text"
        />
      </div>
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="version">
          Versão
        </label>
        <input
          className="input w-full"
          aria-describedby="report-id-help"
          id="version"
          name="version"
          type="text"
        />
        <small className="text-sm text-base-content/70" id="report-id-help">
          Informe o código do relatório ou a versão.
        </small>
      </div>
    </>
  );
}

function ProtocolFields() {
  return (
    <>
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="institution">
          Instituição
        </label>
        <input
          className="input w-full"
          aria-describedby="protocol-responsible-help"
          id="institution"
          name="institution"
          type="text"
        />
      </div>
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="laboratory">
          Laboratório
        </label>
        <input
          className="input w-full"
          aria-describedby="protocol-responsible-help"
          id="laboratory"
          name="laboratory"
          type="text"
        />
        <small
          className="text-sm text-base-content/70"
          id="protocol-responsible-help"
        >
          Informe a instituição ou o laboratório responsável.
        </small>
      </div>
      <RequiredTextField id="version" label="Versão" />
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="protocolDate">
          Data do protocolo
        </label>
        <input
          className="input w-full"
          id="protocolDate"
          name="protocolDate"
          required
          type="date"
        />
      </div>
      <div className="field grid min-w-0 content-start gap-2">
        <label className="text-sm font-semibold" htmlFor="protocolId">
          Identificador institucional
        </label>
        <input
          className="input w-full"
          id="protocolId"
          name="protocolId"
          type="text"
        />
      </div>
    </>
  );
}

function RequiredTextField({ id, label }: { id: string; label: string }) {
  return (
    <div className="field grid min-w-0 content-start gap-2">
      <label className="text-sm font-semibold" htmlFor={id}>
        {label}
      </label>
      <input className="input w-full" id={id} name={id} required type="text" />
    </div>
  );
}

function IssueList({
  issues,
}: {
  issues: CreateDocumentResponse['validationIssues'];
}) {
  if (issues.length === 0) return null;
  return (
    <div className="issue-list space-y-2">
      <strong>Pendências para revisão</strong>
      <ul className="list-disc space-y-1 pl-5">
        {issues.map((issue) => (
          <li key={`${issue.code}-${issue.field}`}>
            {issue.message} <code>{issue.code}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function buildPayload(
  data: FormData,
  documentType: DocumentType,
): { payload: CreateDocumentPayload } | { errors: string[] } {
  const errors: string[] = [];
  if (!value(data, 'title')) errors.push('Informe o título.');
  if (!value(data, 'authorName'))
    errors.push('Informe o autor ou responsável.');
  const doi = value(data, 'doi');
  if (doi && !/^10\.\d{4,9}\/\S+$/i.test(normalizeDoi(doi))) {
    errors.push('O DOI informado não possui sintaxe válida.');
  }

  if (
    documentType === 'technical_report' &&
    !value(data, 'reportNumber') &&
    !value(data, 'version')
  ) {
    errors.push('Informe o número/código do relatório ou uma versão.');
  }

  if (
    documentType === 'experimental_protocol' &&
    !value(data, 'institution') &&
    !value(data, 'laboratory')
  ) {
    errors.push('Informe a instituição ou o laboratório responsável.');
  }

  if (errors.length > 0) return { errors };

  const metadata = compact({
    doi,
    keywords: commaSeparated(data, 'keywords'),
    journal: value(data, 'journal'),
    conference: value(data, 'conference'),
    pages: value(data, 'pages'),
    institution: value(data, 'institution'),
    program: value(data, 'program'),
    degree: value(data, 'degree'),
    advisor: value(data, 'advisor')
      ? { name: value(data, 'advisor') }
      : undefined,
    course: value(data, 'course'),
    organization: value(data, 'organization'),
    reportNumber: value(data, 'reportNumber'),
    version: value(data, 'version'),
    laboratory: value(data, 'laboratory'),
    protocolDate: value(data, 'protocolDate'),
    protocolId: value(data, 'protocolId'),
  });

  const year = value(data, 'year');
  return {
    payload: {
      documentType,
      title: value(data, 'title'),
      authors: [
        {
          name: value(data, 'authorName'),
          entityType:
            value(data, 'entityType') === 'organization'
              ? 'organization'
              : 'person',
        },
      ],
      ...(year ? { year: Number(year) } : {}),
      metadata,
    },
  };
}

function value(data: FormData, name: string): string {
  const entry = data.get(name);
  return typeof entry === 'string' ? entry.trim() : '';
}

function commaSeparated(data: FormData, name: string): string[] | undefined {
  const items = value(data, name)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? [...new Set(items)] : undefined;
}

function compact(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([, item]) => item !== '' && item !== undefined,
    ),
  );
}

function normalizeDoi(valueToNormalize: string): string {
  return valueToNormalize
    .trim()
    .replace(/^doi:\s*/i, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .trim();
}
