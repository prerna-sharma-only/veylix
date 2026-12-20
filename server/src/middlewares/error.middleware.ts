import type { ErrorRequestHandler } from "express";

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export const errorHandler: ErrorRequestHandler = (error: HttpError, req, res, _next) => {
  const statusCode = error.statusCode ?? error.status ?? 500;
  const isClientError = statusCode >= 400 && statusCode < 500;
  const isMalformedJson = error.type === "entity.parse.failed";
  const safeStatus = isMalformedJson ? 400 : isClientError ? statusCode : 500;
  const message = isMalformedJson
    ? "Request body contains invalid JSON"
    : isClientError
      ? error.message
      : "Internal server error";

  if (safeStatus >= 500) {
    console.error("Unhandled API error:", {
      method: req.method,
      path: req.path,
      error: error.message,
      stack: error.stack,
    });
  }

  res.status(safeStatus).json({
    success: false,
    message,
  });
};
