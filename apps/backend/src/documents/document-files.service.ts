import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { CitationsRepository } from '../citations/citations.repository.js';
import { DatabaseService } from '../database/database.service.js';
import { FoldersRepository } from '../folders/folders.repository.js';
import { MetadataExtractionService } from '../metadata-extraction/metadata-extraction.service.js';
import { StorageService } from '../storage/storage.service.js';
import { DocumentFilesRepository } from './document-files.repository.js';
import { ScientificDocument } from './domain/scientific-document.js';

const SECOND = 1000;
const SWEEP_INTERVAL = 15 * SECOND;
const RETRY_INTERVAL = 30 * SECOND;

@Injectable()
export class DocumentFilesService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(DocumentFilesService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly repository: DocumentFilesRepository,
    private readonly database: DatabaseService,
    private readonly storage: StorageService,
    private readonly extraction: MetadataExtractionService,
    private readonly citations: CitationsRepository,
    private readonly folders: FoldersRepository,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(
      () => this.scheduleSweep(),
      SWEEP_INTERVAL,
    ).unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  async upload(id: ObjectId, name: string, bytes: Buffer) {
    await this.extraction.validatePdf(bytes);
    const fileId = new ObjectId();
    const now = new Date();
    const correlationId = randomUUID();
    const reserved = await this.repository.reserve(id, fileId, {
      correlationId,
      startedAt: now,
      nextAttemptAt: new Date(now.getTime() + 45 * SECOND),
      attempts: 0,
    });
    if (!reserved) {
      const current = await this.repository.find(id);
      if (!current || current.deletedAt)
        throw new NotFoundException('Documento ativo não encontrado');
      throw new ConflictException(
        'Já existe um PDF ou um envio em processamento para este documento',
      );
    }

    try {
      const hash = await this.storage.storePdf(fileId, id, name, bytes);
      if (!(await this.storage.file(fileId, id)))
        throw new Error('GridFS não confirmou o arquivo');
      const ready = await this.repository.makeReady(id, fileId, hash);
      if (!ready)
        throw new ConflictException('O documento foi removido durante o envio');
      return ready;
    } catch (error: unknown) {
      this.logger.warn(
        `PDF_UPLOAD_INTERRUPTED documentId=${id.toHexString()} correlationId=${correlationId}`,
      );
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException({
        message:
          'O envio foi interrompido. A recuperação do arquivo está pendente.',
        correlationId,
      });
    }
  }

  async download(id: ObjectId) {
    const current = await this.repository.find(id);
    if (!current || current.deletedAt)
      throw new NotFoundException('Documento ativo não encontrado');
    if (current.storageStatus !== 'ready' || !current.fileId)
      throw new ConflictException('O PDF está indisponível');
    const file = await this.storage.file(current.fileId, id);
    if (!file) throw new NotFoundException('O PDF associado está indisponível');
    return { file, stream: this.storage.open(current.fileId) };
  }

  async delete(id: ObjectId): Promise<void> {
    await this.database.withTransaction(async (session) => {
      const document = await this.repository.find(id, session);
      if (!document) throw new NotFoundException('Documento não encontrado');
      if (document.deletedAt) return;
      const now = new Date();
      const uploading =
        document.storageStatus === 'pending' && document.fileOperation;
      await this.repository.markDeleted(
        document,
        now,
        {
          correlationId: uploading ? uploading.correlationId : randomUUID(),
          startedAt: now,
          nextAttemptAt: uploading ? uploading.nextAttemptAt : now,
          attempts: 0,
        },
        session,
      );
      await this.folders.unlinkAllDocuments(id, session);
    });
  }

  async history(id: ObjectId) {
    const document = await this.repository.find(id);
    if (!document?.deletedAt)
      throw new NotFoundException('Registro histórico não encontrado');
    return document;
  }

  async retry(id: ObjectId): Promise<void> {
    if (!(await this.repository.retry(id, new Date()))) {
      throw new ConflictException(
        'Nenhuma intervenção sobre o arquivo está pendente',
      );
    }
    this.scheduleSweep();
  }

  async retryExtraction(id: ObjectId): Promise<void> {
    if (!(await this.repository.retryExtraction(id))) {
      throw new ConflictException('Não há extração com falha para repetir');
    }
    this.scheduleSweep();
  }

  scheduleSweep(): void {
    this.running ??= this.sweep()
      .catch(() => this.logger.error('FILE_RECONCILIATION_SCAN_FAILED'))
      .finally(() => {
        this.running = undefined;
      });
  }

  async sweep(): Promise<void> {
    const deadline = Date.now() + 40 * SECOND;
    for (let index = 0; index < 100 && Date.now() < deadline; index++) {
      const now = new Date();
      const task = await this.repository.claim(
        now,
        new Date(now.getTime() + 45 * SECOND),
      );
      if (!task?.fileId || !task.fileOperation) break;
      try {
        await this.reconcile(task, task.fileId);
      } catch {
        const code =
          task.storageStatus === 'cleanup_pending'
            ? 'PDF_CLEANUP_FAILED'
            : 'PDF_RECOVERY_FAILED';
        const time = new Date();
        const manual =
          task.fileOperation.attempts >= 3 ||
          time.getTime() - task.fileOperation.startedAt.getTime() >=
            300 * SECOND;
        await this.repository.failure(
          task,
          code,
          new Date(time.getTime() + RETRY_INTERVAL),
          manual ? time : undefined,
        );
        this.logger[manual ? 'error' : 'warn'](
          `${code} documentId=${task._id.toHexString()} correlationId=${task.fileOperation.correlationId} attempt=${task.fileOperation.attempts}`,
        );
      }
    }

    const pending = await this.repository.pendingExtraction(4);
    for (const document of pending) {
      if (Date.now() >= deadline) break;
      await this.extract(document);
    }
  }

  private async reconcile(
    document: ScientificDocument,
    fileId: ObjectId,
  ): Promise<void> {
    if (document.storageStatus === 'pending') {
      if (await this.storage.file(fileId, document._id)) {
        await this.repository.makeReady(
          document._id,
          fileId,
          await this.storage.hash(fileId),
        );
        return;
      }
      await this.storage.remove(fileId);
      await this.repository.finishCleanup(document, 'unavailable');
      return;
    }

    if (!(await this.repository.hasActiveDependency(fileId, document._id))) {
      await this.storage.remove(fileId);
    }
    await this.repository.finishCleanup(document, 'removed');
  }

  private async extract(document: ScientificDocument): Promise<void> {
    const fileId = document.fileId;
    if (!fileId) return;
    const hasFile = await this.storage.file(fileId, document._id);
    const { extraction: extracted, references } = await this.extraction
      .extract(document.documentType, () => {
        if (!hasFile) throw new Error('PDF_MISSING');
        return this.storage.open(fileId);
      })
      .catch(() => ({
        extraction: {
          metadataStatus: 'failed',
          referencesStatus: 'failed',
          processedAt: new Date(),
          metadataErrorCode: 'PDF_UNAVAILABLE',
          referencesErrorCode: 'PDF_UNAVAILABLE',
        } as const,
        references: [],
      }));
    const takeMetadata = document.extraction.metadataStatus === 'pending';
    const takeReferences = document.extraction.referencesStatus === 'pending';
    const extraction = {
      ...extracted,
      ...(!takeMetadata
        ? {
            metadataStatus: document.extraction.metadataStatus,
            suggestions: document.extraction.suggestions,
            metadataErrorCode: document.extraction.metadataErrorCode,
          }
        : {}),
      ...(!takeReferences
        ? {
            referencesStatus: document.extraction.referencesStatus,
            referencesErrorCode: document.extraction.referencesErrorCode,
          }
        : {}),
    };
    await this.database.withTransaction(async (session) => {
      if (
        (await this.repository.finishExtraction(
          document,
          extraction,
          session,
        )) &&
        takeReferences
      ) {
        await this.citations.addExtracted(document._id, references, session);
      }
    });
  }
}
