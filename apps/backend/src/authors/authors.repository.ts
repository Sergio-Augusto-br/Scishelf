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

  findById(id: ObjectId, session: ClientSession): Promise<Author | null> {
    return this.databaseService.db
      .collection<Author>('authors')
      .findOne({ _id: id }, { session });
  }
}
