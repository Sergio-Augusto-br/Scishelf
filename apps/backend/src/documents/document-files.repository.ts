import { Injectable } from '@nestjs/common';
import { ClientSession, ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import {
  ExtractionStatus,
  ScientificDocument,
} from './domain/scientific-document.js';

type FileOperation = NonNullable<ScientificDocument['fileOperation']>;

@Injectable()
export class DocumentFilesRepository {
  constructor(private readonly database: DatabaseService) {}

  find(id: ObjectId, session?: ClientSession) {
    return this.documents.findOne({ _id: id }, { session });
  }

  reserve(id: ObjectId, fileId: ObjectId, operation: FileOperation) {
    return this.documents.findOneAndUpdate(
      {
        _id: id,
        deletedAt: null,
        $or: [
          { storageStatus: 'pending', fileId: { $exists: false } },
          { storageStatus: 'unavailable' },
        ],
      },
      {
        $set: {
          fileId,
          storageStatus: 'pending',
          fileOperation: operation,
          extraction: {
            metadataStatus: 'pending',
            referencesStatus: 'pending',
          },
        },
        $unset: { contentHash: '' },
      },
      { returnDocument: 'after' },
    );
  }

  makeReady(id: ObjectId, fileId: ObjectId, contentHash: string) {
    return this.documents.findOneAndUpdate(
      { _id: id, fileId, storageStatus: 'pending', deletedAt: null },
      {
        $set: { storageStatus: 'ready', contentHash },
        $unset: { fileOperation: '' },
      },
      { returnDocument: 'after' },
    );
  }

  async markDeleted(
    document: ScientificDocument,
    now: Date,
    operation: FileOperation,
    session: ClientSession,
  ): Promise<void> {
    const cleanupRequired =
      !!document.fileId &&
      document.storageStatus !== 'unavailable' &&
      document.storageStatus !== 'removed';
    await this.documents.updateOne(
      { _id: document._id, deletedAt: null },
      {
        $set: {
          deletedAt: now,
          updatedAt: now,
          visibility: 'removed',
          wasApproved:
            document.wasApproved || document.validationStatus === 'approved',
          storageStatus: cleanupRequired ? 'cleanup_pending' : 'removed',
          ...(cleanupRequired ? { fileOperation: operation } : {}),
        },
        ...(!cleanupRequired ? { $unset: { fileOperation: '' } } : {}),
      },
      { session },
    );
  }

  async retry(id: ObjectId, now: Date): Promise<boolean> {
    const result = await this.documents.updateOne(
      {
        _id: id,
        storageStatus: { $in: ['pending', 'cleanup_pending'] },
        'fileOperation.manualReviewAt': { $exists: true },
      },
      {
        $set: {
          'fileOperation.nextAttemptAt': now,
          'fileOperation.startedAt': now,
          'fileOperation.attempts': 0,
        },
        $unset: { 'fileOperation.manualReviewAt': '' },
      },
    );
    return result.matchedCount > 0;
  }

  claim(now: Date, leaseUntil: Date) {
    return this.documents.findOneAndUpdate(
      {
        storageStatus: { $in: ['pending', 'cleanup_pending'] },
        'fileOperation.nextAttemptAt': { $lte: now },
        'fileOperation.manualReviewAt': { $exists: false },
        fileId: { $exists: true },
      },
      {
        $set: {
          'fileOperation.lastAttemptAt': now,
          'fileOperation.nextAttemptAt': leaseUntil,
        },
        $inc: { 'fileOperation.attempts': 1 },
      },
      { returnDocument: 'after', sort: { 'fileOperation.nextAttemptAt': 1 } },
    );
  }

  async failure(
    document: ScientificDocument,
    errorCode: string,
    nextAttemptAt: Date,
    manualReviewAt?: Date,
  ): Promise<void> {
    await this.documents.updateOne(
      {
        _id: document._id,
        fileId: document.fileId,
        storageStatus: document.storageStatus,
        'fileOperation.correlationId': document.fileOperation?.correlationId,
        'fileOperation.attempts': document.fileOperation?.attempts,
      },
      {
        $set: {
          'fileOperation.errorCode': errorCode,
          'fileOperation.nextAttemptAt': nextAttemptAt,
          ...(manualReviewAt
            ? { 'fileOperation.manualReviewAt': manualReviewAt }
            : {}),
        },
      },
    );
  }

  async finishCleanup(
    document: ScientificDocument,
    status: 'removed' | 'unavailable',
  ): Promise<void> {
    await this.documents.updateOne(
      {
        _id: document._id,
        fileId: document.fileId,
        storageStatus: document.storageStatus,
      },
      status === 'unavailable'
        ? {
            $set: {
              storageStatus: status,
              'fileOperation.errorCode': 'UPLOAD_INTERRUPTED',
            },
          }
        : { $set: { storageStatus: status }, $unset: { fileOperation: '' } },
    );
  }

  async hasActiveDependency(
    fileId: ObjectId,
    exclude: ObjectId,
  ): Promise<boolean> {
    return !!(await this.documents.findOne(
      { _id: { $ne: exclude }, fileId, deletedAt: null },
      { projection: { _id: 1 }, timeoutMS: 5000 },
    ));
  }

  pendingExtraction(limit: number) {
    return this.documents
      .find(
        {
          deletedAt: null,
          storageStatus: 'ready',
          fileId: { $exists: true },
          $or: [
            { 'extraction.metadataStatus': 'pending' },
            { 'extraction.referencesStatus': 'pending' },
          ],
        },
        { timeoutMS: 5000 },
      )
      .sort({ _id: 1 })
      .limit(limit)
      .toArray();
  }

  async finishExtraction(
    document: ScientificDocument,
    extraction: ExtractionStatus,
    session: ClientSession,
  ): Promise<boolean> {
    const result = await this.documents.updateOne(
      {
        _id: document._id,
        fileId: document.fileId,
        deletedAt: null,
        storageStatus: 'ready',
        $or: [
          { 'extraction.metadataStatus': 'pending' },
          { 'extraction.referencesStatus': 'pending' },
        ],
      },
      { $set: { extraction } },
      { session },
    );
    return result.matchedCount > 0;
  }

  async retryExtraction(id: ObjectId): Promise<boolean> {
    const result = await this.documents.updateOne(
      {
        _id: id,
        deletedAt: null,
        storageStatus: 'ready',
        $or: [
          { 'extraction.metadataStatus': 'failed' },
          { 'extraction.referencesStatus': 'failed' },
        ],
      },
      [
        {
          $set: {
            'extraction.metadataStatus': {
              $cond: [
                { $eq: ['$extraction.metadataStatus', 'failed'] },
                'pending',
                '$extraction.metadataStatus',
              ],
            },
            'extraction.referencesStatus': {
              $cond: [
                { $eq: ['$extraction.referencesStatus', 'failed'] },
                'pending',
                '$extraction.referencesStatus',
              ],
            },
          },
        },
      ],
    );
    return result.modifiedCount > 0;
  }

  private get documents() {
    return this.database.db.collection<ScientificDocument>(
      'scientific_documents',
    );
  }
}
