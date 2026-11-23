import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { MongoOperationTimeoutError, MongoServerError } from 'mongodb';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const timedOut =
      exception instanceof MongoOperationTimeoutError ||
      (exception instanceof MongoServerError && exception.code === 50);
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : timedOut
          ? HttpStatus.GATEWAY_TIMEOUT
          : HttpStatus.INTERNAL_SERVER_ERROR;

    if (!(exception instanceof HttpException) && !timedOut) {
      this.logger.error(
        `Erro inesperado em ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    const publicResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : timedOut
          ? 'A consulta excedeu o tempo limite. Refine os filtros e tente novamente.'
          : 'Erro interno do servidor';
    const body =
      typeof publicResponse === 'string'
        ? { message: publicResponse }
        : publicResponse;

    response.status(status).json({
      statusCode: status,
      ...body,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
