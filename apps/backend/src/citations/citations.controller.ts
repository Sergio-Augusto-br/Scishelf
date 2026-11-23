import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ObjectId } from 'mongodb';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { Citation, CitationCandidate } from './citation.js';
import {
  CitationDecisionDto,
  CitationQueryDto,
  CitationSnapshotDto,
  ResolveCitationDto,
} from './citations.dto.js';
import { CitationsService } from './citations.service.js';

@ApiTags('citations')
@Controller('documents/:documentId/citations')
export class CitationsController {
  constructor(private readonly service: CitationsService) {}

  @Get()
  async list(
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
    @Query() query: CitationQueryDto,
  ) {
    const result = await this.service.list(documentId, query.page);
    return {
      ...result,
      candidates: result.candidates.map(toCandidate),
      citations: result.citations.map(toCitation),
    };
  }

  @Post('candidates')
  async add(
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
    @Body() dto: CitationSnapshotDto,
  ) {
    return toCandidate(await this.service.addManual(documentId, dto));
  }

  @Patch('candidates/:id')
  async edit(
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Body() dto: CitationSnapshotDto,
  ) {
    return toCandidate(await this.service.edit(documentId, id, dto));
  }

  @Post('candidates/:id/confirmation')
  @HttpCode(200)
  async confirm(
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Body() dto: CitationDecisionDto,
  ) {
    return toCandidate(
      await this.service.decide(documentId, id, dto, 'confirmed'),
    );
  }

  @Post('candidates/:id/rejection')
  @HttpCode(200)
  async reject(
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Body() dto: CitationDecisionDto,
  ) {
    return toCandidate(
      await this.service.decide(documentId, id, dto, 'rejected'),
    );
  }

  @Get(':id/suggestions')
  suggestions(
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
    @Param('id', ParseObjectIdPipe) id: ObjectId,
  ) {
    return this.service.suggestions(documentId, id);
  }

  @Patch(':id/destination')
  async resolve(
    @Param('documentId', ParseObjectIdPipe) documentId: ObjectId,
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Body() dto: ResolveCitationDto,
  ) {
    return toCitation(await this.service.resolve(documentId, id, dto));
  }
}

function toCandidate({
  _id,
  citingDocumentId,
  citationId,
  ...fields
}: CitationCandidate) {
  return {
    ...fields,
    id: _id.toHexString(),
    citingDocumentId: citingDocumentId.toHexString(),
    citationId: citationId?.toHexString(),
  };
}

function toCitation({
  _id,
  citingDocumentId,
  citedDocumentId,
  ...fields
}: Citation) {
  return {
    ...fields,
    id: _id.toHexString(),
    citingDocumentId: citingDocumentId.toHexString(),
    citedDocumentId: citedDocumentId?.toHexString() ?? null,
  };
}
