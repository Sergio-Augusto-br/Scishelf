import { useEffect, useState, type FormEvent } from 'react';
import { fieldText } from '../form';
import {
  decideCandidate,
  findCitationSuggestions,
  listCitations,
  resolveCitation,
  saveCandidate,
  type Citation,
  type CitationCandidate,
  type CitationSnapshot,
} from '../api/citations';
import { DocumentPicker } from './DocumentPicker';

export function DocumentCitations({
  id,
  historical,
  refresh,
}: {
  id: string;
  historical: boolean;
  refresh: string;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof listCitations>>>();
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [edit, setEdit] = useState<CitationCandidate | 'new'>();
  const [resolving, setResolving] = useState<Citation>();
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listCitations(id, page, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [id, page, version, refresh]);

  async function act(action: () => Promise<unknown>) {
    setWorking(true);
    setError('');
    try {
      await action();
      setEdit(undefined);
      setResolving(undefined);
      setVersion((key) => key + 1);
    } catch (reason: unknown) {
      setError(errorMessage(reason));
    } finally {
      setWorking(false);
    }
  }

  const statuses = {
    pending: 'Pendente',
    confirmed: 'Confirmado',
    rejected: 'Rejeitado',
  };
  return (
    <section
      className="grid gap-4 border-t border-base-300 py-6"
      aria-labelledby="citations-heading"
    >
      <h3 className="text-lg font-semibold" id="citations-heading">
        Citações e referências
      </h3>
      {!historical && (
        <button
          className="btn justify-self-start"
          type="button"
          disabled={working}
          onClick={() => setEdit('new')}
        >
          Cadastrar referência manual
        </button>
      )}
      {edit && (
        <CandidateForm
          key={edit === 'new' ? edit : edit.id}
          initial={edit === 'new' ? undefined : edit.snapshot}
          busy={working}
          onSave={(snapshot) =>
            act(() =>
              saveCandidate(id, snapshot, edit === 'new' ? undefined : edit.id),
            )
          }
          onCancel={() => setEdit(undefined)}
        />
      )}
      {error && (
        <p className="alert alert-error alert-soft" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Carregando referências…</p>}
      {data && !data.candidates.length && !data.citations.length && (
        <p>Sem referências nesta página.</p>
      )}
      {!historical && !!data?.candidates.length && (
        <div className="grid gap-2">
          <h4 className="font-semibold">Fila de revisão</h4>
          <ul className="grid gap-3">
            {data.candidates.map((candidate) => (
              <li
                key={candidate.id}
                className="card card-border grid gap-2 p-4"
              >
                <p className="text-sm">
                  {candidate.origin === 'manual' ? 'Manual' : 'Extraída do PDF'}{' '}
                  · {statuses[candidate.status]}
                  {candidate.decidedAt
                    ? ` · ${formatDecision(candidate.decidedAt)}`
                    : ''}
                </p>
                <Snapshot snapshot={candidate.snapshot} />
                {candidate.status === 'pending' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="btn btn-sm"
                      disabled={working}
                      type="button"
                      onClick={() => setEdit(candidate)}
                    >
                      Editar
                    </button>
                    <button
                      className="btn btn-sm"
                      disabled={working || edit === candidate}
                      type="button"
                      onClick={() =>
                        void act(() =>
                          decideCandidate(
                            id,
                            candidate.id,
                            true,
                            candidate.updatedAt,
                          ),
                        )
                      }
                    >
                      Confirmar referência
                    </button>
                    <button
                      className="btn btn-sm"
                      disabled={working || edit === candidate}
                      type="button"
                      onClick={() =>
                        void act(() =>
                          decideCandidate(
                            id,
                            candidate.id,
                            false,
                            candidate.updatedAt,
                          ),
                        )
                      }
                    >
                      Rejeitar
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!!data?.citations.length && (
        <div className="grid gap-2">
          <h4 className="font-semibold">Referências confirmadas</h4>
          <ul className="grid gap-3">
            {data.citations.map((citation) => (
              <li key={citation.id} className="card card-border grid gap-2 p-4">
                <p className="text-sm">
                  {citation.origin === 'manual' ? 'Manual' : 'Extraída do PDF'}{' '}
                  · Confirmada em {formatDecision(citation.confirmedAt)}
                </p>
                <Snapshot snapshot={citation.snapshot} />
                {citation.citedDocumentId && (
                  <a
                    className="link"
                    href={`#documents/${citation.citedDocumentId}`}
                  >
                    Abrir documento relacionado
                  </a>
                )}
                {citation.resolution && (
                  <p className="text-sm">
                    Evidência da resolução: {citation.resolution.evidence}
                  </p>
                )}
                {!citation.citedDocumentId && (
                  <p className="text-sm">
                    Referência externa ou destino ainda não resolvido
                  </p>
                )}
                {!historical && !citation.citedDocumentId && (
                  <button
                    className="btn btn-sm justify-self-start"
                    disabled={working}
                    type="button"
                    onClick={() => setResolving(citation)}
                  >
                    Resolver destino
                  </button>
                )}
                {resolving?.id === citation.id && (
                  <ResolveForm
                    id={id}
                    citationId={citation.id}
                    busy={working}
                    onCancel={() => setResolving(undefined)}
                    onResolve={(target, evidence) =>
                      act(() =>
                        resolveCitation(id, citation.id, target, evidence),
                      )
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(page > 1 || data?.hasNext) && (
        <nav
          className="flex flex-wrap gap-2"
          aria-label="Paginação das citações"
        >
          <button
            type="button"
            className="btn"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </button>
          <button
            type="button"
            className="btn"
            disabled={!data?.hasNext}
            onClick={() => setPage(page + 1)}
          >
            Próxima
          </button>
        </nav>
      )}
    </section>
  );
}

function Snapshot({ snapshot }: { snapshot: CitationSnapshot }) {
  return (
    <div className="grid gap-1 break-words">
      {snapshot.title && <strong>{snapshot.title}</strong>}
      {snapshot.authors?.length ? <p>{snapshot.authors.join('; ')}</p> : null}
      {snapshot.doi && <p className="text-sm">DOI {snapshot.doi}</p>}
      {snapshot.rawReference && <p>{snapshot.rawReference}</p>}
    </div>
  );
}

function CandidateForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial?: CitationSnapshot;
  busy: boolean;
  onSave: (snapshot: CitationSnapshot) => Promise<void>;
  onCancel: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => fieldText(data, name) || undefined;
    void onSave({
      rawReference: value('rawReference'),
      title: value('title'),
      doi: value('doi'),
      authors: value('authors')
        ?.split(';')
        .map((name) => name.trim())
        .filter(Boolean),
    });
  }

  return (
    <form className="card card-border grid gap-3 p-4" onSubmit={submit}>
      <fieldset className="fieldset grid gap-3 sm:grid-cols-2" disabled={busy}>
        <legend className="fieldset-legend">Dados da referência</legend>
        <label className="grid gap-1">
          Título citado
          <input
            className="input w-full"
            name="title"
            defaultValue={initial?.title}
            maxLength={1000}
          />
        </label>
        <label className="grid gap-1">
          DOI citado
          <input
            className="input w-full"
            name="doi"
            defaultValue={initial?.doi}
            maxLength={500}
          />
        </label>
        <label className="grid gap-1 sm:col-span-2">
          Autoria citada (separe com ponto e vírgula)
          <input
            className="input w-full"
            name="authors"
            defaultValue={initial?.authors?.join('; ')}
          />
        </label>
        <label className="grid gap-1 sm:col-span-2">
          Texto da referência
          <textarea
            className="textarea w-full"
            name="rawReference"
            defaultValue={initial?.rawReference}
            maxLength={4000}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="btn" type="submit">
            Salvar candidato
          </button>
          <button className="btn btn-ghost" type="button" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function ResolveForm({
  id,
  citationId,
  busy,
  onResolve,
  onCancel,
}: {
  id: string;
  citationId: string;
  busy: boolean;
  onResolve: (target: string, evidence: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [target, setTarget] = useState('');
  const [suggestions, setSuggestions] =
    useState<Awaited<ReturnType<typeof findCitationSuggestions>>>();
  const [message, setMessage] = useState('');

  async function suggest() {
    setMessage('Buscando…');
    try {
      const results = await findCitationSuggestions(id, citationId);
      setSuggestions(results);
      setMessage(
        results.length ? '' : 'Sem correspondência por DOI ou título.',
      );
    } catch (reason: unknown) {
      setMessage(errorMessage(reason));
    }
  }

  return (
    <form
      className="grid gap-3 rounded-box border border-base-300 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const evidence = fieldText(
          new FormData(event.currentTarget),
          'evidence',
        );
        if (evidence && target) void onResolve(target, evidence);
      }}
    >
      <fieldset className="fieldset grid gap-3" disabled={busy}>
        <legend className="fieldset-legend">Destino da referência</legend>
        <button
          type="button"
          className="btn justify-self-start"
          disabled={message === 'Buscando…'}
          onClick={() => void suggest()}
        >
          Sugerir por DOI ou título
        </button>
        {message && <p role="status">{message}</p>}
        {!!suggestions?.length && (
          <ul className="grid gap-2">
            {suggestions.map((suggestion) => (
              <li key={suggestion.id}>
                <button
                  type="button"
                  className="btn btn-sm h-auto py-2 whitespace-normal"
                  onClick={() => setTarget(suggestion.id)}
                >
                  {suggestion.title ?? 'Sem título'} ·{' '}
                  {suggestion.authors.join(', ')} ·{' '}
                  {suggestion.normalizedDoi ?? suggestion.year ?? suggestion.id}
                  {suggestion.validationStatus === 'quarantine'
                    ? ' · Quarentena'
                    : ''}
                </button>
              </li>
            ))}
          </ul>
        )}
        <DocumentPicker selected={target} onSelect={setTarget} />
        {target && <p className="break-all">Destino escolhido: {target}</p>}
        <label className="grid gap-1">
          Evidência bibliográfica da correspondência
          <textarea
            name="evidence"
            className="textarea w-full"
            maxLength={2000}
            required
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="btn" disabled={!target} type="submit">
            Confirmar destino
          </button>
          <button className="btn btn-ghost" type="button" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error
    ? reason.message
    : 'Falha na operação de citações.';
}

function formatDecision(date: string): string {
  return new Date(date).toLocaleString('pt-BR');
}
