import { Module } from '@nestjs/common';
import { AuthorsController } from './authors.controller.js';
import { AuthorsRepository } from './authors.repository.js';
import { AuthorsService } from './authors.service.js';

@Module({
  controllers: [AuthorsController],
  exports: [AuthorsService],
  providers: [AuthorsRepository, AuthorsService],
})
export class AuthorsModule {}
