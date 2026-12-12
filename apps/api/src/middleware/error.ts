import type { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { ApiError } from '../utils/errors';
import { logger } from '../logger';

export function notFound(_req: Request, _res: Response, next: NextFunction) {
  next(new ApiError(404, 'Not found', 'not_found'));
}
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: { code: 'validation', message: 'Invalid input', details: err.flatten().fieldErrors } });
  }
  if (err instanceof MulterError) {
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooBig ? 413 : 400).json({ error: { code: tooBig ? 'file_too_large' : 'upload_error', message: tooBig ? 'That file is larger than the upload limit' : 'Upload failed. Send a single audio file in the "audio" field' } });
  }
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({ error: { code: 'internal', message: 'Something went wrong on our side' } });
}
