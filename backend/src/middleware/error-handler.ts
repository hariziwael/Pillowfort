import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';
import { ErrorCode } from '../types';

export interface AppError extends Error {
  statusCode?: number;
  code?: ErrorCode;
  isOperational?: boolean;
}

export class OperationalError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly isOperational = true;

  constructor(code: ErrorCode, message: string, statusCode = 400) {
    super(message);
    this.name = 'OperationalError';
    this.code = code;
    this.statusCode = statusCode;

    // Maintains proper stack trace in V8 environments
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, OperationalError);
    }
  }
}

// Async wrapper to catch rejected promises in Express routes
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// Check if error is operational (expected) vs programming error
function isOperationalError(error: unknown): error is OperationalError {
  return error instanceof OperationalError;
}

// Normalize any error into AppError
function normalizeError(error: unknown): AppError {
  if (isOperationalError(error)) {
    return error;
  }

  // Handle known Express/Node errors
  if (error instanceof SyntaxError && 'status' in error) {
    // JSON parse error
    return new OperationalError(
      ErrorCode.InvalidRoomCode,
      'Invalid JSON payload',
      400
    );
  }

  // Unknown error - treat as internal server error
  const appError = new Error('Internal server error') as AppError;
  appError.statusCode = 500;
  appError.code = ErrorCode.RoomNotFound;
  appError.isOperational = false;
  return appError;
}

// Centralized error handler middleware
export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const error = normalizeError(err);
  const isProduction = process.env.NODE_ENV === 'production';

  // Log error with context
  const logLevel = error.isOperational ? 'warn' : 'error';
  const logData = {
    err: error,
    method: req.method,
    path: req.path,
    ip: req.ip,
    userAgent: req.get('user-agent'),
    statusCode: error.statusCode || 500,
  };

  if (error.isOperational) {
    logger.warn(logData, 'Operational error');
  } else {
    logger.error(logData, 'Unexpected error');
  }

  // Build response
  interface ErrorResponseBody {
    success: false;
    error: {
      code: string;
      message: string;
    };
    timestamp: Date;
    stack?: string;
  }

  const response: ErrorResponseBody = {
    success: false,
    error: {
      code: error.code || 'INTERNAL_ERROR',
      message: error.message || (isProduction ? 'Internal server error' : err.message),
    },
    timestamp: new Date(),
  };

  // Only include stack trace in development
  if (!isProduction) {
    response.stack = err.stack;
  }

  // In production, sanitize error messages for non-operational errors
  if (isProduction && !error.isOperational) {
    response.error.message = 'Internal server error';
    response.error.code = 'INTERNAL_ERROR';
  }

  res.status(error.statusCode || 500).json(response);
}

// 404 handler for unknown routes
export function notFoundHandler(req: Request, res: Response): void {
  logger.warn(
    { method: req.method, path: req.path, ip: req.ip },
    'Route not found'
  );

  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} not found`,
    },
    timestamp: new Date(),
  });
}