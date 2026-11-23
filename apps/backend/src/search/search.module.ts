import { Module } from '@nestjs/common';
import { AuthorsModule } from '../authors/authors.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { SearchController } from './search.controller.js';
import { SearchRepository } from './search.repository.js';
import { SearchService } from './search.service.js';

@Module({
  imports: [AuthorsModule, DocumentsModule],
  controllers: [SearchController],
  providers: [SearchRepository, SearchService],
})
export class SearchModule {}
