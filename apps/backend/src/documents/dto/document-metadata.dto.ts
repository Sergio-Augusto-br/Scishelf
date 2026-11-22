import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Degree } from '../domain/scientific-document.js';

class AdvisorMetadataDto {
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class DocumentMetadataDto {
  @ApiPropertyOptional({ example: '10.1000/example' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  doi?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  journal?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  issn?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  volume?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  issue?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  pages?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  conference?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  proceedings?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  isbn?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  location?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  institution?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  program?: string;

  @IsOptional()
  @IsEnum(Degree)
  degree?: Degree;

  @IsOptional()
  @ValidateNested()
  @Type(() => AdvisorMetadataDto)
  advisor?: AdvisorMetadataDto;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  course?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  organization?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  reportNumber?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  version?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  laboratory?: string;

  @ApiPropertyOptional({ example: '2026-11-11' })
  @IsOptional()
  @IsString()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  protocolDate?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  institutionalId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  protocolId?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  equipment?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  variables?: string[];
}
