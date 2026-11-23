import { DocumentForm } from '../components/DocumentForm';

export function NewDocumentPage() {
  return (
    <section className="card card-border gap-5 bg-base-100 p-5 sm:p-8">
      <div>
        <h2 className="text-2xl font-bold">Novo documento</h2>
        <p className="mt-2 text-base-content/70">
          O registro permanece em quarentena até a revisão.
        </p>
      </div>
      <DocumentForm
        onSaved={(id) => {
          window.location.hash = `documents/${id}`;
        }}
      />
    </section>
  );
}
