import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsObject,
  ArrayMaxSize,
  IsOptional,
  IsIn,
  ArrayUnique,
  ValidateIf,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { AuthorReferenceDto } from './author-reference.dto.js';
import { documentMetadataKeys } from '../domain/scientific-document.js';
import { DocumentMetadataDto } from './document-metadata.dto.js';

export class UpdateDocumentMetadataDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1_000)
  title?: string | null;

  @ApiPropertyOptional({ type: [AuthorReferenceDto] })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AuthorReferenceDto)
  authors?: AuthorReferenceDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  @Max(9999)
  year?: number | null;

  @ApiPropertyOptional({ type: DocumentMetadataDto })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => DocumentMetadataDto)
  metadata?: DocumentMetadataDto;
  @ApiPropertyOptional({ enum: documentMetadataKeys, isArray: true })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsIn(documentMetadataKeys, { each: true })
  clearMetadata?: (typeof documentMetadataKeys)[number][];

  @ApiPropertyOptional({ minimum: 0 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  revision?: number;
}
