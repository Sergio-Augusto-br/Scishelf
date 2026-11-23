import { BadRequestException, Injectable } from '@nestjs/common';
import { ClientSession, ObjectId } from 'mongodb';
import { AuthorSnapshot } from '../documents/domain/scientific-document.js';
import { AuthorsRepository } from './authors.repository.js';
import { Author, AuthorReferenceInput } from './domain/author.js';

@Injectable()
export class AuthorsService {
  constructor(private readonly authorsRepository: AuthorsRepository) {}

  findById(id: ObjectId, signal?: AbortSignal): Promise<Author | null> {
    return this.authorsRepository.findById(id, undefined, signal);
  }

  async findByName(
    name: string,
    page: number,
  ): Promise<{ items: Author[]; hasNext: boolean }> {
    const matches = await this.authorsRepository.findByName(name.trim(), page);
    return { items: matches.slice(0, 20), hasNext: matches.length > 20 };
  }

  async allResolved(
    authors: AuthorSnapshot[],
    session: ClientSession,
  ): Promise<boolean> {
    const ids = new Map<string, ObjectId>();
    for (const { authorId } of authors) {
      if (!authorId) return false;
      ids.set(authorId.toHexString(), authorId);
    }
    return (
      ids.size > 0 &&
      (await this.authorsRepository.countByIds([...ids.values()], session)) ===
        ids.size
    );
  }

  async resolveReferences(
    inputs: AuthorReferenceInput[],
    session: ClientSession,
  ): Promise<AuthorSnapshot[]> {
    const authors: AuthorSnapshot[] = [];
    for (const input of inputs) {
      authors.push(await this.resolveReference(input, session));
    }
    return authors;
  }

  private async resolveReference(
    input: AuthorReferenceInput,
    session: ClientSession,
  ): Promise<AuthorSnapshot> {
    const nameSnapshot = input.name.trim();
    if (!nameSnapshot) {
      throw new BadRequestException('Informe o nome do autor ou responsável');
    }

    if (input.authorId) {
      if (!ObjectId.isValid(input.authorId)) {
        throw new BadRequestException('authorId inválido');
      }

      const author = await this.authorsRepository.findById(
        new ObjectId(input.authorId),
        session,
      );
      if (!author) {
        throw new BadRequestException('Autor informado não existe');
      }
      if (author.entityType !== input.entityType) {
        throw new BadRequestException(
          'entityType não corresponde ao autor informado',
        );
      }

      return {
        authorId: author._id,
        nameSnapshot,
        entityType: author.entityType,
      };
    }

    const now = new Date();
    const author: Author = {
      _id: new ObjectId(),
      canonicalName: nameSnapshot,
      entityType: input.entityType,
      createdAt: now,
      updatedAt: now,
    };
    await this.authorsRepository.create(author, session);

    return {
      authorId: author._id,
      nameSnapshot,
      entityType: author.entityType,
    };
  }
}
