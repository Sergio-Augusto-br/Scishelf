import { documentTypeLabels, type ScientificDocument } from '../api/documents';

interface DocumentCardProps {
  document: ScientificDocument;
}

export function DocumentCard({ document }: DocumentCardProps) {
  return (
    <article className="document-card card card-border gap-4 bg-base-100 p-5">
      <div className="document-card__heading flex flex-col items-start gap-3 sm:flex-row sm:justify-between">
        <div>
          <p className="document-type mb-2 text-xs font-semibold tracking-wide text-base-content/70 uppercase">
            {documentTypeLabels[document.documentType]}
          </p>
          <h3 className="card-title text-base">
            {document.title ?? 'Documento sem título'}
          </h3>
        </div>
        <span
          className={`badge badge-soft text-base-content ${document.validationStatus === 'quarantine' ? 'badge-warning' : 'badge-success'}`}
        >
          {document.validationStatus === 'quarantine'
            ? 'Em quarentena'
            : 'Aprovado'}
        </span>
      </div>
      <p className="text-sm text-base-content/70">
        {document.authors.length > 0
          ? document.authors.map((author) => author.nameSnapshot).join(', ')
          : 'Autoria pendente'}
        {document.year ? ` · ${document.year}` : ''}
      </p>
      <a
        className="text-link link font-semibold"
        href={`#documents/${document.id}`}
      >
        Ver detalhes
      </a>
    </article>
  );
}
