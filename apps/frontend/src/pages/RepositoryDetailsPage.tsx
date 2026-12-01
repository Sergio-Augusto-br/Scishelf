import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { fieldText } from '../form';
import { documentTypeLabels } from '../api/documents';
import {
  getRepository,
  listFolderDocuments,
  setFolderDocument,
  type FolderContents,
  type Repository,
} from '../api/folders';
import { DocumentCard } from '../components/DocumentCard';
import { DocumentPicker } from '../components/DocumentPicker';
import { RepositoryPdfUpload } from '../components/RepositoryPdfUpload';
import { DeleteRepositoryButton } from '../components/DeleteRepositoryButton';

type FolderFilters = {
  page: number;
  documentType?: string;
  fromYear?: string;
  toYear?: string;
};

export function RepositoryDetailsPage({ id }: { id: string }) {
  const [folder, setFolder] = useState<Repository>();
  const [filters, setFilters] = useState<FolderFilters>({ page: 1 });
  const [contents, setContents] = useState<FolderContents>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(true);
  const [selection, setSelection] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [addMode, setAddMode] = useState('upload');
  const addModeId = useId();
  const refreshContents = useCallback(() => setRefresh((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    getRepository(id, controller.signal)
      .then(setFolder)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : 'Repositório indisponível.',
          );
      });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    listFolderDocuments(id, filters, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setContents(result);
          setPending(false);
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            reason instanceof Error ? reason.message : 'Conteúdo indisponível.',
          );
          setPending(false);
        }
      });
    return () => controller.abort();
  }, [id, filters, refresh]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    setFilters({
      page: 1,
      documentType: fieldText(data, 'documentType'),
      fromYear: fieldText(data, 'fromYear'),
      toYear: fieldText(data, 'toYear'),
    });
  }

  async function link(documentId: string, linked: boolean) {
    setBusy(true);
    setError('');
    try {
      await setFolderDocument(id, documentId, linked);
      setSelection('');
      setPending(true);
      setRefresh((key) => key + 1);
    } catch (reason: unknown) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Falha ao alterar associação.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card card-border gap-5 bg-base-100 p-5 sm:p-8">
      <a className="link justify-self-start" href="#catalog">
        ← Catálogo
      </a>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold">{folder?.title ?? 'Repositório'}</h2>
        {folder && (
          <DeleteRepositoryButton repository={folder} disabled={busy} />
        )}
      </div>
      {folder?.description && <p>{folder.description}</p>}
      {folder && (
        <>
          <fieldset
            className="fieldset gap-2 rounded-box border border-base-300 p-4 text-base"
            disabled={busy}
          >
            <legend className="fieldset-legend">Adicionar documento</legend>
            <div
              className="tabs tabs-border mb-3"
              role="tablist"
              aria-label="Como adicionar documento"
            >
              <input
                type="radio"
                className="tab"
                name={addModeId}
                role="tab"
                id={`${addModeId}-upload`}
                aria-label="Enviar PDF"
                aria-controls={`${addModeId}-upload-panel`}
                aria-selected={addMode === 'upload'}
                checked={addMode === 'upload'}
                onChange={() => setAddMode('upload')}
              />
              <input
                type="radio"
                className="tab"
                name={addModeId}
                role="tab"
                id={`${addModeId}-search`}
                aria-label="Buscar documento existente"
                aria-controls={`${addModeId}-search-panel`}
                aria-selected={addMode === 'search'}
                checked={addMode === 'search'}
                onChange={() => setAddMode('search')}
              />
            </div>
            <div
              role="tabpanel"
              id={`${addModeId}-upload-panel`}
              aria-labelledby={`${addModeId}-upload`}
              hidden={addMode !== 'upload'}
            >
              <RepositoryPdfUpload folderId={id} onAdded={refreshContents} />
            </div>
            <div
              className="grid gap-2"
              role="tabpanel"
              id={`${addModeId}-search-panel`}
              aria-labelledby={`${addModeId}-search`}
              hidden={addMode !== 'search'}
            >
              <DocumentPicker selected={selection} onSelect={setSelection} />
              <button
                type="button"
                className="btn justify-self-start"
                disabled={!selection}
                onClick={() => void link(selection, true)}
              >
                Adicionar ao repositório
              </button>
            </div>
          </fieldset>
          <form
            className="grid gap-3 sm:grid-cols-4 sm:items-end"
            onSubmit={filter}
          >
            <label className="grid gap-1 text-sm">
              Tipo
              <select className="select w-full" name="documentType">
                <option value="">Todos</option>
                {Object.entries(documentTypeLabels).map(([key, value]) => (
                  <option key={key} value={key}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Ano inicial
              <input
                className="input w-full"
                type="number"
                min={1000}
                max={9999}
                name="fromYear"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Ano final
              <input
                className="input w-full"
                type="number"
                min={1000}
                max={9999}
                name="toYear"
              />
            </label>
            <button className="btn" type="submit">
              Filtrar conteúdo
            </button>
          </form>
        </>
      )}
      {error && (
        <p className="alert alert-error alert-soft" role="alert">
          {error}
        </p>
      )}
      {pending && <p role="status">Carregando conteúdo…</p>}
      {!pending && contents && (
        <>
          <p>
            {contents.total
              ? `${contents.total} documento(s)`
              : 'Nenhum documento neste resultado.'}
          </p>
          <ul className="grid gap-4">
            {contents.items.map(({ id: linkId, document, addedAt }) => (
              <li key={linkId} className="grid gap-2">
                <DocumentCard document={document} />
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span>
                    {document.storageStatus === 'ready'
                      ? 'PDF disponível'
                      : 'PDF indisponível'}
                  </span>
                  <span>
                    Adicionado em{' '}
                    {new Date(addedAt).toLocaleDateString('pt-BR')}
                  </span>
                  <button
                    className="btn btn-sm"
                    type="button"
                    disabled={busy}
                    onClick={() => void link(document.id, false)}
                  >
                    Retirar do repositório
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {(filters.page > 1 ||
            filters.page * contents.limit < contents.total) && (
            <nav
              aria-label="Paginação do repositório"
              className="flex flex-wrap gap-2"
            >
              <button
                className="btn"
                disabled={filters.page === 1}
                onClick={() => {
                  setPending(true);
                  setFilters({ ...filters, page: filters.page - 1 });
                }}
              >
                Anterior
              </button>
              <button
                className="btn"
                disabled={filters.page * contents.limit >= contents.total}
                onClick={() => {
                  setPending(true);
                  setFilters({ ...filters, page: filters.page + 1 });
                }}
              >
                Próxima
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
