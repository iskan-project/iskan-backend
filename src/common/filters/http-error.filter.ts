import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.adapterHost;
    const response = host.switchToHttp().getResponse<unknown>();
    const statusCode = error instanceof HttpException ? error.getStatus() : 500;
    let message: string | string[] = 'Internal server error';

    if (statusCode === 503) {
      message = 'Service unavailable';
    } else if (error instanceof HttpException && statusCode < 500) {
      const details = error.getResponse();
      message =
        typeof details === 'string'
          ? details
          : ((details as { message?: string | string[] }).message ??
            error.message);
    } else {
      this.logger.error(`Request failed with status ${statusCode}`);
    }

    httpAdapter.reply(response, { statusCode, message }, statusCode);
  }
}
