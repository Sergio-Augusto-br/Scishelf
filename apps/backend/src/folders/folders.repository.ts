import { Injectable } from '@nestjs/common';
import { Filter } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import { Folder } from './domain/folder.js';
import { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';

export interface FolderPage {
  items: Folder[];
  total: number;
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

  private get collection() {
    return this.databaseService.db.collection<Folder>('folders');
  }
}
