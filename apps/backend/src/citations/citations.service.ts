import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientSession, MongoServerError, ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import { normalizeDoi } from '../validation/bibliographic-validation.service.js';
import { Citation, CitationCandidate, CitationSnapshot } from './citation.js';
import {
  CitationDecisionDto,
  CitationSnapshotDto,
  ResolveCitationDto,
} from './citations.dto.js';
import { CitationsRepository } from './citations.repository.js';

@Injectable()
export class CitationsService {
  constructor(
    private readonly repository: CitationsRepository,
    private readonly database: DatabaseService,
  ) {}

  async addManual(
    documentId: ObjectId,
    dto: CitationSnapshotDto,
  ): Promise<CitationCandidate> {
    const snapshot = normalizeSnapshot(dto);
    const now = new Date();
    const candidate: CitationCandidate = {
      _id: new ObjectId(),
      citingDocumentId: documentId,
      snapshot,
      origin: 'manual',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    await this.database.withTransaction(async (session) => {
      await this.requireActiveDocument(documentId, session);
      await this.repository.candidates.insertOne(candidate, { session });
    });
    return candidate;
  }

  async list(documentId: ObjectId, page: number) {
    if (!(await this.repository.documents.findOne({ _id: documentId }))) {
      throw new NotFoundException('Documento não encontrado');
    }
    return this.repository.list(documentId, page);
  }

  async edit(documentId: ObjectId, id: ObjectId, dto: CitationSnapshotDto) {
    const snapshot = normalizeSnapshot(dto);
    return this.database.withTransaction(async (session) => {
      await this.requireActiveDocument(documentId, session);
      const candidate = await this.repository.candidates.findOneAndUpdate(
        { _id: id, citingDocumentId: documentId, status: 'pending' },
        { $set: { snapshot, updatedAt: new Date() } },
        { session, returnDocument: 'after' },
      );
      if (!candidate)
        throw new ConflictException(
          'Apenas candidatos pendentes podem ser editados',
        );
      return candidate;
    });
  }

  async decide(
    documentId: ObjectId,
    id: ObjectId,
    decision: CitationDecisionDto,
    status: 'confirmed' | 'rejected',
  ) {
    if (!decision.reviewed)
      throw new BadRequestException('Confirme a revisão da referência');
    return this.database.withTransaction(async (session) => {
      const candidate = await this.repository.candidates.findOne(
        { _id: id, citingDocumentId: documentId },
        { session },
      );
      if (!candidate) throw new NotFoundException('Candidato não encontrado');
      if (candidate.status === status) return candidate;
      if (candidate.status !== 'pending')
        throw new ConflictException('Candidato já revisado');
      if (
        decision.updatedAt &&
        candidate.updatedAt.toISOString() !== decision.updatedAt
      ) {
        throw new ConflictException(
          'O candidato mudou. Recarregue a referência antes da revisão.',
        );
      }
      await this.requireActiveDocument(documentId, session);
      const now = new Date();
      const updated: CitationCandidate = {
        ...candidate,
        status,
        decidedAt: now,
        updatedAt: now,
      };
      if (status === 'confirmed') {
        const citation: Citation = {
          _id: new ObjectId(),
          citingDocumentId: documentId,
          citedDocumentId: null,
          snapshot: candidate.snapshot,
          origin: candidate.origin,
          confirmedAt: now,
        };
        await this.repository.citations.insertOne(citation, { session });
        updated.citationId = citation._id;
      }
      await this.repository.candidates.replaceOne({ _id: id }, updated, {
        session,
      });
      return updated;
    });
  }

  async suggestions(documentId: ObjectId, id: ObjectId) {
    const citation = await this.findCitation(documentId, id);
    const { doi, title, rawReference } = citation.snapshot;
    const rawDoi = rawReference
      ?.match(/10\.\d{4,9}\/[^\s<>"\]]+/i)?.[0]
      ?.replace(/[.,;]+$/, '');
    const proposedDoi = doi ?? rawDoi;
    const matches = [
      ...(proposedDoi ? [{ normalizedDoi: normalizeDoi(proposedDoi) }] : []),
      ...(title ? [{ title }] : []),
    ];
    if (!matches.length) return [];
    const documents = await this.repository.documents
      .find(
        { _id: { $ne: documentId }, deletedAt: null, $or: matches },
        {
          maxTimeMS: 2000,
          projection: {
            title: 1,
            year: 1,
            normalizedDoi: 1,
            authors: 1,
            validationStatus: 1,
          },
        },
      )
      .sort({ _id: 1 })
      .limit(20)
      .toArray();
    return documents.map(
      ({ _id, title, year, normalizedDoi, authors, validationStatus }) => ({
        id: _id.toHexString(),
        title,
        year,
        normalizedDoi,
        authors: authors.map(({ nameSnapshot }) => nameSnapshot),
        validationStatus,
      }),
    );
  }

  async resolve(documentId: ObjectId, id: ObjectId, dto: ResolveCitationDto) {
    const citation = await this.findCitation(documentId, id);
    const targetId = new ObjectId(dto.documentId);
    if (citation.citedDocumentId?.equals(targetId)) return citation;
    if (targetId.equals(documentId))
      throw new BadRequestException('Escolha outro documento como destino');
    if (citation.citedDocumentId)
      throw new ConflictException('A referência já possui destino confirmado');
    try {
      return await this.database.withTransaction(async (session) => {
        await this.requireActiveDocument(documentId, session);
        await this.requireActiveDocument(targetId, session);
        const now = new Date();
        const updated = await this.repository.citations.findOneAndUpdate(
          { _id: id, citingDocumentId: documentId, citedDocumentId: null },
          {
            $set: {
              citedDocumentId: targetId,
              updatedAt: now,
              resolution: { evidence: dto.evidence.trim(), reviewedAt: now },
            },
          },
          { session, returnDocument: 'after' },
        );
        if (!updated)
          throw new ConflictException(
            'O destino foi atualizado. Recarregue a referência.',
          );
        return updated;
      });
    } catch (error: unknown) {
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new ConflictException(
          'Já existe uma citação confirmada para este par de documentos',
        );
      }
      throw error;
    }
  }

  private async requireActiveDocument(
    id: ObjectId,
    session: ClientSession,
  ): Promise<void> {
    // The write serializes this change with deletion of the source or target.
    const active = await this.repository.documents.updateOne(
      { _id: id, deletedAt: null },
      { $inc: { citationRevision: 1 } },
      { session },
    );
    if (!active.matchedCount)
      throw new NotFoundException('Documento ativo não encontrado');
  }

  private async findCitation(
    documentId: ObjectId,
    id: ObjectId,
  ): Promise<Citation> {
    const citation = await this.repository.citations.findOne({
      _id: id,
      citingDocumentId: documentId,
    });
    if (!citation) throw new NotFoundException('Citação não encontrada');
    return citation;
  }
}

function normalizeSnapshot(dto: CitationSnapshotDto): CitationSnapshot {
  const rawReference = dto.rawReference?.trim();
  const title = dto.title?.trim();
  const doi = dto.doi ? normalizeDoi(dto.doi) : undefined;
  const authors = dto.authors?.map((name) => name.trim()).filter(Boolean);
  if (!rawReference && !title)
    throw new BadRequestException(
      'Informe o título citado ou o texto da referência',
    );
  if (doi && !/^10\.\d{4,9}\/\S+$/.test(doi))
    throw new BadRequestException('O DOI da referência tem sintaxe inválida');
  return {
    ...(rawReference ? { rawReference } : {}),
    ...(title ? { title } : {}),
    ...(doi ? { doi } : {}),
    ...(authors?.length ? { authors } : {}),
  };
}
