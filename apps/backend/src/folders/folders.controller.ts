import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Folder } from './domain/folder.js';
import { CreateFolderDto } from './dto/create-folder.dto.js';
import {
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
}

function toResponse(folder: Folder): FolderResponseDto {
  const { _id, ...fields } = folder;
  return { id: _id.toHexString(), ...fields };
}
