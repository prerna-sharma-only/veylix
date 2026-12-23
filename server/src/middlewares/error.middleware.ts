
import type { ErrorRequestHandler } from "express";
import { logger } from "../utils/logger.js";

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export const errorHandler: ErrorRequestHandler = (
  error: HttpError,
  req,
  res,
  _next,
) => {
  const isMalformedJson = error.type === "entity.parse.failed";

  const originalStatus = error.statusCode ?? error.status ?? 500;

  const isClientError =
    originalStatus >= 400 && originalStatus < 500;

  const safeStatus = isMalformedJson
    ? 400
    : isClientError
      ? originalStatus
      : 500;

  const message = isMalformedJson
    ? "Request body contains invalid JSON"
    : isClientError
      ? error.message
      : "Internal server error";

  const requestId = res.locals.requestId as string | undefined;

  const context = {
    requestId: requestId ?? null,
    method: req.method,
    path: req.path,
    statusCode: safeStatus,
    errorName: error.name,
    errorMessage: error.message,
  };

  if (safeStatus >= 500) {
    logger.error("api_request_failed", {
      ...context,
      stack: error.stack,
    });
  } else {
    logger.warn("api_client_error", context);
  }

  res.status(safeStatus).json({
    success: false,
    message,
    requestId: requestId ?? null,
  });
};
