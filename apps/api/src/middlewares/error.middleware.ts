import type { NextFunction, Request, Response } from "express";
import { logger } from "../utils/logger";

type HttpError = Error & {
  status?: number;
  statusCode?: number;
  type?: string;
  body?: unknown;
};

export function errorMiddleware(
  error: HttpError,
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.headersSent) {
    return next(error);
  }

  const status = error.status ?? error.statusCode;

  // Malformed JSON body (body-parser / express.json)
  if (
    error.type === "entity.parse.failed" ||
    (error instanceof SyntaxError && status === 400 && "body" in error)
  ) {
    logger.warn({ path: req.originalUrl, method: req.method }, "Malformed JSON request body");
    return res.status(400).json({
      success: false,
      message: "Invalid JSON payload",
    });
  }

  // Oversized request payload
  if (error.type === "entity.too.large" || status === 413) {
    logger.warn({ path: req.originalUrl, method: req.method }, "Request payload too large");
    return res.status(413).json({
      success: false,
      message: "Request payload too large",
    });
  }

  // Rejected CORS origin
  if (error.message && error.message.includes("not allowed by CORS")) {
    logger.warn({ origin: req.headers.origin, path: req.originalUrl }, "CORS origin rejected");
    return res.status(403).json({
      success: false,
      message: "Origin not allowed by CORS",
    });
  }

  logger.error(
    { err: error, path: req.originalUrl, method: req.method },
    "Unhandled API error"
  );

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
}
