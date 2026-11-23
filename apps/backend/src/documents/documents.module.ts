import { Module } from '@nestjs/common';
import { CitationsModule } from '../citations/citations.module.js';
import { AuthorsModule } from '../authors/authors.module.js';
import { ValidationModule } from '../validation/validation.module.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsRepository } from './documents.repository.js';
import { DocumentsService } from './documents.service.js';

@Module({
  imports: [AuthorsModule, ValidationModule, CitationsModule],
  controllers: [DocumentsController],
  providers: [DocumentsRepository, DocumentsService],
})
export class DocumentsModule {}
