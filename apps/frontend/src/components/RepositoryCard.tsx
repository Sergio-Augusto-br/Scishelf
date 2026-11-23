import type { Repository } from '../api/folders';

export function RepositoryCard({ repository }: { repository: Repository }) {
  return (
    <article className="repository-card card card-border min-w-0 bg-base-100">
      <div className="card-body gap-3">
        <svg
          aria-hidden="true"
          className="folder-icon mb-2 h-10 w-12 text-base-content/70"
          fill="none"
          viewBox="0 0 48 40"
        >
          <path
            d="M3 10a5 5 0 0 1 5-5h10l5 5h17a5 5 0 0 1 5 5v18a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"
            fill="currentColor"
            opacity=".18"
          />
          <path
            d="M3 15h42v18a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M3 15v-5a5 5 0 0 1 5-5h10l5 5h17a5 5 0 0 1 5 5"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
        <h4 className="card-title text-base">
          <a className="link link-hover" href={`#folders/${repository.id}`}>
            {repository.title}
          </a>
        </h4>
        <p className="text-sm text-base-content/70">
          {repository.description ?? 'Sem descrição.'}
        </p>
        <small className="mt-3 text-xs text-base-content/70">
          Criado em{' '}
          <time dateTime={repository.createdAt}>
            {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(
              new Date(repository.createdAt),
            )}
          </time>
        </small>
      </div>
    </article>
  );
}
