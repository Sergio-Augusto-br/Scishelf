import { useState, type FormEvent } from 'react';
import {
  createDocument,
  documentTypeLabels,
  getAuthor,
  updateDocument,
  uploadPdf,
  type AuthorIdentity,
  type AuthorInput,
  type DocumentType,
  type ScientificDocument,
} from '../api/documents';
import { ApiError } from '../api/client';
import { AuthorLookup } from './AuthorLookup';

import { metadataLabels, typeMetadata, type MetadataKey } from '../metadata';
import { fieldText } from '../form';

interface AuthorRow {
  key: string;
  authorId?: string;
  name: string;
  entityType?: AuthorInput['entityType'];
  selected?: AuthorIdentity;
}

export function DocumentForm({
  original,
  applySuggestions = false,
  onSaved,
  onCancel,
}: {
  original?: ScientificDocument;
  applySuggestions?: boolean;
  onSaved: (id: string) => void;
  onCancel?: () => void;
}) {
  const suggestions = applySuggestions
    ? original?.extraction.suggestions
    : undefined;
  const suggestedMetadata = { ...suggestions?.metadata, ...original?.metadata };
  const [type, setType] = useState<DocumentType>(
    original?.documentType ?? 'journal_article',
  );
  const [authors, setAuthors] = useState<AuthorRow[]>(() => {
    if (original?.authors.length) {
      return original.authors.map(({ authorId, nameSnapshot, entityType }) => ({
        key: crypto.randomUUID(),
        name: nameSnapshot,
        authorId: authorId ?? undefined,
        entityType,
        ...(authorId && entityType
          ? {
              selected: {
                id: authorId,
                canonicalName: nameSnapshot,
                entityType,
              },
            }
          : {}),
      }));
    }
    return (
      suggestions?.authorNames?.length ? suggestions.authorNames : ['']
    ).map((name) => ({
      key: crypto.randomUUID(),
      name,
      entityType: 'person',
    }));
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [createdId, setCreatedId] = useState<string>();
  const fields: MetadataKey[] = ['doi', 'keywords', ...typeMetadata[type]];

  function changeAuthor(key: string, changes: Partial<AuthorRow>) {
    setAuthors((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...changes } : row)),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = fieldText(data, 'title');
    const year = fieldText(data, 'year');
    const metadata: Record<string, unknown> = {};
    const clearMetadata: MetadataKey[] = [];
    for (const key of fields) {
      const value = fieldText(data, key);
      if (value) metadata[key] = parseMetadata(key, value);
      else if (original?.metadata[key] !== undefined) clearMetadata.push(key);
    }
    setBusy(true);
    setErrors([]);
    try {
      const inputs = await Promise.all(
        authors
          .filter(({ name }) => name.trim())
          .map(async (author) => ({
            authorId: author.authorId,
            name: author.name.trim(),
            entityType:
              author.entityType ??
              (author.authorId
                ? (await getAuthor(author.authorId)).entityType
                : 'person'),
          })),
      );
      if (original) {
        await updateDocument(original.id, {
          revision: original.revision,
          title: title || null,
          year: year ? Number(year) : null,
          authors: inputs,
          metadata,
          clearMetadata,
        });
        onSaved(original.id);
        return;
      }
      const created = await createDocument({
        documentType: type,
        title: title || undefined,
        year: year ? Number(year) : undefined,
        authors: inputs,
        metadata,
      });
      setCreatedId(created.id);
      const file = data.get('file');
      if (file instanceof File && file.size) await uploadPdf(created.id, file);
      onSaved(created.id);
    } catch (error: unknown) {
      setErrors(
        error instanceof ApiError && error.details.length
          ? error.details
          : [
              error instanceof Error
                ? error.message
                : 'Falha ao salvar o documento.',
            ],
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="grid gap-5"
      aria-busy={busy}
      onSubmit={(event) => void submit(event)}
    >
      <fieldset
        className="fieldset gap-4 rounded-box border border-base-300 p-4 text-base"
        disabled={busy || !!createdId}
      >
        <legend className="fieldset-legend">Dados comuns</legend>
        {!original && (
          <label className="grid gap-1 text-sm">
            Tipo documental
            <select
              className="select w-full"
              value={type}
              onChange={(event) => setType(event.target.value as DocumentType)}
            >
              {Object.entries(documentTypeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm">
          Título
          <input
            className="input w-full"
            name="title"
            maxLength={1000}
            defaultValue={original?.title ?? suggestions?.title}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Ano
          <input
            className="input w-full"
            type="number"
            name="year"
            min={1000}
            max={9999}
            defaultValue={
              original?.yearSource === 'protocol_date' ||
              (original?.yearSource === undefined &&
                String(original?.year) ===
                  String(original?.metadata.protocolDate).slice(0, 4))
                ? undefined
                : (original?.year ?? suggestions?.year)
            }
          />
        </label>
        <fieldset className="fieldset gap-3">
          <legend className="fieldset-legend">Autores ou responsáveis</legend>
          {authors.map((author, index) => (
            <div
              key={author.key}
              className="grid gap-3 rounded-box border border-base-300 p-3 sm:grid-cols-2"
            >
              <label className="grid gap-1 text-sm">
                Nome na obra
                <input
                  className="input w-full"
                  value={author.name}
                  maxLength={500}
                  onChange={(event) =>
                    changeAuthor(author.key, { name: event.target.value })
                  }
                />
              </label>
              <label className="grid gap-1 text-sm">
                Natureza da autoria
                <select
                  className="select w-full"
                  value={author.entityType ?? ''}
                  disabled={!!author.authorId}
                  onChange={(event) =>
                    changeAuthor(author.key, {
                      entityType: event.target
                        .value as AuthorInput['entityType'],
                    })
                  }
                >
                  {!author.entityType && (
                    <option value="">Identidade cadastrada</option>
                  )}
                  <option value="person">Pessoa</option>
                  <option value="organization">Organização</option>
                </select>
              </label>
              <div className="sm:col-span-2">
                {author.authorId && !author.selected ? (
                  <p className="text-sm">
                    Identidade cadastrada · {author.authorId}
                  </p>
                ) : (
                  <AuthorLookup
                    selected={author.selected}
                    onSelect={(identity) =>
                      changeAuthor(
                        author.key,
                        identity
                          ? {
                              selected: identity,
                              authorId: identity.id,
                              name: identity.canonicalName,
                              entityType: identity.entityType,
                            }
                          : {
                              selected: undefined,
                              authorId: undefined,
                              entityType: 'person',
                            },
                      )
                    }
                  />
                )}
              </div>
              <button
                className="btn btn-sm justify-self-start"
                type="button"
                onClick={() =>
                  setAuthors((rows) =>
                    rows.filter(({ key }) => key !== author.key),
                  )
                }
              >
                Remover autoria {index + 1}
              </button>
            </div>
          ))}
          <button
            className="btn justify-self-start"
            type="button"
            disabled={authors.length >= 100}
            onClick={() =>
              setAuthors((rows) => [
                ...rows,
                { key: crypto.randomUUID(), name: '', entityType: 'person' },
              ])
            }
          >
            Adicionar autoria
          </button>
        </fieldset>
        {!original && (
          <label className="grid gap-1 text-sm">
            PDF opcional · até 25 MiB
            <input
              name="file"
              type="file"
              accept="application/pdf,.pdf"
              className="file-input w-full"
            />
          </label>
        )}
      </fieldset>

      <fieldset
        className="fieldset gap-4 rounded-box border border-base-300 p-4 text-base sm:grid-cols-2"
        disabled={busy || !!createdId}
      >
        <legend className="fieldset-legend">Metadados</legend>
        {fields.map((key) => (
          <label className="grid gap-1 text-sm" key={key}>
            {metadataLabels[key]}
            {isList(key) ? ' (separe com vírgulas)' : ''}
            {key === 'degree' ? (
              <select
                className="select w-full"
                name={key}
                defaultValue={
                  formatMetadata(key, suggestedMetadata[key]) ||
                  (original ? '' : type === 'thesis' ? 'doctorate' : 'masters')
                }
              >
                <option value="">Selecione</option>
                <option value="doctorate">Doutorado</option>
                <option value="masters">Mestrado</option>
              </select>
            ) : (
              <input
                className="input w-full"
                name={key}
                type={key === 'protocolDate' ? 'date' : 'text'}
                maxLength={key === 'advisor' ? 500 : 2000}
                defaultValue={formatMetadata(key, suggestedMetadata[key])}
              />
            )}
          </label>
        ))}
      </fieldset>
      {!!errors.length && (
        <ul className="alert alert-error alert-soft block" role="alert">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      {createdId && errors.length > 0 && (
        <a className="link" href={`#documents/${createdId}`}>
          Abrir o registro salvo e tentar o envio novamente
        </a>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn" type="submit" disabled={busy || !!createdId}>
          {busy ? 'Salvando…' : 'Salvar documento'}
        </button>
        {onCancel && (
          <button className="btn btn-ghost" type="button" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

function isList(key: MetadataKey): boolean {
  return key === 'keywords' || key === 'equipment' || key === 'variables';
}

function parseMetadata(key: MetadataKey, value: string): unknown {
  if (isList(key))
    return [
      ...new Set(
        value
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean),
      ),
    ];
  if (key === 'advisor') return { name: value };
  return value;
}

function formatMetadata(key: MetadataKey, value: unknown): string {
  if (typeof value === 'string')
    return key === 'protocolDate' ? value.slice(0, 10) : value;
  if (Array.isArray(value)) return value.join(', ');
  if (
    key === 'advisor' &&
    typeof value === 'object' &&
    value &&
    'name' in value &&
    typeof value.name === 'string'
  )
    return value.name;
  return '';
}
