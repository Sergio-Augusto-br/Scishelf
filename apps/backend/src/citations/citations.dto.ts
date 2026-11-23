import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsDateString,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class CitationSnapshotDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  rawReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  doi?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  authors?: string[];
}

export class ResolveCitationDto {
  @IsMongoId()
  documentId!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  evidence!: string;
}

export class CitationQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
}

export class CitationDecisionDto {
  @Equals(true)
  reviewed!: true;

  @IsOptional()
  @IsDateString({ strict: true })
  updatedAt?: string;
}
