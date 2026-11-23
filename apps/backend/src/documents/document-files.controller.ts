import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Header,
  Res,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ObjectId } from 'mongodb';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { PDF_UPLOAD_LIMIT } from '../storage/storage.service.js';
import { DocumentFilesService } from './document-files.service.js';
import { DocumentResponseDto } from './dto/document-response.dto.js';
import { toDocumentResponse } from './dto/to-document-response.js';

@ApiTags('documents')
@Controller('documents')
export class DocumentFilesController {
  constructor(private readonly files: DocumentFilesService) {}

  @Post(':id/file')
  @ApiCreatedResponse({ type: DocumentResponseDto })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: PDF_UPLOAD_LIMIT, files: 1, fields: 0 },
    }),
  )
  async upload(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @UploadedFile() file?: { originalname: string; buffer: Buffer },
  ) {
    if (!file?.buffer.length)
      throw new BadRequestException('Envie um PDF no campo file');
    return toDocumentResponse(
      await this.files.upload(id, file.originalname, file.buffer),
    );
  }

  @Get(':id/file')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Header('X-Content-Type-Options', 'nosniff')
  async download(
    @Param('id', ParseObjectIdPipe) id: ObjectId,
    @Res({ passthrough: true }) response: Response,
    @Query('download') download?: string,
  ) {
    const { file, stream } = await this.files.download(id);
    const filename = encodeURIComponent(file.filename).replace(
      /['()]/g,
      (character) => `%${character.charCodeAt(0).toString(16)}`,
    );
    return new StreamableFile(stream, {
      type: 'application/pdf',
      disposition: `${download === '1' ? 'attachment' : 'inline'}; filename="documento.pdf"; filename*=UTF-8''${filename}`,
      length: file.length,
    }).setErrorHandler(() => {
      if (response.destroyed) return;
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.removeHeader('Content-Length');
      response.removeHeader('Content-Disposition');
      response.status(503).json({
        statusCode: 503,
        message: 'O PDF associado está indisponível',
      });
    });
  }

  @Delete(':id')
  @HttpCode(204)
  delete(@Param('id', ParseObjectIdPipe) id: ObjectId) {
    return this.files.delete(id);
  }

  @Get(':id/history')
  @ApiOkResponse({ type: DocumentResponseDto })
  async history(@Param('id', ParseObjectIdPipe) id: ObjectId) {
    return toDocumentResponse(await this.files.history(id));
  }

  @Post(':id/file/recovery')
  @HttpCode(202)
  retry(@Param('id', ParseObjectIdPipe) id: ObjectId) {
    return this.files.retry(id);
  }

  @Post(':id/extraction')
  @HttpCode(202)
  retryExtraction(@Param('id', ParseObjectIdPipe) id: ObjectId) {
    return this.files.retryExtraction(id);
  }
}
