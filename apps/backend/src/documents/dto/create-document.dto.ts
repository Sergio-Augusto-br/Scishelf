import { Type } from 'class-transformer';
import {
  IsArray,
  IsDefined,
  IsEnum,
  IsInt,
  IsObject,
  ArrayMaxSize,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DocumentType } from '../domain/scientific-document.js';
import { AuthorReferenceDto } from './author-reference.dto.js';
import { DocumentMetadataDto } from './document-metadata.dto.js';

export class CreateDocumentDto {
  @ApiProperty({ enum: DocumentType })
  @IsEnum(DocumentType)
  documentType!: DocumentType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1_000)
  title?: string;

  @ApiProperty({ type: [AuthorReferenceDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AuthorReferenceDto)
  authors!: AuthorReferenceDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  @Max(9999)
  year?: number;

  @ApiProperty({ type: DocumentMetadataDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => DocumentMetadataDto)
  metadata!: DocumentMetadataDto;
}
