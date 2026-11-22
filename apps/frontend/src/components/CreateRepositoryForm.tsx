import { useState, type FormEvent } from 'react';
import { createRepository, type Repository } from '../api/folders';

interface CreateRepositoryFormProps {
  onCreated: (repository: Repository) => void;
  onCancel: () => void;
}

export function CreateRepositoryForm({
  onCreated,
  onCancel,
}: CreateRepositoryFormProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const titleEntry = data.get('repositoryTitle');
    const descriptionEntry = data.get('repositoryDescription');
    const title = typeof titleEntry === 'string' ? titleEntry.trim() : '';
    const description =
      typeof descriptionEntry === 'string' ? descriptionEntry.trim() : '';
    if (!title) {
      setError('Informe o nome do repositório.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const repository = await createRepository({
        title,
        ...(description ? { description } : {}),
      });
      onCreated(repository);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Não foi possível criar o repositório.',
      );
      setPending(false);
    }
  }

  return (
    <form
      aria-labelledby="create-repository-title"
      className="repository-form card card-border mb-6 max-w-2xl gap-4 bg-base-100 p-5 sm:p-6"
      onSubmit={(event) => void submit(event)}
      aria-busy={pending}
    >
      <h4 className="text-base font-semibold" id="create-repository-title">
        Novo repositório
      </h4>
      <fieldset className="fieldset gap-4 p-0 text-base" disabled={pending}>
        <legend className="sr-only">Dados do repositório</legend>
        <div className="field grid min-w-0 content-start gap-2">
          <label className="text-sm font-semibold" htmlFor="repositoryTitle">
            Nome do repositório
          </label>
          <input
            className="input w-full"
            autoFocus
            id="repositoryTitle"
            maxLength={200}
            name="repositoryTitle"
            required
            type="text"
          />
        </div>
        <div className="field grid min-w-0 content-start gap-2">
          <label
            className="text-sm font-semibold"
            htmlFor="repositoryDescription"
          >
            Descrição (opcional)
          </label>
          <textarea
            className="textarea w-full"
            id="repositoryDescription"
            maxLength={2000}
            name="repositoryDescription"
            rows={3}
          />
        </div>
      </fieldset>
      {error && (
        <p
          className="feedback feedback--error alert alert-error alert-soft text-base-content block space-y-3"
          role="alert"
        >
          {error}
        </p>
      )}
      <div className="action-row mt-4 flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pending} type="submit">
          {pending && (
            <span
              aria-hidden="true"
              className="loading loading-spinner loading-sm"
            />
          )}
          {pending ? 'Salvando…' : 'Salvar repositório'}
        </button>
        <button
          className="btn"
          disabled={pending}
          onClick={onCancel}
          type="button"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
