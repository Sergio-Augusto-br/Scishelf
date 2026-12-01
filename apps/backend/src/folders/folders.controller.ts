import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ObjectId } from 'mongodb';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { toDocumentResponse } from '../documents/dto/to-document-response.js';
import { FolderDocumentsQueryDto } from './dto/folder-documents-query.dto.js';
import { Folder } from './domain/folder.js';
import { CreateFolderDto } from './dto/create-folder.dto.js';
import {
  FolderDocumentsResponseDto,
  FolderPageResponseDto,
  FolderResponseDto,
} from './dto/folder-response.dto.js';
import { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';
import { FoldersService } from './folders.service.js';

@ApiTags('folders')
@Controller('folders')
export class FoldersController {
  constructor(private readonly foldersService: FoldersService) {}

  @Post()
  @ApiCreatedResponse({ type: FolderResponseDto })
  async create(@Body() dto: CreateFolderDto): Promise<FolderResponseDto> {
    return toResponse(await this.foldersService.create(dto));
  }

  @Get()
  @ApiOkResponse({ type: FolderPageResponseDto })
  async findPage(
    @Query() query: ListFoldersQueryDto,
  ): Promise<FolderPageResponseDto> {
    const result = await this.foldersService.findPage(query);
    return {
      items: result.items.map(toResponse),
      page: query.page,
      limit: query.limit,
      total: result.total,
    };
  }
  @Get(':id')
  @ApiOkResponse({ type: FolderResponseDto })
  async findById(@Param('id', ParseObjectIdPipe) id: ObjectId) {
    return toResponse(await this.foldersService.findById(id));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Exclui o repositório e seus vínculos, preservando documentos e PDFs',
  })
  @ApiNoContentResponse({ description: 'Repositório excluído.' })
  delete(@Param('id', ParseObjectIdPipe) id: ObjectId) {
    return this.foldersService.delete(id);
  }

  @Get(':id/documents')
  @ApiOkResponse({ type: FolderDocumentsResponseDto })
  async findDocuments(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Query() query: FolderDocumentsQueryDto,
  ) {
    const { items, total } = await this.foldersService.findDocuments(id, query);
    return {
      items: items.map(({ _id, addedAt, document }) => ({
        id: _id.toHexString(),
        addedAt,
        document: toDocumentResponse(document),
      })),
      page: query.page,
      limit: 20,
      total,
    };
  }

  @Put(':id/documents/:documentId')
  @HttpCode(204)
  link(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
  ) {
    return this.foldersService.linkDocument(id, documentId);
  }

  @Delete(':id/documents/:documentId')
  @HttpCode(204)
  unlink(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
  ) {
    return this.foldersService.unlinkDocument(id, documentId);
  }
}

function toResponse(folder: Folder): FolderResponseDto {
  const { _id, ...fields } = folder;
  return { id: _id.toHexString(), ...fields };
}
