import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import {
  createDocument,
  documentTypeLabels,
  getDocument,
  uploadPdf,
  type DocumentType,
  type ScientificDocument,
} from '../api/documents';
import { setFolderDocument } from '../api/folders';
import { DocumentForm } from './DocumentForm';

const PDF_LIMIT = 25 * 1024 * 1024;
const pendingKey = (folderId: string) => `scishelf:pending-pdf:${folderId}`;

function pendingDocument(folderId: string): string | undefined {
  try {
    const id = sessionStorage.getItem(pendingKey(folderId));
    return id && /^[a-f\d]{24}$/i.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

function rememberDocument(folderId: string, id?: string) {
  try {
    if (id) sessionStorage.setItem(pendingKey(folderId), id);
    else sessionStorage.removeItem(pendingKey(folderId));
  } catch {
    // The current component still retains the ID when browser storage is disabled.
  }
}

function isProcessing(record: ScientificDocument) {
  return (
    !record.fileOperation?.manualReviewAt &&
    ((record.storageStatus === 'pending' && !!record.fileId) ||
      (record.storageStatus === 'ready' &&
        (record.extraction.metadataStatus === 'pending' ||
          record.extraction.referencesStatus === 'pending')))
  );
}

export function RepositoryPdfUpload({
  folderId,
  onAdded,
}: {
  folderId: string;
  onAdded: () => void;
}) {
  const [documentId, setDocumentId] = useState(() => pendingDocument(folderId));
  const [record, setRecord] = useState<ScientificDocument>();
  const [file, setFile] = useState<File>();
  const [type, setType] = useState<DocumentType>('journal_article');
  const [phase, setPhase] = useState('');
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [linked, setLinked] = useState(false);
  const [review, setReview] = useState<ScientificDocument>();
  const [saved, setSaved] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const descriptionId = useId();
  const busy = !!phase;
  const canSelect =
    !busy &&
    !linked &&
    (!record ||
      record.storageStatus === 'unavailable' ||
      (record.storageStatus === 'pending' && !record.fileId));

  useEffect(() => {
    if (!documentId || phase) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const value = await getDocument(documentId!, controller.signal);
        if (controller.signal.aborted) return;
        setRecord(value);
        if (isProcessing(value))
          timer = window.setTimeout(() => void load(), 4000);
        else onAdded();
      } catch (reason: unknown) {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error
            ? reason.message
            : 'Falha ao consultar o processamento.',
        );
      }
    }
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [documentId, phase, refresh, onAdded]);

  function selectFiles(files: File[]) {
    if (!canSelect) return;
    if (!files.length) return;
    const selected = files[0];
    const message =
      files.length !== 1
        ? 'Envie um PDF por vez.'
        : !selected.name.toLowerCase().endsWith('.pdf') &&
            selected.type !== 'application/pdf'
          ? 'Selecione um arquivo PDF.'
          : !selected.size
            ? 'O PDF está vazio. Selecione outro arquivo.'
            : selected.size > PDF_LIMIT
              ? 'O PDF deve ter no máximo 25 MiB.'
              : '';
    setFileError(message);
    // An invalid replacement must not leave a previous file ready to send.
    setFile(message ? undefined : selected);
    setError('');
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || linked) return;
    sending.current = true;
    setError('');
    try {
      let id = documentId;
      let current: ScientificDocument | undefined;
      if (id) {
        setPhase('Consultando o cadastro salvo…');
        current = await getDocument(id);
        setRecord(current);
      }
      if (
        !current ||
        current.storageStatus === 'unavailable' ||
        (current.storageStatus === 'pending' && !current.fileId)
      ) {
        if (!file || fileError) {
          setFileError('Selecione um PDF válido para continuar.');
          return;
        }
        if (!id) {
          setPhase('Criando cadastro em quarentena…');
          const created = await createDocument({
            documentType: type,
            authors: [],
            metadata: {},
          });
          id = created.id;
          rememberDocument(folderId, id);
          setDocumentId(id);
        }
        setPhase('Enviando PDF…');
        current = await uploadPdf(id, file);
        setRecord(current);
      }
      if (!id || current?.storageStatus !== 'ready') {
        setError(
          'O envio anterior ainda está em recuperação. Aguarde ou abra o documento para acompanhar.',
        );
        return;
      }
      setPhase('Adicionando ao repositório…');
      await setFolderDocument(folderId, id, true);
      setLinked(true);
      rememberDocument(folderId);
      onAdded();
    } catch (reason: unknown) {
      setError(
        reason instanceof ApiError && reason.details.length
          ? reason.details.join(' ')
          : reason instanceof Error
            ? reason.message
            : 'Não foi possível concluir o envio.',
      );
    } finally {
      sending.current = false;
      setPhase('');
    }
  }

  function reset() {
    rememberDocument(folderId);
    setDocumentId(undefined);
    setRecord(undefined);
    setFile(undefined);
    setLinked(false);
    setReview(undefined);
    setSaved(false);
    setError('');
    setFileError('');
    if (input.current) input.current.value = '';
  }

  return (
    <div className="grid gap-4">
      {!linked && (
        <form
          className="grid gap-4"
          onSubmit={(event) => void send(event)}
          aria-busy={busy}
        >
          <label className="grid gap-1 text-sm sm:max-w-sm">
            Tipo documental do PDF
            <select
              className="select w-full"
              value={record?.documentType ?? type}
              disabled={busy || !!documentId}
              onChange={(event) => setType(event.target.value as DocumentType)}
            >
              {Object.entries(documentTypeLabels).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div
            className={`flex min-h-56 flex-col items-center justify-center gap-4 rounded-box border-2 border-dashed p-6 text-center transition-colors sm:p-10 ${dragging ? 'border-neutral bg-base-300' : 'border-base-300 bg-base-200/50'}`}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = canSelect ? 'copy' : 'none';
            }}
            onDragEnter={(event) => {
              event.preventDefault();
              if (canSelect) setDragging(true);
            }}
            onDragLeave={(event) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget as Node | null,
                )
              )
                setDragging(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              selectFiles(Array.from(event.dataTransfer.files));
            }}
          >
            <svg
              aria-hidden="true"
              className="h-12 w-12 text-base-content/60"
              viewBox="0 0 48 48"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 33H11a8 8 0 0 1-1-16 14 14 0 0 1 27-3 10 10 0 0 1 0 20h-3M24 39V19m-7 7 7-7 7 7" />
            </svg>
            <div>
              <p className="font-semibold">Arraste um PDF para cá</p>
              <p
                className="mt-1 text-sm text-base-content/70"
                id={descriptionId}
              >
                Um arquivo por envio · até 25 MiB
              </p>
            </div>
            <input
              ref={input}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              tabIndex={-1}
              aria-label="Selecionar PDF para o repositório"
              aria-describedby={descriptionId}
              disabled={!canSelect}
              onChange={(event) => {
                selectFiles(Array.from(event.currentTarget.files ?? []));
                event.currentTarget.value = '';
              }}
            />
            <button
              className="btn"
              type="button"
              disabled={!canSelect}
              onClick={() => input.current?.click()}
            >
              Procurar PDF
            </button>
            {file && (
              <p className="max-w-full break-all text-sm" role="status">
                {file.name} ·{' '}
                {(file.size / 1024 / 1024).toLocaleString('pt-BR', {
                  maximumFractionDigits: 2,
                })}{' '}
                MiB
              </p>
            )}
          </div>
          {fileError && (
            <p
              className="alert alert-error alert-soft text-base-content"
              role="alert"
            >
              {fileError}
            </p>
          )}
          <p className="text-sm text-base-content/70">
            O PDF será adicionado a este repositório em quarentena. Depois da
            extração, revise os dados antes de aprovar o documento.
          </p>
          <button
            className="btn justify-self-start"
            type="submit"
            disabled={busy || (!documentId && !file)}
          >
            {busy
              ? phase
              : documentId
                ? 'Continuar envio ao repositório'
                : 'Enviar PDF'}
          </button>
        </form>
      )}
      {busy && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <span
            className="loading loading-spinner loading-sm"
            aria-hidden="true"
          />
          {phase}
        </p>
      )}
      {error && (
        <p
          className="alert alert-error alert-soft text-base-content"
          role="alert"
        >
          {error}
        </p>
      )}
      {documentId && !linked && (
        <p className="text-sm">
          Cadastro preservado. Ao continuar, o mesmo documento será utilizado.{' '}
          <a className="link" href={`#documents/${documentId}`}>
            Abrir documento salvo
          </a>
        </p>
      )}
      {linked && (
        <p
          className="alert alert-success alert-soft text-base-content"
          role="status"
        >
          PDF adicionado ao repositório. O documento permanece em quarentena até
          sua revisão e aprovação.
        </p>
      )}
      {record?.storageStatus === 'ready' && (
        <div className="grid gap-3">
          <p role="status" className="text-sm">
            {record.extraction.metadataStatus === 'pending'
              ? 'Extraindo dados do PDF… Você também pode preencher os dados manualmente.'
              : record.extraction.metadataStatus === 'completed'
                ? 'Extração concluída. Confira os dados sugeridos antes de salvar.'
                : record.extraction.metadataStatus === 'partial'
                  ? 'Extração parcial. Revise as sugestões e complete os campos que faltam.'
                  : 'Não foi possível extrair os metadados. O PDF foi preservado; preencha os dados manualmente. PDFs digitalizados podem não ter texto reconhecível.'}
          </p>
          {linked && !review && (
            <button
              className="btn justify-self-start"
              type="button"
              onClick={() => {
                setSaved(false);
                setReview(record);
              }}
            >
              {record.extraction.metadataStatus === 'pending' ||
              record.extraction.metadataStatus === 'failed'
                ? 'Preencher dados manualmente'
                : 'Revisar dados do PDF'}
            </button>
          )}
        </div>
      )}
      {record?.fileOperation?.manualReviewAt && (
        <p
          className="alert alert-warning alert-soft text-base-content"
          role="status"
        >
          O arquivo precisa de intervenção. Abra o documento salvo para
          consultar a ocorrência e retomar a recuperação.
        </p>
      )}
      {review && (
        <section
          className="grid gap-3 border-t border-base-300 pt-4"
          aria-label="Revisão dos dados do PDF"
        >
          <h3 className="text-lg font-semibold">Revisar cadastro</h3>
          <p className="text-sm">
            Confira a autoria e as demais sugestões. Salvar os dados não aprova
            o documento.
          </p>
          <DocumentForm
            original={review}
            applySuggestions
            onCancel={() => setReview(undefined)}
            onSaved={() => {
              setReview(undefined);
              setSaved(true);
              setRefresh((key) => key + 1);
              onAdded();
            }}
          />
        </section>
      )}
      {saved && (
        <p
          className="alert alert-success alert-soft text-base-content"
          role="status"
        >
          Dados salvos. Abra o documento para revisar as pendências e concluir a
          aprovação.
        </p>
      )}
      {linked && (
        <div className="flex flex-wrap gap-3">
          <a className="btn" href={`#documents/${documentId}`}>
            Abrir documento e revisar aprovação
          </a>
          {!review && (
            <button className="btn btn-ghost" type="button" onClick={reset}>
              Enviar outro PDF
            </button>
          )}
        </div>
      )}
      {documentId && !busy && (
        <button
          className="btn btn-sm btn-ghost justify-self-start"
          type="button"
          onClick={() => {
            setError('');
            setRefresh((key) => key + 1);
          }}
        >
          Atualizar processamento
        </button>
      )}
    </div>
  );
}
