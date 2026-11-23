import { Module } from '@nestjs/common';
import { CitationsModule } from '../citations/citations.module.js';
import { FoldersModule } from '../folders/folders.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { MetadataExtractionModule } from '../metadata-extraction/metadata-extraction.module.js';
import { DocumentFilesController } from './document-files.controller.js';
import { DocumentFilesRepository } from './document-files.repository.js';
import { DocumentFilesService } from './document-files.service.js';
import { AuthorsModule } from '../authors/authors.module.js';
import { ValidationModule } from '../validation/validation.module.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsRepository } from './documents.repository.js';
import { DocumentsService } from './documents.service.js';

@Module({
  imports: [
    AuthorsModule,
    ValidationModule,
    CitationsModule,
    FoldersModule,
    StorageModule,
    MetadataExtractionModule,
  ],
  controllers: [DocumentsController, DocumentFilesController],
  providers: [
    DocumentsRepository,
    DocumentsService,
    DocumentFilesRepository,
    DocumentFilesService,
  ],
  exports: [DocumentsRepository],
})
export class DocumentsModule {}
