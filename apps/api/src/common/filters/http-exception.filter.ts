import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import { captureServerException } from '../observability/sentry';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');
  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    const request = host.switchToHttp().getRequest();
    const candidate = exception as any;
    const status =
      typeof candidate?.getStatus === 'function'
        ? Number(candidate.getStatus())
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const response =
      typeof candidate?.getResponse === 'function'
        ? candidate.getResponse()
        : { message: 'Internal server error' };
    const body = typeof response === 'string' ? { message: response } : response;
    const requestId = request.requestId ?? null;
    const cleanPath = String(request.originalUrl ?? request.url ?? '/').split('?')[0];

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${cleanPath} [req:${requestId ?? 'none'}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      captureServerException(exception, {
        requestId: requestId ?? undefined,
        orgId: request.user?.organizationId ?? null,
        method: request.method,
        path: cleanPath,
        statusCode: status,
      });
    }

    res.status(status).json({
      statusCode: status,
      ...body,
      requestId,
      path: cleanPath,
      timestamp: new Date().toISOString(),
    });
  }
}
