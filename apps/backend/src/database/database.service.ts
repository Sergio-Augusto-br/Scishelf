import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientSession, Db, MongoClient } from 'mongodb';

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private readonly client: MongoClient;
  private readonly databaseName: string;
  private readonly logger = new Logger(DatabaseService.name);
  private database?: Db;

  constructor(configService: ConfigService) {
    this.databaseName = configService.getOrThrow<string>('MONGODB_DATABASE');
    this.client = new MongoClient(
      configService.getOrThrow<string>('MONGODB_URI'),
      {
        appName: 'SciShelf API',
        connectTimeoutMS: 5_000,
        serverSelectionTimeoutMS: 5_000,
      },
    );
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
      this.database = this.client.db(this.databaseName);
      await this.ping();
      this.logger.log('Conexão com MongoDB estabelecida');
    } catch (error: unknown) {
      await this.client.close().catch(() => undefined);
      this.logger.error('Falha ao estabelecer conexão com MongoDB');
      throw new Error('Não foi possível conectar ao MongoDB', { cause: error });
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
    this.logger.log('Conexão com MongoDB encerrada');
  }

  get db(): Db {
    if (!this.database) {
      throw new Error('MongoDB ainda não foi inicializado');
    }

    return this.database;
  }

  async ping(): Promise<void> {
    await this.db.command({ ping: 1 });
  }

  async withTransaction<T>(
    operation: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    return this.client.withSession((session) =>
      session.withTransaction(() => operation(session)),
    );
  }
}
