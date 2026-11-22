import { Module } from '@nestjs/common';
import { BibliographicValidationService } from './bibliographic-validation.service.js';

@Module({
  exports: [BibliographicValidationService],
  providers: [BibliographicValidationService],
})
export class ValidationModule {}
