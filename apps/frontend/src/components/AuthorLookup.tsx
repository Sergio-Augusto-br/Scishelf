import { useState } from 'react';
import { findAuthors, type AuthorIdentity } from '../api/documents';

export function AuthorLookup({
  onSelect,
  selected,
}: {
  onSelect: (author: AuthorIdentity | null) => void;
  selected?: AuthorIdentity;
}) {
  const [name, setName] = useState('');
  const [matches, setMatches] = useState<{
    items: AuthorIdentity[];
    page: number;
    hasNext: boolean;
  }>();
  const [message, setMessage] = useState('');

  async function search(page: number) {
    if (!name.trim()) return;
    setMessage('Buscando…');
    setMatches(undefined);
    try {
      const results = await findAuthors(name.trim(), page);
      setMatches({ ...results, page });
      setMessage(
        results.items.length ? '' : 'Nenhuma identidade com esse nome.',
      );
    } catch (error: unknown) {
      setMessage(
        error instanceof Error ? error.message : 'Falha ao consultar autores.',
      );
    }
  }

  return (
    <div className="grid gap-2">
      {selected ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>
            {selected.canonicalName} ·{' '}
            {selected.entityType === 'person' ? 'Pessoa' : 'Organização'}
          </span>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => onSelect(null)}
          >
            Limpar seleção
          </button>
        </div>
      ) : (
        <>
          <label className="grid gap-1 text-sm">
            Nome completo de um autor cadastrado
            <input
              className="input w-full"
              type="search"
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (message !== 'Buscando…') void search(1);
                }
              }}
              value={name}
              maxLength={500}
              onChange={(event) => {
                setName(event.target.value);
                setMatches(undefined);
              }}
            />
          </label>
          <button
            className="btn btn-sm justify-self-start"
            type="button"
            disabled={!name.trim() || message === 'Buscando…'}
            onClick={() => void search(1)}
          >
            Buscar identidade
          </button>
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
          {!!matches?.items.length && (
            <ul className="grid gap-2">
              {matches.items.map((author) => (
                <li key={author.id}>
                  <button
                    className="btn btn-sm h-auto py-2 whitespace-normal"
                    type="button"
                    onClick={() => onSelect(author)}
                  >
                    {author.canonicalName} ·{' '}
                    {author.entityType === 'person' ? 'Pessoa' : 'Organização'}{' '}
                    · {author.id}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {matches && (matches.page > 1 || matches.hasNext) && (
            <div className="flex flex-wrap gap-2">
              <button
                className="btn btn-sm"
                type="button"
                disabled={matches.page === 1}
                onClick={() => void search(matches.page - 1)}
              >
                Autores anteriores
              </button>
              <button
                className="btn btn-sm"
                type="button"
                disabled={!matches.hasNext}
                onClick={() => void search(matches.page + 1)}
              >
                Mais autores
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
