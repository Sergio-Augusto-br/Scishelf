import { BadRequestException, Injectable } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { Folder } from './domain/folder.js';
import { CreateFolderDto } from './dto/create-folder.dto.js';
import { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';
import { FolderPage, FoldersRepository } from './folders.repository.js';

@Injectable()
export class FoldersService {
  constructor(private readonly foldersRepository: FoldersRepository) {}

  async create(dto: CreateFolderDto): Promise<Folder> {
    const title = dto.title.trim();
    if (!title) {
      throw new BadRequestException('Informe o nome do repositório.');
    }
    const description = dto.description?.trim();
    const now = new Date();
    const folder: Folder = {
      _id: new ObjectId(),
      title,
      ...(description ? { description } : {}),
      createdAt: now,
      updatedAt: now,
    };
    await this.foldersRepository.create(folder);
    return folder;
  }

  findPage(query: ListFoldersQueryDto): Promise<FolderPage> {
    return this.foldersRepository.findPage(query);
  }
}
