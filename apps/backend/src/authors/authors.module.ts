import { Module } from '@nestjs/common';
import { AuthorsRepository } from './authors.repository.js';
import { AuthorsService } from './authors.service.js';

@Module({
  exports: [AuthorsService],
  providers: [AuthorsRepository, AuthorsService],
})
export class AuthorsModule {}
