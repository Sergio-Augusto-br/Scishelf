import { useState, type FormEvent } from 'react';
import { fieldText } from '../form';
import { metadataLabels } from '../metadata';
import { ApiError } from '../api/client';
import {
  approveDocument,
  deleteDocument,
  pdfUrl,
  retryExtraction,
  retryFile,
  uploadPdf,
  type ScientificDocument,
} from '../api/documents';
import { documentNetwork, type NetworkGraph } from '../api/networks';
import { DocumentForm } from './DocumentForm';
import { CitationNetwork } from './NetworkPlot';

export function DocumentActions({
  record,
  onChange,
  onRefresh,
}: {
  record: ScientificDocument;
  onChange: (record: ScientificDocument) => void;
  onRefresh: () => void;
}) {
  const [mode, setMode] = useState<'edit' | 'suggestions'>();
  const [messages, setMessages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmDeletion, setConfirmDeletion] = useState(false);
  const [network, setNetwork] = useState<NetworkGraph>();
  const historical = !!record.deletedAt;
  const article =
    record.documentType === 'journal_article' ||
    record.documentType === 'conference_paper';
  const extraction = record.extraction;

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setMessages([]);
    try {
      await action();
    } catch (error: unknown) {
      setMessages(
        error instanceof ApiError && error.details.length
          ? error.details
          : [error instanceof Error ? error.message : 'Falha na operação.'],
      );
    } finally {
      setBusy(false);
    }
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!data.has('reviewed')) return;
    const evidence = fieldText(data, 'evidence') || undefined;
    void act(async () => {
      onChange(await approveDocument(record.id, record.revision, evidence));
    });
  }

  return (
    <div className="grid gap-5 border-t border-base-300 pt-6">
      {!!messages.length && (
        <ul className="alert alert-error alert-soft block" role="alert">
          {messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
      <section className="grid gap-3" aria-labelledby="pdf-heading">
        <h3 className="text-lg font-semibold" id="pdf-heading">
          Arquivo e extração
        </h3>
        {!historical && record.storageStatus === 'ready' && (
          <div className="flex flex-wrap gap-2">
            <a
              className="btn"
              href={pdfUrl(record.id)}
              target="_blank"
              rel="noreferrer"
            >
              Abrir PDF
            </a>
            <a className="btn" href={pdfUrl(record.id, true)}>
              Baixar PDF
            </a>
          </div>
        )}
        {!historical &&
          ((record.storageStatus === 'pending' && !record.fileId) ||
            record.storageStatus === 'unavailable') && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const file = new FormData(event.currentTarget).get('file');
                if (file instanceof File && file.size)
                  void act(async () =>
                    onChange(await uploadPdf(record.id, file)),
                  );
              }}
            >
              <fieldset
                className="fieldset flex flex-wrap items-end gap-3"
                disabled={busy}
              >
                <label className="grid gap-1 text-sm">
                  Selecionar PDF · até 25 MiB
                  <input
                    className="file-input w-full"
                    type="file"
                    name="file"
                    accept="application/pdf,.pdf"
                    required
                  />
                </label>
                <button className="btn" type="submit">
                  Enviar PDF
                </button>
              </fieldset>
            </form>
          )}
        {record.fileOperation?.errorCode && (
          <p className="text-sm">
            Ocorrência {record.fileOperation.errorCode} · protocolo{' '}
            {record.fileOperation.correlationId}
          </p>
        )}
        {record.fileOperation?.manualReviewAt && (
          <button
            className="btn justify-self-start"
            type="button"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                await retryFile(record.id);
                onRefresh();
              })
            }
          >
            Repetir recuperação do arquivo
          </button>
        )}
        {record.storageStatus === 'ready' && (
          <div className="grid gap-2 text-sm">
            <p>
              Metadados: {extractionLabel(extraction.metadataStatus)}
              {extraction.metadataErrorCode
                ? ` · ${extraction.metadataErrorCode}`
                : ''}
            </p>
            <p>
              Referências: {extractionLabel(extraction.referencesStatus)}
              {extraction.referencesErrorCode
                ? ` · ${extraction.referencesErrorCode}`
                : ''}
            </p>
            {extraction.processedAt && (
              <p>
                Processado em{' '}
                {new Date(extraction.processedAt).toLocaleString('pt-BR')}
                {extraction.source ? ' · Poppler' : ''}
              </p>
            )}
            {!historical &&
              (extraction.metadataStatus === 'failed' ||
                extraction.referencesStatus === 'failed') && (
                <button
                  className="btn btn-sm justify-self-start"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await retryExtraction(record.id);
                      onRefresh();
                    })
                  }
                >
                  Repetir extração com falha
                </button>
              )}
            {extraction.suggestions &&
              Object.keys(extraction.suggestions).length > 0 && (
                <details>
                  <summary className="cursor-pointer">
                    Sugestões extraídas do PDF
                  </summary>
                  <dl className="grid gap-1 py-2">
                    {extraction.suggestions.title && (
                      <div>
                        <dt className="inline font-semibold">Título </dt>
                        <dd className="inline">
                          {extraction.suggestions.title}
                        </dd>
                      </div>
                    )}
                    {extraction.suggestions.authorNames?.length ? (
                      <div>
                        <dt className="inline font-semibold">Autoria </dt>
                        <dd className="inline">
                          {extraction.suggestions.authorNames.join('; ')}
                        </dd>
                      </div>
                    ) : null}
                    {extraction.suggestions.year && (
                      <div>
                        <dt className="inline font-semibold">Ano </dt>
                        <dd className="inline">
                          {extraction.suggestions.year}
                        </dd>
                      </div>
                    )}
                    {Object.entries(extraction.suggestions.metadata ?? {}).map(
                      ([key, value]) => {
                        const display =
                          typeof value === 'string'
                            ? value
                            : Array.isArray(value)
                              ? value
                                  .filter(
                                    (item): item is string =>
                                      typeof item === 'string',
                                  )
                                  .join(', ')
                              : '';
                        return display ? (
                          <div key={key}>
                            <dt className="inline font-semibold">
                              {metadataLabels[
                                key as keyof typeof metadataLabels
                              ] ?? key}{' '}
                            </dt>
                            <dd className="inline">{display}</dd>
                          </div>
                        ) : null;
                      },
                    )}
                  </dl>
                  {!historical && (
                    <button
                      className="btn btn-sm"
                      type="button"
                      disabled={busy}
                      onClick={() => setMode('suggestions')}
                    >
                      Revisar sugestões no formulário
                    </button>
                  )}
                </details>
              )}
          </div>
        )}
      </section>

      {!historical && (
        <section
          className="grid gap-3 border-t border-base-300 pt-5"
          aria-labelledby="review-heading"
        >
          <h3 className="text-lg font-semibold" id="review-heading">
            Edição e revisão
          </h3>
          {record.review && (
            <p className="text-sm">
              Última aprovação registrada em{' '}
              {new Date(record.review.reviewedAt).toLocaleString('pt-BR')} ·
              revisão {record.review.revision}
            </p>
          )}
          {record.review?.evidence && (
            <p className="text-sm">
              Evidência bibliográfica: {record.review.evidence}
            </p>
          )}
          {!mode && (
            <button
              className="btn justify-self-start"
              type="button"
              disabled={busy}
              onClick={() => setMode('edit')}
            >
              Editar metadados e autoria
            </button>
          )}
          {mode && (
            <DocumentForm
              key={mode}
              original={record}
              applySuggestions={mode === 'suggestions'}
              onCancel={() => setMode(undefined)}
              onSaved={() => {
                setMode(undefined);
                onRefresh();
              }}
            />
          )}
          {!mode && record.validationStatus === 'quarantine' && (
            <form onSubmit={review}>
              <fieldset
                className="fieldset grid gap-3 text-base"
                disabled={busy}
              >
                {article && (
                  <label className="grid gap-1 text-sm">
                    Evidência bibliográfica do DOI
                    <textarea
                      className="textarea w-full"
                      name="evidence"
                      maxLength={2000}
                      required
                      placeholder="Informe a fonte consultada e como ela comprova que o DOI identifica esta obra."
                    />
                  </label>
                )}
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="checkbox"
                    name="reviewed"
                    required
                  />{' '}
                  Revisei esta versão dos metadados.
                </label>
                <button className="btn justify-self-start" type="submit">
                  Aprovar documento
                </button>
              </fieldset>
            </form>
          )}
        </section>
      )}

      {(record.validationStatus === 'approved' ||
        (historical && record.wasApproved)) && (
        <section
          className="grid gap-3 border-t border-base-300 pt-5"
          aria-labelledby="network-heading"
        >
          <h3 className="text-lg font-semibold" id="network-heading">
            Rede de citações
          </h3>
          <button
            className="btn justify-self-start"
            type="button"
            disabled={busy}
            onClick={() =>
              void act(async () =>
                setNetwork(await documentNetwork(record.id, historical)),
              )
            }
          >
            Consultar obras que citam este documento
          </button>
          {network && <CitationNetwork network={network} />}
        </section>
      )}

      {!historical && (
        <section
          className="grid gap-3 border-t border-base-300 pt-5"
          aria-labelledby="deletion-heading"
        >
          <h3 className="text-lg font-semibold" id="deletion-heading">
            Exclusão global
          </h3>
          {confirmDeletion ? (
            <div
              className="grid gap-2"
              role="group"
              aria-label="Confirmar exclusão global"
            >
              <p>
                O documento sairá do catálogo e de todos os repositórios. O
                histórico e as citações serão preservados.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn btn-error btn-soft"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await deleteDocument(record.id);
                      window.location.hash = `history/${record.id}`;
                    })
                  }
                >
                  Confirmar exclusão
                </button>
                <button
                  className="btn"
                  disabled={busy}
                  type="button"
                  onClick={() => setConfirmDeletion(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              className="btn justify-self-start"
              type="button"
              disabled={busy}
              onClick={() => setConfirmDeletion(true)}
            >
              Excluir documento do acervo
            </button>
          )}
        </section>
      )}
    </div>
  );
}

function extractionLabel(
  status: ScientificDocument['extraction']['metadataStatus'],
) {
  return {
    pending: 'Pendente',
    completed: 'Concluída',
    partial: 'Parcial',
    failed: 'Falhou',
  }[status];
}
