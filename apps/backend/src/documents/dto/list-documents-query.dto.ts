import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { DocumentType } from '../domain/scientific-document.js';

export class ListDocumentsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, maximum: 100, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ enum: DocumentType })
  @IsOptional()
  @IsEnum(DocumentType)
  documentType?: DocumentType;

  @ApiPropertyOptional({ description: 'Texto em título ou palavras-chave.' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  authorId?: string;

  @ApiPropertyOptional({ minimum: 1000, maximum: 9999 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  @Max(9999)
  year?: number;

  @BibliographicText()
  doi?: string;

  @BibliographicText()
  journal?: string;

  @BibliographicText()
  conference?: string;

  @BibliographicText()
  institution?: string;

  @BibliographicText()
  program?: string;

  @BibliographicText()
  course?: string;

  @BibliographicText()
  organization?: string;

  @BibliographicText()
  reportNumber?: string;

  @BibliographicText()
  version?: string;
}

export const searchableMetadata = [
  'journal',
  'conference',
  'institution',
  'program',
  'course',
  'organization',
  'reportNumber',
  'version',
] as const;

function BibliographicText(): PropertyDecorator {
  return (target, key) => {
    ApiPropertyOptional({ maxLength: 500 })(target, key);
    IsOptional()(target, key);
    IsString()(target, key);
    MaxLength(500)(target, key);
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    )(target, key);
  };
}
