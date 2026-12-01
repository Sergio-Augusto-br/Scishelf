import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';
import { FolderDocumentsQueryDto } from './dto/folder-documents-query.dto.js';
import { Folder } from './domain/folder.js';
import { CreateFolderDto } from './dto/create-folder.dto.js';
import { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';
import { FolderPage, FoldersRepository } from './folders.repository.js';

@Injectable()
export class FoldersService {
  constructor(
    private readonly foldersRepository: FoldersRepository,
    private readonly database: DatabaseService,
  ) {}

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

  async findById(id: ObjectId): Promise<Folder> {
    const folder = await this.foldersRepository.findById(id);
    if (!folder) throw new NotFoundException('Repositório não encontrado');
    return folder;
  }

  async findDocuments(folderId: ObjectId, query: FolderDocumentsQueryDto) {
    if (
      query.fromYear !== undefined &&
      query.toYear !== undefined &&
      query.fromYear > query.toYear
    ) {
      throw new BadRequestException(
        'O ano inicial deve ser menor ou igual ao ano final',
      );
    }
    await this.findById(folderId);
    return this.foldersRepository.findDocuments(folderId, query);
  }

  async linkDocument(folderId: ObjectId, documentId: ObjectId): Promise<void> {
    await this.database.withTransaction(async (session) => {
      if (!(await this.foldersRepository.touchForLink(folderId, session))) {
        throw new NotFoundException('Repositório não encontrado');
      }
      if (
        !(await this.foldersRepository.linkDocument(
          folderId,
          documentId,
          session,
        ))
      ) {
        throw new NotFoundException('Documento ativo não encontrado');
      }
    });
  }

  async delete(id: ObjectId): Promise<void> {
    await this.database.withTransaction(async (session) => {
      if (!(await this.foldersRepository.delete(id, session))) {
        throw new NotFoundException('Repositório não encontrado');
      }
    });
  }

  async unlinkDocument(
    folderId: ObjectId,
    documentId: ObjectId,
  ): Promise<void> {
    await this.findById(folderId);
    await this.foldersRepository.unlinkDocument(folderId, documentId);
  }

  findPage(query: ListFoldersQueryDto): Promise<FolderPage> {
    return this.foldersRepository.findPage(query);
  }
}
