import type { NextFunction, Request, RequestHandler, Response } from 'express';
export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'error') { super(message); }
}
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next); };
