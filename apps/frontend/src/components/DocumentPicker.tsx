import { useState } from 'react';
import {
  listCatalog,
  listQuarantine,
  type DocumentPage,
} from '../api/documents';

export function DocumentPicker({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (value: string) => void;
}) {
  const [q, setQuery] = useState('');
  const [quarantine, setQuarantine] = useState(false);
  const [results, setResults] = useState<DocumentPage>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function search(page: number) {
    onSelect('');
    setBusy(true);
    setMessage('Buscando…');
    try {
      const documents = await (quarantine ? listQuarantine : listCatalog)({
        q: q.trim(),
        page,
      });
      setResults(documents);
      setMessage(documents.total ? '' : 'Nenhum documento encontrado.');
    } catch (error: unknown) {
      setResults(undefined);
      setMessage(
        error instanceof Error
          ? error.message
          : 'Falha ao consultar documentos.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          Título ou palavra-chave
          <input
            className="input"
            type="search"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (!busy) void search(1);
              }
            }}
            maxLength={200}
            value={q}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Conjunto
          <select
            className="select"
            value={quarantine ? 'quarantine' : 'approved'}
            onChange={(event) =>
              setQuarantine(event.target.value === 'quarantine')
            }
          >
            <option value="approved">Aprovados</option>
            <option value="quarantine">Quarentena</option>
          </select>
        </label>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void search(1)}
        >
          Buscar documentos
        </button>
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {!!results?.items.length && (
        <>
          <label className="grid gap-1 text-sm">
            Documento encontrado
            <select
              className="select w-full"
              value={
                results.items.some(({ id }) => id === selected) ? selected : ''
              }
              onChange={(event) => onSelect(event.target.value)}
            >
              <option value="">Selecione</option>
              {results.items.map((document) => (
                <option value={document.id} key={document.id}>
                  {document.title ?? 'Sem título'} ·{' '}
                  {document.authors
                    .map(({ nameSnapshot }) => nameSnapshot)
                    .join(', ')}{' '}
                  · {document.year ?? 's/ ano'}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            {results.page > 1 && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => void search(results.page - 1)}
              >
                Anterior
              </button>
            )}
            {results.page * results.limit < results.total && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => void search(results.page + 1)}
              >
                Próxima
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
