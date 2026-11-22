import { useEffect, useState, type FormEvent } from 'react';
import {
  listCatalog,
  listQuarantine,
  type DocumentPage,
} from '../api/documents';
import { listRepositories, type RepositoryPage } from '../api/folders';
import { CreateRepositoryForm } from '../components/CreateRepositoryForm';
import { DocumentCard } from '../components/DocumentCard';
import { RepositoryCard } from '../components/RepositoryCard';

export type CatalogView = 'repositories' | 'approved' | 'quarantine';

export interface CatalogFilters {
  view: CatalogView;
  q: string;
  page: number;
}

interface CatalogPageProps {
  filters: CatalogFilters;
  onChange: (filters: CatalogFilters) => void;
}

export function CatalogPage({ filters, onChange }: CatalogPageProps) {
  const [search, setSearch] = useState(filters.q);
  const [creating, setCreating] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState('');

  function searchCatalog(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onChange({ ...filters, q: search.trim(), page: 1 });
  }

  return (
    <section
      aria-labelledby="catalog-title"
      className="page-section card card-border bg-base-100 p-5 sm:p-8"
    >
      <div className="page-heading mb-8 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2
            className="text-2xl font-bold tracking-tight sm:text-3xl"
            id="catalog-title"
          >
            Catálogo
          </h2>
          <p className="mt-2 text-base-content/70">
            Organize seu acervo científico em repositórios.
          </p>
        </div>
        <a className="btn" href="#new">
          Cadastrar documento
        </a>
      </div>

      <form
        aria-label="Busca no catálogo"
        className="catalog-search mb-8 grid gap-4 md:grid-cols-[minmax(0,1fr)_15rem_auto] md:items-end"
        onSubmit={searchCatalog}
        role="search"
      >
        <div className="field grid min-w-0 content-start gap-2">
          <label className="text-sm font-semibold" htmlFor="catalog-search">
            Buscar
          </label>
          <input
            className="input w-full"
            id="catalog-search"
            maxLength={200}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={
              filters.view === 'repositories'
                ? 'Nome ou descrição do repositório'
                : 'Título ou palavra-chave do documento'
            }
            type="search"
            value={search}
          />
        </div>
        <div className="field grid min-w-0 content-start gap-2">
          <label className="text-sm font-semibold" htmlFor="catalog-filter">
            Filtro de busca
          </label>
          <select
            className="select w-full"
            id="catalog-filter"
            onChange={(event) =>
              onChange({
                view: event.target.value as CatalogView,
                q: search.trim(),
                page: 1,
              })
            }
            value={filters.view}
          >
            <option value="repositories">Repositórios</option>
            <option value="approved">Documentos aprovados</option>
            <option value="quarantine">Quarentena</option>
          </select>
        </div>
        <button className="btn" type="submit">
          Buscar
        </button>
      </form>

      <section
        aria-labelledby="repository-panel-title"
        className="repository-panel rounded-box border border-base-300 bg-base-200 p-4 sm:p-6"
      >
        <div className="repository-panel__heading mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-lg font-semibold" id="repository-panel-title">
            {filters.view === 'repositories' ? 'Repositórios' : 'Documentos'}
          </h3>
          <button
            className="btn"
            aria-expanded={creating}
            aria-controls="repository-create-panel"
            onClick={() => {
              setNotice('');
              setCreating((value) => !value);
            }}
            type="button"
          >
            + Criar repositório
          </button>
        </div>

        <div id="repository-create-panel">
          {creating && (
            <CreateRepositoryForm
              onCancel={() => setCreating(false)}
              onCreated={(repository) => {
                setCreating(false);
                setNotice('Repositório "' + repository.title + '" criado.');
                setSearch('');
                onChange({ view: 'repositories', q: '', page: 1 });
                setRefreshKey((key) => key + 1);
              }}
            />
          )}
        </div>

        {notice && (
          <p
            className="feedback feedback--success alert alert-success alert-soft text-base-content mb-5 block space-y-3"
            role="status"
          >
            {notice}
          </p>
        )}

        <CatalogResults
          filters={filters}
          key={JSON.stringify([filters, refreshKey])}
          onPageChange={(page) => onChange({ ...filters, page })}
        />
      </section>
    </section>
  );
}

