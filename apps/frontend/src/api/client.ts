const configuredApiBaseUrl: unknown = import.meta.env.VITE_API_BASE_URL;

export const apiBaseUrl =
  typeof configuredApiBaseUrl === 'string'
    ? configuredApiBaseUrl.replace(/\/$/, '')
    : 'http://localhost:3000/api/v1';

interface ErrorResponse {
  message?: string | string[];
  error?: string;
}

export class ApiError extends Error {
  readonly status: number | null;
  readonly details: string[];

  constructor(message: string, status: number | null, details: string[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export async function requestJson<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(typeof options.body === 'string'
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...options.headers,
      },
    });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError(
      'Não foi possível conectar à API. Verifique se o backend está em execução.',
      null,
    );
  }

  const body = await readJson(response);

  if (!response.ok) {
    const errorBody = isErrorResponse(body) ? body : {};
    const details = Array.isArray(errorBody.message)
      ? errorBody.message
      : errorBody.message
        ? [errorBody.message]
        : [];
    throw new ApiError(
      details[0] ??
        errorBody.error ??
        'A API não conseguiu concluir a operação.',
      response.status,
      details,
    );
  }

  return body as T;
}

async function readJson(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type');
  if (!contentType?.includes('application/json')) return null;
  return (await response.json()) as unknown;
}

function isErrorResponse(value: unknown): value is ErrorResponse {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    (candidate.message === undefined ||
      typeof candidate.message === 'string' ||
      (Array.isArray(candidate.message) &&
        candidate.message.every((item) => typeof item === 'string'))) &&
    (candidate.error === undefined || typeof candidate.error === 'string')
  );
}
