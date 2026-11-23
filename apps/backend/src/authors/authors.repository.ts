import { Injectable } from '@nestjs/common';
import { ClientSession, ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import { Author } from './domain/author.js';

@Injectable()
export class AuthorsRepository {
  constructor(private readonly databaseService: DatabaseService) {}

  async create(author: Author, session: ClientSession): Promise<void> {
    await this.databaseService.db
      .collection<Author>('authors')
      .insertOne(author, { session });
  }

  countByIds(ids: ObjectId[], session: ClientSession): Promise<number> {
    return this.databaseService.db
      .collection<Author>('authors')
      .countDocuments({ _id: { $in: ids } }, { session });
  }

  findByName(name: string, page: number): Promise<Author[]> {
    return this.databaseService.db
      .collection<Author>('authors')
      .find(
        { canonicalName: name },
        { collation: { locale: 'pt', strength: 2 }, maxTimeMS: 2000 },
      )
      .sort({ _id: 1 })
      .skip((page - 1) * 20)
      .limit(21)
      .toArray();
  }

  findById(
    id: ObjectId,
    session?: ClientSession,
    signal?: AbortSignal,
  ): Promise<Author | null> {
    return this.databaseService.db
      .collection<Author>('authors')
      .findOne({ _id: id }, { session, signal });
  }
}
