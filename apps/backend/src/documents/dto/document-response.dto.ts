import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AuthorEntityType } from '../../authors/domain/author.js';
import { DocumentType } from '../domain/scientific-document.js';
import { DocumentMetadataDto } from './document-metadata.dto.js';

class ValidationIssueDto {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  field!: string;

  @ApiProperty()
  message!: string;
}

class AuthorSnapshotDto {
  @ApiProperty({ type: String, nullable: true })
  authorId!: string | null;

  @ApiProperty()
  nameSnapshot!: string;

  @ApiPropertyOptional({ enum: AuthorEntityType })
  entityType?: AuthorEntityType;
}

class DoiValidationDto {
  @ApiProperty({ enum: ['missing', 'valid', 'invalid'] })
  syntaxStatus!: string;

  @ApiProperty({
    enum: ['not_checked', 'confirmed', 'not_found', 'unavailable'],
  })
  registryStatus!: string;

  @ApiPropertyOptional({ type: Date })
  checkedAt?: Date;

  @ApiPropertyOptional({ type: Date })
  reviewedAt?: Date;

  @ApiPropertyOptional()
  evidence?: string;
}

class ExtractionSuggestionsDto {
  @ApiPropertyOptional()
  title?: string;

  @ApiPropertyOptional({ type: [String] })
  authorNames?: string[];

  @ApiPropertyOptional()
  year?: number;

  @ApiPropertyOptional({ type: DocumentMetadataDto })
  metadata?: DocumentMetadataDto;
}

const extractionStates = ['pending', 'completed', 'partial', 'failed'];

class ExtractionDto {
  @ApiProperty({ enum: extractionStates })
  metadataStatus!: string;

  @ApiProperty({ enum: extractionStates })
  referencesStatus!: string;

  @ApiPropertyOptional({ type: Date })
  processedAt?: Date;

  @ApiPropertyOptional({ enum: ['poppler'] })
  source?: string;

  @ApiPropertyOptional()
  errorCode?: string;

  @ApiPropertyOptional()
  metadataErrorCode?: string;

  @ApiPropertyOptional()
  referencesErrorCode?: string;

  @ApiPropertyOptional({ type: ExtractionSuggestionsDto })
  suggestions?: ExtractionSuggestionsDto;
}

class ReviewDto {
  @ApiProperty({ type: Date })
  reviewedAt!: Date;

  @ApiProperty()
  revision!: number;

  @ApiPropertyOptional()
  evidence?: string;
}

class FileOperationDto {
  @ApiProperty()
  correlationId!: string;

  @ApiProperty({ type: Date })
  startedAt!: Date;

  @ApiProperty({ type: Date })
  nextAttemptAt!: Date;

  @ApiProperty()
  attempts!: number;

  @ApiPropertyOptional({ type: Date })
  lastAttemptAt?: Date;

  @ApiPropertyOptional()
  errorCode?: string;

  @ApiPropertyOptional({ type: Date })
  manualReviewAt?: Date;
}

export class CreateDocumentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ['quarantine'] })
  validationStatus!: 'quarantine';

  @ApiProperty({ enum: ['restricted'] })
  visibility!: 'restricted';

  @ApiProperty({ type: [ValidationIssueDto] })
  validationIssues!: ValidationIssueDto[];
}

export class DocumentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  schemaVersion!: number;

  @ApiProperty()
  revision!: number;

  @ApiProperty({ enum: DocumentType })
  documentType!: DocumentType;

  @ApiPropertyOptional()
  title?: string;

  @ApiProperty({ type: [AuthorSnapshotDto] })
  authors!: AuthorSnapshotDto[];

  @ApiPropertyOptional()
  year?: number;

  @ApiPropertyOptional({ enum: ['explicit', 'protocol_date'] })
  yearSource?: string;

  @ApiProperty({ type: DocumentMetadataDto })
  metadata!: DocumentMetadataDto;

  @ApiPropertyOptional()
  normalizedDoi?: string;

  @ApiPropertyOptional()
  fileId?: string;

  @ApiPropertyOptional()
  contentHash?: string;

  @ApiPropertyOptional()
  cleanupError?: string;

  @ApiPropertyOptional({ type: FileOperationDto })
  fileOperation?: FileOperationDto;

  @ApiProperty({
    enum: ['pending', 'ready', 'unavailable', 'cleanup_pending', 'removed'],
  })
  storageStatus!: string;

  @ApiProperty({ enum: ['quarantine', 'approved'] })
  validationStatus!: 'quarantine' | 'approved';

  @ApiProperty({ enum: ['restricted', 'public', 'removed'] })
  visibility!: 'restricted' | 'public' | 'removed';

  @ApiProperty({ type: [ValidationIssueDto] })
  validationIssues!: ValidationIssueDto[];

  @ApiProperty({ type: Date })
  createdAt!: Date;

  @ApiProperty({ type: Date })
  updatedAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  deletedAt!: Date | null;

  @ApiPropertyOptional({ type: Date })
  validatedAt?: Date;

  @ApiPropertyOptional({ type: ReviewDto })
  review?: ReviewDto;

  @ApiPropertyOptional()
  wasApproved?: boolean;

  @ApiProperty({ type: DoiValidationDto })
  doiValidation!: DoiValidationDto;

  @ApiProperty({ type: ExtractionDto })
  extraction!: ExtractionDto;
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
