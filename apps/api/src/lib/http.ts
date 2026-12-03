import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import { logger } from '../config/logger';
import type { IUser } from '../modules/auth/model';
import type { AuthenticatedRequest } from '../middleware/auth';

export type JsonBody = Record<string, unknown>;

// Thrown by controllers to end a request with a specific status and body.
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: JsonBody
  ) {
    super(String(body.message ?? body.error ?? status));
  }
}

/**
 * Streams a stored file as a download. The filename is encoded for the header (any characters),
 * and a client that leaves early, or a read that fails, closes both streams instead of leaving
 * the file open. Once bytes have gone out an error can't become a JSON answer, so it ends here.
 */
export const sendDownload = async (res: Response, file: { filename: string; contentType: string; stream: Readable }): Promise<void> => {
  res.attachment(file.filename);
  res.setHeader('Content-Type', file.contentType);
  try {
    await pipeline(file.stream, res);
  } catch (err) {
    if (!res.headersSent) throw err;
    if ((err as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') logger.warn({ err: (err as Error).message }, 'download interrupted');
  }
};

/** A route parameter as one string (Express 5 types allow arrays, for wildcard segments). */
export const paramOf = (req: Request, name: string): string => {
  const v = req.params[name];
  return Array.isArray(v) ? v.join('/') : (v ?? '');
};

/** A request path for logs: no query, and link tokens (invites, report links) left out. */
export const logPath = (url: string): string => url.split('?')[0].replace(/^(\/api\/(?:invites|report-links)\/)[^/]+/, '$1:token');

type Fallback = { status: number; body: JsonBody } | ((err: Error) => { status: number; body: JsonBody });
type Controller = (req: AuthenticatedRequest, res: Response) => Promise<void>;

// Wraps a controller: HttpErrors become their response, anything else is logged and
// answered with the route's fallback (each v1 route has its own error body).
export const handle =
  (fallback: Fallback, controller: Controller): RequestHandler =>
  async (req, res) => {
    try {
      await controller(req, res);
    } catch (e) {
      if (e instanceof HttpError) {
        res.status(e.status).json(e.body);
        return;
      }
      const err = e instanceof Error ? e : new Error(String(e));
      logger.error({ err: err.message, path: logPath(req.originalUrl) }, 'request failed');
      const { status, body } = typeof fallback === 'function' ? fallback(err) : fallback;
      res.status(status).json(body);
    }
  };

export const parse = <S extends z.ZodTypeAny>(schema: S, data: unknown, status: number, body: JsonBody): z.infer<S> => {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(status, body);
  return result.data;
};

// requireUser runs before every controller that calls this, so the 401 is a safety net.
export const currentUser = (req: AuthenticatedRequest): IUser => {
  if (!req.user) throw new HttpError(401, { error: 'Unauthorized' });
  return req.user;
};

export const userIdOf = (req: AuthenticatedRequest): string => String(currentUser(req)._id);

/** Parses a v2 request body: zod errors become 400 with each field's message in details.issues. */
export const parseBody = <S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> => {
  const r = schema.safeParse(data);
  if (!r.success)
    throw new HttpError(400, {
      error: {
        code: 400,
        message: r.error.issues[0]?.message ?? 'Invalid request',
        details: { issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
      },
    });
  return r.data;
};
