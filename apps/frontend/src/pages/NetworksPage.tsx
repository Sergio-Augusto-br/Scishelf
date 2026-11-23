import { useEffect, useState, type FormEvent } from 'react';
import { fieldText } from '../form';
import { getAuthor, type AuthorIdentity } from '../api/documents';
import {
  authorCoauthors,
  authorNetwork,
  type Coauthors,
  type NetworkGraph,
} from '../api/networks';
import { AuthorLookup } from '../components/AuthorLookup';
import {
  CitationNetwork,
  NetworkPlot,
  TruncationNotice,
} from '../components/NetworkPlot';

export function NetworksPage({ initialId }: { initialId?: string }) {
  const [author, setAuthor] = useState<AuthorIdentity>();
  const [result, setResult] = useState<
    | { mode: 'citations'; data: NetworkGraph }
    | { mode: 'coauthors'; data: Coauthors }
  >();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!initialId) return;
    let active = true;
    getAuthor(initialId)
      .then((value) => {
        if (active) setAuthor(value);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : 'Autor indisponível.',
          );
      });
    return () => {
      active = false;
    };
  }, [initialId]);

  async function query(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!author) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      if (data.get('mode') === 'coauthors')
        setResult({
          mode: 'coauthors',
          data: await authorCoauthors(author.id),
        });
      else
        setResult({
          mode: 'citations',
          data: await authorNetwork(
            author.id,
            fieldText(data, 'depth') || '1',
            data.has('historical'),
          ),
        });
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Rede indisponível.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card card-border grid gap-5 bg-base-100 p-5 sm:p-8">
      <h2 className="text-2xl font-bold">Redes científicas</h2>
      <form onSubmit={(event) => void query(event)}>
        <fieldset className="fieldset grid gap-4 text-base" disabled={busy}>
          <AuthorLookup
            selected={author}
            onSelect={(identity) => {
              setAuthor(identity ?? undefined);
              setResult(undefined);
            }}
          />
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">
              Consulta
              <select name="mode" className="select">
                <option value="citations">
                  Quem cita os trabalhos do autor
                </option>
                <option value="coauthors">
                  Coautores e trabalhos em comum
                </option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Saltos de citação
              <select name="depth" className="select">
                <option>1</option>
                <option>2</option>
                <option>3</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="historical" className="checkbox" />{' '}
              Incluir obras históricas como raiz da rede de citações
            </label>
          </div>
          <button
            className="btn justify-self-start"
            disabled={!author}
            type="submit"
          >
            {busy ? 'Consultando…' : 'Consultar rede'}
          </button>
        </fieldset>
      </form>
      {error && (
        <p className="alert alert-error alert-soft" role="alert">
          {error}
        </p>
      )}
      {result?.mode === 'citations' && (
        <CitationNetwork network={result.data} />
      )}
      {result?.mode === 'coauthors' && author && (
        <div className="grid gap-3">
          {result.data.truncated && (
            <TruncationNotice reason={result.data.reason} />
          )}
          {result.data.items.length === 0 && <p>Nenhum coautor encontrado.</p>}
          {result.data.items.length > 0 && (
            <NetworkPlot
              label="Grafo de coautoria. A autoria escolhida está à esquerda."
              nodes={[
                { id: author.id, title: author.canonicalName, distance: 0 },
                ...result.data.items.map(({ id, name }) => ({
                  id,
                  title: name,
                  distance: 1,
                })),
              ]}
              edges={result.data.items.map(({ id }) => ({
                from: id,
                to: author.id,
              }))}
            />
          )}
          <ul className="grid gap-3">
            {result.data.items.map(({ id, name, works }) => (
              <li key={id} className="card card-border p-4">
                <a className="link font-semibold" href={`#networks/${id}`}>
                  {name}
                </a>
                <ul className="grid gap-1 pt-2">
                  {works.map((work) => (
                    <li key={work.id}>
                      <a className="link" href={`#documents/${work.id}`}>
                        {work.title ?? 'Sem título'}
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
