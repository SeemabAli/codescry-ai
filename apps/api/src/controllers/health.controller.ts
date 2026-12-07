import type { Request, Response } from "express";
import mongoose from "mongoose";

const dbStatusMap: Record<number, string> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

export function healthCheckController(_req: Request, res: Response) {
  const dbState = mongoose.connection.readyState;
  const isConnected = dbState === 1;

  return res.status(isConnected ? 200 : 503).json({
    success: isConnected,
    status: isConnected ? "healthy" : "degraded",
    message: isConnected
      ? "CodeScry API is running"
      : "CodeScry API is degraded: database disconnected",
    timestamp: new Date().toISOString(),
    database: {
      status: dbStatusMap[dbState] || "unknown",
      readyState: dbState,
    },
  });
}
