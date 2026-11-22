import { useEffect, useState } from 'react';
import { getHealth } from '../api/health';
import type { HealthResponse } from '../api/health';

type RequestState =
  | { status: 'loading' }
  | { status: 'success'; health: HealthResponse }
  | { status: 'error'; message: string };

export function ServiceStatus() {
  const [requestKey, setRequestKey] = useState(0);
  const [requestState, setRequestState] = useState<RequestState>({
    status: 'loading',
  });

  useEffect(() => {
    const controller = new AbortController();

    getHealth(controller.signal)
      .then((health) => setRequestState({ status: 'success', health }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setRequestState({
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Não foi possível consultar a API.',
          });
        }
      });

    return () => controller.abort();
  }, [requestKey]);

  function retry(): void {
    setRequestState({ status: 'loading' });
    setRequestKey((key) => key + 1);
  }

  return (
    <div
      aria-live="polite"
      className="service-status mx-auto max-w-6xl px-5 pb-4 text-xs text-base-content/70 sm:px-8"
    >
      {requestState.status === 'loading' && (
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="loading loading-spinner loading-xs"
          />
          Verificando serviços…
        </span>
      )}
      {requestState.status === 'success' && (
        <span className="service-status--success inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="status status-success status-sm"
          />
          Serviços disponíveis
        </span>
      )}
      {requestState.status === 'error' && (
        <div className="alert alert-error alert-soft text-base-content block">
          <span className="service-status--error font-semibold">
            Serviço indisponível.
          </span>{' '}
          <span>{requestState.message}</span>{' '}
          <button className="btn btn-sm" type="button" onClick={retry}>
            Tentar novamente
          </button>
        </div>
      )}
    </div>
  );
}
