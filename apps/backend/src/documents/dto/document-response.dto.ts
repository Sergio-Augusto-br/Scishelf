import { ApiProperty } from '@nestjs/swagger';
import {
  DocumentType,
  ValidationIssue,
} from '../domain/scientific-document.js';

export class CreateDocumentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ['quarantine'] })
  validationStatus!: 'quarantine';

  @ApiProperty({ enum: ['restricted'] })
  visibility!: 'restricted';

  @ApiProperty({ type: 'array', items: { type: 'object' } })
  validationIssues!: ValidationIssue[];
}

export class DocumentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: DocumentType })
  documentType!: DocumentType;

  @ApiProperty({ enum: ['quarantine', 'approved'] })
  validationStatus!: 'quarantine' | 'approved';

  @ApiProperty({ enum: ['restricted', 'public', 'removed'] })
  visibility!: 'restricted' | 'public' | 'removed';
}

export class PaginatedDocumentsResponseDto {
  @ApiProperty({ type: [DocumentResponseDto] })
  items!: DocumentResponseDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;
}
