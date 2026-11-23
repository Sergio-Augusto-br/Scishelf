import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { join } from 'node:path';
import { environmentValidationSchema } from './config/environment.validation.js';
import { DatabaseModule } from './database/database.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { HealthModule } from './health/health.module.js';
import { FoldersModule } from './folders/folders.module.js';
import { SearchModule } from './search/search.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [
        join(process.cwd(), '.env'),
        join(process.cwd(), '../../.env'),
      ],
      isGlobal: true,
      validationSchema: environmentValidationSchema,
    }),
    DatabaseModule,
    DocumentsModule,
    HealthModule,
    FoldersModule,
    SearchModule,
  ],
})
export class AppModule {}
