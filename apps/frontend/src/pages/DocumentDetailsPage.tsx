import { useEffect, useState } from 'react';
import {
  documentTypeLabels,
  getDocument,
  type ScientificDocument,
} from '../api/documents';

type PageState =
  | { status: 'loading' }
  | { status: 'success'; document: ScientificDocument }
  | { status: 'error'; message: string };

export function DocumentDetailsPage({ id }: { id: string }) {
  const [requestKey, setRequestKey] = useState(0);
  const [state, setState] = useState<PageState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    getDocument(id, controller.signal)
      .then((document) => setState({ status: 'success', document }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Falha ao carregar o documento.',
          });
        }
      });
    return () => controller.abort();
  }, [id, requestKey]);

  function retry(): void {
    setState({ status: 'loading' });
    setRequestKey((key) => key + 1);
  }

  if (state.status === 'loading') {
    return (
      <section className="page-section card card-border bg-base-100 p-5 sm:p-8">
        <p className="flex items-center gap-3" role="status">
          <span
            aria-hidden="true"
            className="loading loading-spinner loading-sm"
          />
          Carregando documento…
        </p>
      </section>
    );
  }

  if (state.status === 'error') {
    return (
      <section
        aria-labelledby="detail-error-title"
        className="page-section card card-border bg-base-100 p-5 sm:p-8"
      >
        <div
          className="feedback feedback--error alert alert-error alert-soft text-base-content block space-y-3"
          role="alert"
        >
          <h2
            className="text-2xl font-bold tracking-tight sm:text-3xl"
            id="detail-error-title"
          >
            Documento indisponível
          </h2>
          <p>{state.message}</p>
          <button className="btn" type="button" onClick={retry}>
            Tentar novamente
          </button>
        </div>
      </section>
    );
  }

  const document = state.document;
  return (
    <article
      aria-labelledby="document-title"
      className="page-section card card-border bg-base-100 p-5 sm:p-8"
    >
      <a
        className="back-link link mb-6 inline-block text-sm font-semibold"
        href="#catalog"
      >
        ← Voltar para o catálogo
      </a>
      <div className="detail-heading mb-8 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow mb-2 text-xs font-semibold tracking-wider text-base-content/70 uppercase">
            {documentTypeLabels[document.documentType]}
          </p>
          <h2
            className="text-2xl font-bold tracking-tight sm:text-3xl"
            id="document-title"
          >
            {document.title ?? 'Documento sem título'}
          </h2>
          <p className="document-id mt-3 text-sm text-base-content/70">
            Identificador: <code>{document.id}</code>
          </p>
        </div>
        <div className="status-stack flex flex-wrap gap-2 sm:flex-col sm:items-end">
          <span
            className={`badge badge-soft text-base-content ${document.validationStatus === 'quarantine' ? 'badge-warning' : 'badge-success'}`}
          >
            {document.validationStatus === 'quarantine'
              ? 'Em quarentena'
              : 'Aprovado'}
          </span>
          <span className="badge badge-ghost">
            {visibilityLabels[document.visibility]}
          </span>
        </div>
      </div>

      <section
        aria-labelledby="bibliographic-title"
        className="detail-block border-t border-base-300 py-6"
      >
        <h3 className="text-lg font-semibold" id="bibliographic-title">
          Dados bibliográficos
        </h3>
        <dl className="metadata-grid grid gap-5 sm:grid-cols-2">
          <MetadataItem
            label="Autoria"
            value={document.authors
              .map((author) => author.nameSnapshot)
              .join(', ')}
          />
          <MetadataItem label="Ano" value={document.year} />
          <MetadataItem
            label="DOI normalizado"
            value={document.normalizedDoi}
          />
          {Object.entries(document.metadata).map(([key, valueToShow]) => (
            <MetadataItem
              key={key}
              label={metadataLabels[key] ?? key}
              value={valueToShow}
            />
          ))}
        </dl>
      </section>

      <section
        aria-labelledby="issues-title"
        className="detail-block border-t border-base-300 py-6"
      >
        <h3 className="text-lg font-semibold" id="issues-title">
          Pendências de validação
        </h3>
        {document.validationIssues.length === 0 ? (
          <p>Nenhuma pendência registrada.</p>
        ) : (
          <ul className="validation-issues grid gap-3">
            {document.validationIssues.map((issue) => (
              <li
                className="alert alert-warning alert-soft text-base-content block space-y-2"
                key={`${issue.code}-${issue.field}`}
              >
                <strong>{issue.message}</strong>
                <span className="block text-sm">
                  Campo: {issue.field} · <code>{issue.code}</code>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="record-title"
        className="detail-block border-t border-base-300 py-6"
      >
        <h3 className="text-lg font-semibold" id="record-title">
          Registro
        </h3>
        <dl className="metadata-grid grid gap-5 sm:grid-cols-2">
          <MetadataItem
            label="Arquivo PDF"
            value={
              storageLabels[document.storageStatus] ?? document.storageStatus
            }
          />
          <MetadataItem
            label="Criado em"
            value={formatDate(document.createdAt)}
          />
          <MetadataItem
            label="Atualizado em"
            value={formatDate(document.updatedAt)}
          />
        </dl>
      </section>
    </article>
  );
}

const metadataLabels: Record<string, string> = {
  doi: 'DOI informado',
  keywords: 'Palavras-chave',
  journal: 'Periódico',
  conference: 'Conferência',
  pages: 'Páginas',
  institution: 'Instituição',
  program: 'Programa',
  degree: 'Nível',
  advisor: 'Orientação',
  course: 'Curso',
  organization: 'Organização',
  reportNumber: 'Número do relatório',
  version: 'Versão',
  laboratory: 'Laboratório',
  protocolDate: 'Data do protocolo',
  protocolId: 'Identificador institucional',
};

const visibilityLabels = {
  restricted: 'Restrito',
  public: 'Público',
  removed: 'Removido',
};

const storageLabels: Record<string, string> = {
  pending: 'Ainda não enviado',
  ready: 'Disponível',
  cleanup_pending: 'Remoção pendente',
  removed: 'Removido',
};

function MetadataItem({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null || value === '') return null;
  return (
    <div>
      <dt className="text-xs font-semibold text-base-content/70">{label}</dt>
      <dd className="mt-1">{formatValue(value)}</dd>
    </div>
  );
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) return value.map(formatValue).join(', ');
  if (value !== null && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>)
      .map(formatValue)
      .join(', ');
  }
  return '—';
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}
