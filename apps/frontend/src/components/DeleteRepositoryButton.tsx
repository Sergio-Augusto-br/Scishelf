import { useId, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { deleteRepository, type Repository } from '../api/folders';

export function DeleteRepositoryButton({
  repository,
  disabled,
}: {
  repository: Repository;
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteRepository(repository.id);
    } catch (reason: unknown) {
      // A retry can find the folder already deleted after a lost response.
      if (!(reason instanceof ApiError && reason.status === 404)) {
        setError(
          reason instanceof Error
            ? reason.message
            : 'Não foi possível excluir o repositório.',
        );
        setBusy(false);
        return;
      }
    }
    try {
      sessionStorage.removeItem(`scishelf:pending-pdf:${repository.id}`);
    } catch {
      // Optional browser storage must not prevent navigation after deletion.
    }
    dialog.current?.close();
    window.location.hash = 'catalog';
  }

  return (
    <>
      <button
        className="btn"
        type="button"
        disabled={disabled}
        onClick={() => {
          setError('');
          dialog.current?.showModal();
        }}
      >
        Excluir repositório
      </button>
      <dialog
        className="modal"
        ref={dialog}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <div className="modal-box space-y-4">
          <h3 className="text-lg font-bold" id={titleId}>
            Excluir repositório?
          </h3>
          <p id={descriptionId}>
            A pasta “{repository.title}” será excluída permanentemente. Seus
            documentos, PDFs, citações e vínculos com outros repositórios serão
            preservados. Você poderá encontrar os documentos nos filtros
            Documentos aprovados e Quarentena do catálogo.
          </p>
          {error && (
            <p
              role="alert"
              className="alert alert-error alert-soft text-base-content"
            >
              {error}
            </p>
          )}
          <div className="modal-action flex-wrap">
            <form method="dialog">
              <button className="btn" disabled={busy} autoFocus>
                Cancelar
              </button>
            </form>
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => void remove()}
            >
              {busy ? 'Excluindo…' : 'Confirmar exclusão do repositório'}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
