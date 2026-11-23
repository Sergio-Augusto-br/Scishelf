import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ObjectId } from 'mongodb';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { PaginatedDocumentsResponseDto } from '../documents/dto/document-response.dto.js';
import { ListDocumentsQueryDto } from '../documents/dto/list-documents-query.dto.js';
import { toDocumentResponse } from '../documents/dto/to-document-response.js';
import { DocumentsRepository } from '../documents/documents.repository.js';
import { AuthorNetworkQueryDto, HistoricalQueryDto } from './search.dto.js';
import { CitationNetwork, SearchService } from './search.service.js';

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(
    private readonly search: SearchService,
    private readonly documents: DocumentsRepository,
  ) {}

  @Get('documents')
  @ApiOkResponse({ type: PaginatedDocumentsResponseDto })
  async catalog(@Query() query: ListDocumentsQueryDto) {
    const result = await this.documents.findCatalog({ ...query, limit: 20 });
    return {
      items: result.items.map(toDocumentResponse),
      total: result.total,
      page: query.page,
      limit: 20,
    };
  }

  @Get('documents/:id/cited-by')
  citingDocument(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Query() query: HistoricalQueryDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return whileClientConnected(response, async (signal) =>
      publicNetwork(
        await this.search.citingDocument(id, query.historical, signal),
      ),
    );
  }

  @Get('authors/:id/cited-by')
  citingAuthor(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Query() query: AuthorNetworkQueryDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return whileClientConnected(response, async (signal) =>
      publicNetwork(
        await this.search.citingAuthor(
          id,
          query.historical,
          query.depth,
          signal,
        ),
      ),
    );
  }

  @Get('authors/:id/coauthors')
  coauthors(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Res({ passthrough: true }) response: Response,
  ) {
    return whileClientConnected(response, (signal) =>
      this.search.coauthors(id, signal),
    );
  }
}

function publicNetwork(
  result: CitationNetwork,
): Omit<CitationNetwork, 'examinedEdges'> {
  const { nodes, edges, terminals, truncated, reason, lastCompletedDepth } =
    result;
  return { nodes, edges, terminals, truncated, reason, lastCompletedDepth };
}

async function whileClientConnected<T>(
  response: Response,
  query: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const disconnect = () => controller.abort();
  response.once('close', disconnect);
  try {
    return await query(controller.signal);
  } finally {
    response.removeListener('close', disconnect);
  }
}
