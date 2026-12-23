import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const CLIENT_ALERT_DEDUPE_MS = 30_000;
const recentAlerts = new Map<string, number>();

export function dispatchDiscordAlert(payload: {
  statusCode: number;
  severity: 'critical' | 'error' | 'warning';
  method: string;
  url: string;
  message: string;
  stack?: string;
}): void {
  const logUrl = process.env.LOGGER_API_URL?.trim();
  const channelId = process.env.LOGGER_CHANNEL_ID?.trim();
  if (!logUrl || !channelId) return;

  if (payload.statusCode < 500) {
    const key = `${payload.statusCode}:${payload.method}:${payload.url}`;
    const now = Date.now();
    const last = recentAlerts.get(key);
    if (last && now - last < CLIENT_ALERT_DEDUPE_MS) return;
    recentAlerts.set(key, now);
    if (recentAlerts.size > 500) {
      for (const [k, ts] of recentAlerts) {
        if (now - ts >= CLIENT_ALERT_DEDUPE_MS) recentAlerts.delete(k);
      }
    }
  }

  const token = process.env.LOGGER_API_TOKEN?.trim();
  const summary = [
    `[${payload.statusCode}] ${payload.method} ${payload.url}`,
    `Message: ${payload.message}`,
    payload.stack ? `Stack: ${payload.stack.split('\n').slice(0, 4).join(' | ')}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  void fetch(logUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      channelIds: [channelId],
      type: payload.severity,
      timestamp: new Date().toISOString(),
      service: 'whatsapp-notification-api',
      message: summary,
    }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse = isHttp ? exception.getResponse() : null;
    const nodeEnv = process.env.NODE_ENV || 'development';

    const rawMessage =
      (exceptionResponse &&
        typeof exceptionResponse === 'object' &&
        'message' in exceptionResponse &&
        (exceptionResponse as { message?: unknown }).message) ||
      (isHttp
        ? exception.message
        : exception instanceof Error
          ? exception.message
          : 'Internal server error') ||
      'Internal server error';

    const clientMessage =
      status >= HttpStatus.INTERNAL_SERVER_ERROR && nodeEnv === 'production'
        ? 'Internal server error'
        : rawMessage;

    const method = request?.method ?? 'UNKNOWN';
    const url = request?.originalUrl || request?.url || 'unknown';
    const formatted = Array.isArray(rawMessage)
      ? rawMessage.join('; ')
      : typeof rawMessage === 'string'
        ? rawMessage
        : JSON.stringify(rawMessage);

    const isValidationNoise =
      status === HttpStatus.BAD_REQUEST &&
      Boolean(
        exceptionResponse &&
        typeof exceptionResponse === 'object' &&
        'message' in exceptionResponse &&
        Array.isArray((exceptionResponse as { message?: unknown }).message),
      );

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(`[${status}] ${method} ${url} | ${formatted}`, stack);
      dispatchDiscordAlert({
        statusCode: status,
        severity: 'critical',
        method,
        url,
        message: formatted,
        stack,
      });
    } else if (status >= HttpStatus.BAD_REQUEST) {
      this.logger.warn(`[${status}] ${method} ${url} | ${formatted}`);
      if (!isValidationNoise) {
        dispatchDiscordAlert({
          statusCode: status,
          severity:
            status === HttpStatus.FORBIDDEN || status === HttpStatus.CONFLICT ? 'error' : 'warning',
          method,
          url,
          message: formatted,
        });
      }
    }

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: url,
      message: clientMessage,
    });
  }
}
