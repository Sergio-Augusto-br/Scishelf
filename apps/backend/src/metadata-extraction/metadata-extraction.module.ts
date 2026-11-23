import { Module } from '@nestjs/common';
import { MetadataExtractionService } from './metadata-extraction.service.js';

@Module({
  providers: [MetadataExtractionService],
  exports: [MetadataExtractionService],
})
export class MetadataExtractionModule {}
