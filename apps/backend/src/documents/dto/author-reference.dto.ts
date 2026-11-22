import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { AuthorEntityType } from '../../authors/domain/author.js';

export class AuthorReferenceDto {
  @ApiPropertyOptional({ description: 'Identidade de um autor já cadastrado.' })
  @IsOptional()
  @IsMongoId()
  authorId?: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: AuthorEntityType })
  @IsEnum(AuthorEntityType)
  entityType!: AuthorEntityType;
}
