import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString, MaxLength, Matches, Min } from 'class-validator';
import { ObjectId } from 'mongodb';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { AuthorsService } from './authors.service.js';
import { Author } from './domain/author.js';

class AuthorQuery {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsString()
  @MaxLength(500)
  @Matches(/\S/)
  name!: string;
}

@ApiTags('authors')
@Controller('authors')
export class AuthorsController {
  constructor(private readonly authors: AuthorsService) {}

  @Get()
  async findByName(@Query() query: AuthorQuery) {
    const result = await this.authors.findByName(query.name, query.page);
    return { ...result, items: result.items.map(toResponse) };
  }

  @Get(':id')
  async findById(@Param('id', ParseObjectIdPipe) id: ObjectId) {
    const author = await this.authors.findById(id);
    if (!author) throw new NotFoundException('Autor não encontrado');
    return toResponse(author);
  }
}

function toResponse({ _id, canonicalName, entityType }: Author) {
  return { id: _id.toHexString(), canonicalName, entityType };
}
