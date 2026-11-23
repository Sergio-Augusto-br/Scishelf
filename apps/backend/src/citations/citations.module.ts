import { Module } from '@nestjs/common';
import { CitationsController } from './citations.controller.js';
import { CitationsRepository } from './citations.repository.js';
import { CitationsService } from './citations.service.js';

@Module({
  controllers: [CitationsController],
  providers: [CitationsRepository, CitationsService],
  exports: [CitationsRepository],
})
export class CitationsModule {}
