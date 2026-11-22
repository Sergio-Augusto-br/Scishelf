import { BadRequestException, Injectable } from '@nestjs/common';
import { ClientSession, ObjectId } from 'mongodb';
import { AuthorSnapshot } from '../documents/domain/scientific-document.js';
import { AuthorsRepository } from './authors.repository.js';
import { Author, AuthorReferenceInput } from './domain/author.js';

@Injectable()
export class AuthorsService {
  constructor(private readonly authorsRepository: AuthorsRepository) {}

  async resolveReferences(
    inputs: AuthorReferenceInput[],
    session: ClientSession,
  ): Promise<AuthorSnapshot[]> {
    return Promise.all(
      inputs.map((input) => this.resolveReference(input, session)),
    );
  }

  private async resolveReference(
    input: AuthorReferenceInput,
    session: ClientSession,
  ): Promise<AuthorSnapshot> {
    const nameSnapshot = input.name.trim();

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

      return { authorId: author._id, nameSnapshot };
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

    return { authorId: author._id, nameSnapshot };
  }
}
