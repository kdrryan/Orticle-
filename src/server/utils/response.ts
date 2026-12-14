import type { Response } from 'express';
import type { ZodError } from 'zod';

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T | null;
  error: ApiError | null;
}

export function ok<T>(res: Response, data: T, status = 200): void {
  const payload: ApiResponse<T> = {
    success: true,
    data,
    error: null,
  };
  res.status(status).json(payload);
}

export function fail(
  res: Response,
  code: string,
  message: string,
  status = 400,
  details?: unknown,
): void {
  const payload: ApiResponse<null> = {
    success: false,
    data: null,
    error: details !== undefined ? { code, message, details } : { code, message },
  };
  res.status(status).json(payload);
}

export function failValidation(res: Response, err: ZodError): void {
  const firstIssue = err.issues[0];
  const message = firstIssue?.message || 'Data masukan tidak valid.';
  fail(res, 'VALIDATION_ERROR', message, 400, err.issues);
}