type CatalogData =
  | { kind: 'repositories'; page: RepositoryPage }
  | { kind: 'documents'; page: DocumentPage };

type RequestState =
  | { status: 'loading' }
  | { status: 'success'; data: CatalogData }
  | { status: 'error'; message: string };

function CatalogResults({
  filters,
  onPageChange,
}: {
  filters: CatalogFilters;
  onPageChange: (page: number) => void;
}) {
  const [state, setState] = useState<RequestState>({ status: 'loading' });
  const [requestKey, setRequestKey] = useState(0);
  const { view, q, page } = filters;

  useEffect(() => {
    const controller = new AbortController();
    loadResults(view, { q, page }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'success', data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Falha ao carregar o catálogo.',
          });
        }
      });
    return () => controller.abort();
  }, [view, q, page, requestKey]);

  if (state.status === 'loading')
    return (
      <p
        className="flex items-center gap-3 py-8 text-sm text-base-content/70"
        role="status"
      >
        <span
          aria-hidden="true"
          className="loading loading-spinner loading-sm"
        />
        Carregando…
      </p>
    );
  if (state.status === 'error') {
    return (
      <div
        className="feedback feedback--error alert alert-error alert-soft text-base-content block space-y-3"
        role="alert"
      >
        <p>{state.message}</p>
        <button
          className="btn"
          onClick={() => {
            setState({ status: 'loading' });
            setRequestKey((key) => key + 1);
          }}
          type="button"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const result = state.data;
  const totalPages = Math.max(
    1,
    Math.ceil(result.page.total / result.page.limit),
  );
  return (
    <div aria-live="polite">
      <p className="result-count mb-4 text-sm font-medium text-base-content/70">
        {result.page.total}{' '}
        {result.kind === 'repositories'
          ? result.page.total === 1
            ? 'repositório'
            : 'repositórios'
          : result.page.total === 1
            ? 'documento'
            : 'documentos'}
        {q ? (result.page.total === 1 ? ' encontrado' : ' encontrados') : ''}
      </p>
      {result.page.items.length === 0 && (
        <div className="empty-state rounded-box border border-dashed border-base-300 bg-base-100 px-5 py-12 text-center">
          <h4 className="text-base font-semibold">
            {result.kind === 'repositories'
              ? 'Nenhum repositório encontrado'
              : 'Nenhum documento encontrado'}
          </h4>
          <p className="mx-auto mt-2 max-w-lg text-sm text-base-content/70">
            {result.kind === 'repositories' && !q
              ? 'Crie um repositório para começar a organizar seu acervo.'
              : 'Não há resultados para os filtros selecionados.'}
          </p>
        </div>
      )}
      {result.kind === 'repositories' ? (
        <div className="repository-grid grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {result.page.items.map((repository) => (
            <RepositoryCard key={repository.id} repository={repository} />
          ))}
        </div>
      ) : (
        <div className="document-list grid gap-4">
          {result.page.items.map((document) => (
            <DocumentCard document={document} key={document.id} />
          ))}
        </div>
      )}
      {totalPages > 1 && (
        <nav
          aria-label="Paginação dos resultados"
          className="pagination mt-6 flex flex-wrap items-center justify-center gap-3"
        >
          <span className="text-sm">
            Página {page} de {totalPages}
          </span>
          <div className="join">
            <button
              className="btn join-item"
              disabled={page === 1}
              onClick={() => onPageChange(page - 1)}
              type="button"
            >
              Anterior
            </button>
            <button
              className="btn join-item"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              type="button"
            >
              Próxima
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}

async function loadResults(
  view: CatalogView,
  options: { q: string; page: number },
  signal: AbortSignal,
): Promise<CatalogData> {
  if (view === 'repositories') {
    return {
      kind: 'repositories',
      page: await listRepositories(options, signal),
    };
  }
  const result =
    view === 'quarantine'
      ? await listQuarantine(options, signal)
      : await listCatalog(options, signal);
  return { kind: 'documents', page: result };
}
