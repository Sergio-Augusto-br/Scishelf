import { DocumentResponseDto } from '../../documents/dto/document-response.dto.js';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class FolderResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class FolderPageResponseDto {
  @ApiProperty({ type: [FolderResponseDto] })
  items!: FolderResponseDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;
}

class FolderDocumentDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ type: Date })
  addedAt!: Date;

  @ApiProperty({ type: DocumentResponseDto })
  document!: DocumentResponseDto;
}

export class FolderDocumentsResponseDto {
  @ApiProperty({ type: [FolderDocumentDto] })
  items!: FolderDocumentDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;
}
