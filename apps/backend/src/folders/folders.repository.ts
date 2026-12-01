import { Injectable } from '@nestjs/common';
import { ClientSession, Filter, ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import { ScientificDocument } from '../documents/domain/scientific-document.js';
import { FolderDocumentsQueryDto } from './dto/folder-documents-query.dto.js';
import { Folder } from './domain/folder.js';
import { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';

export interface FolderPage {
  items: Folder[];
  total: number;
}

interface FolderDocument {
  folderId: ObjectId;
  documentId: ObjectId;
  addedAt: Date;
}

@Injectable()
export class FoldersRepository {
  constructor(private readonly databaseService: DatabaseService) {}

  async create(folder: Folder): Promise<void> {
    await this.collection.insertOne(folder);
  }

  async findPage(query: ListFoldersQueryDto): Promise<FolderPage> {
    const filter: Filter<Folder> = {};
    if (query.q) {
      const literal = new RegExp(
        query.q.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&'),
        'i',
      );
      filter.$or = [{ title: literal }, { description: literal }];
    }
    const [items, total] = await Promise.all([
      this.collection
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .toArray(),
      this.collection.countDocuments(filter),
    ]);
    return { items, total };
  }

  findById(id: ObjectId, session?: ClientSession): Promise<Folder | null> {
    return this.collection.findOne({ _id: id }, { session });
  }

  async touchForLink(id: ObjectId, session: ClientSession): Promise<boolean> {
    // A folder write serializes new links against concurrent folder deletion.
    const result = await this.collection.updateOne(
      { _id: id },
      { $currentDate: { updatedAt: true } },
      { session },
    );
    return result.matchedCount === 1;
  }

  async delete(id: ObjectId, session: ClientSession): Promise<boolean> {
    const result = await this.collection.deleteOne({ _id: id }, { session });
    if (!result.deletedCount) return false;
    await this.links.deleteMany({ folderId: id }, { session });
    return true;
  }

  async linkDocument(
    folderId: ObjectId,
    documentId: ObjectId,
    session: ClientSession,
  ): Promise<boolean> {
    // Write on the active document to serialize link creation against a concurrent tombstone.
    const active = await this.databaseService.db
      .collection<ScientificDocument>('scientific_documents')
      .updateOne(
        { _id: documentId, deletedAt: null },
        { $inc: { folderRevision: 1 } },
        { session },
      );
    if (!active.matchedCount) return false;
    await this.links.updateOne(
      { folderId, documentId },
      { $setOnInsert: { folderId, documentId, addedAt: new Date() } },
      { session, upsert: true },
    );
    return true;
  }

  async unlinkDocument(
    folderId: ObjectId,
    documentId: ObjectId,
  ): Promise<void> {
    await this.links.deleteOne({ folderId, documentId });
  }

  async unlinkAllDocuments(
    documentId: ObjectId,
    session: ClientSession,
  ): Promise<void> {
    await this.links.deleteMany({ documentId }, { session });
  }

  async findDocuments(folderId: ObjectId, query: FolderDocumentsQueryDto) {
    const year = {
      ...(query.fromYear === undefined ? {} : { $gte: query.fromYear }),
      ...(query.toYear === undefined ? {} : { $lte: query.toYear }),
    };
    const filter = {
      'document.deletedAt': null,
      ...(query.documentType
        ? { 'document.documentType': query.documentType }
        : {}),
      ...(Object.keys(year).length ? { 'document.year': year } : {}),
    };
    const [result] = await this.links
      .aggregate<{
        items: Array<{
          _id: ObjectId;
          addedAt: Date;
          document: ScientificDocument;
        }>;
        count: Array<{ total: number }>;
      }>(
        [
          { $match: { folderId } },
          { $sort: { addedAt: -1, _id: -1 } },
          {
            $lookup: {
              from: 'scientific_documents',
              localField: 'documentId',
              foreignField: '_id',
              as: 'document',
            },
          },
          { $unwind: '$document' },
          { $match: filter },
          {
            $facet: {
              items: [{ $skip: (query.page - 1) * 20 }, { $limit: 20 }],
              count: [{ $count: 'total' }],
            },
          },
        ],
        { maxTimeMS: 2000 },
      )
      .toArray();
    return { items: result?.items ?? [], total: result?.count[0]?.total ?? 0 };
  }

  private get links() {
    return this.databaseService.db.collection<FolderDocument>(
      'folder_documents',
    );
  }

  private get collection() {
    return this.databaseService.db.collection<Folder>('folders');
  }
}
