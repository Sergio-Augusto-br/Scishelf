import {
  Body,
  HttpCode,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ObjectId } from 'mongodb';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { ApproveDocumentDto } from './dto/approve-document.dto.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import {
  CreateDocumentResponseDto,
  DocumentResponseDto,
  PaginatedDocumentsResponseDto,
} from './dto/document-response.dto.js';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto.js';
import { UpdateDocumentMetadataDto } from './dto/update-document-metadata.dto.js';
import { toDocumentResponse } from './dto/to-document-response.js';
import { DocumentPage } from './documents.repository.js';
import { DocumentsService } from './documents.service.js';

@ApiTags('documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  @ApiCreatedResponse({ type: CreateDocumentResponseDto })
  @ApiConflictResponse({
    description: 'DOI já reservado por outra identidade.',
  })
  async create(
    @Body() dto: CreateDocumentDto,
  ): Promise<CreateDocumentResponseDto> {
    const document = await this.documentsService.create(dto);
    return {
      id: document._id.toHexString(),
      validationStatus: 'quarantine',
      visibility: 'restricted',
      validationIssues: document.validationIssues,
    };
  }

  @Get()
  @ApiOkResponse({ type: PaginatedDocumentsResponseDto })
  async findCatalog(
    @Query() query: ListDocumentsQueryDto,
  ): Promise<ReturnType<typeof toPageResponse>> {
    return toPageResponse(
      await this.documentsService.findCatalog(query),
      query,
    );
  }

  @Get('quarantine')
  @ApiOkResponse({ type: PaginatedDocumentsResponseDto })
  async findQuarantine(
    @Query() query: ListDocumentsQueryDto,
  ): Promise<ReturnType<typeof toPageResponse>> {
    return toPageResponse(
      await this.documentsService.findQuarantine(query),
      query,
    );
  }

  @Get(':id')
  @ApiOkResponse({ type: DocumentResponseDto })
  async findById(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
  ): Promise<ReturnType<typeof toDocumentResponse>> {
    return toDocumentResponse(await this.documentsService.findById(id));
  }

  @Post(':id/approval')
  @HttpCode(200)
  @ApiOkResponse({ type: DocumentResponseDto })
  @ApiConflictResponse({
    description: 'Revisão desatualizada ou critérios de aprovação pendentes.',
  })
  async approve(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Body() dto: ApproveDocumentDto,
  ) {
    return toDocumentResponse(await this.documentsService.approve(id, dto));
  }

  @Patch(':id/metadata')
  @ApiOkResponse({ type: DocumentResponseDto })
  async updateMetadata(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Body() dto: UpdateDocumentMetadataDto,
  ): Promise<ReturnType<typeof toDocumentResponse>> {
    return toDocumentResponse(
      await this.documentsService.updateMetadata(id, dto),
    );
  }
}

function toPageResponse(page: DocumentPage, query: ListDocumentsQueryDto) {
  return {
    items: page.items.map(toDocumentResponse),
    page: query.page,
    limit: query.limit,
    total: page.total,
  };
}
