
import type { RequestHandler } from "express";
import { logger } from "../utils/logger.js";

export const notFoundHandler: RequestHandler = (req, res) => {
  const requestId = res.locals.requestId as string | undefined;

  logger.warn("route_not_found", {
    requestId: requestId ?? null,
    method: req.method,
    path: req.path,
    statusCode: 404,
  });

  res.status(404).json({
    success: false,
    message: "Requested API route was not found",
    requestId: requestId ?? null,
  });
};
