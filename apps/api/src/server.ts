import { setDefaultResultOrder } from "dns";
setDefaultResultOrder("ipv4first");

import "dotenv/config";
import type { Server } from "http";
import app from "./app";
import { connectDB, disconnectDB } from "./config/db";
import { logger } from "./utils/logger";

const PORT = process.env.PORT || 5000;
const SHUTDOWN_TIMEOUT_MS = 10_000;

function validateRequiredEnv() {
  const required = ["MONGO_URI", "JWT_SECRET"] as const;
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`
    );
  }
}

let server: Server | null = null;
let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info({ signal }, "Graceful shutdown initiated");

  const forceTimer = setTimeout(() => {
    logger.error("Graceful shutdown timed out; forcing exit");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceTimer.unref();

  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((err) => (err ? reject(err) : resolve()));
      });
      logger.info("HTTP server closed");
    }
    await disconnectDB();
    clearTimeout(forceTimer);
    logger.info("Graceful shutdown complete");
    process.exit(0);
  } catch (error) {
    logger.error({ err: error }, "Error during graceful shutdown");
    clearTimeout(forceTimer);
    process.exit(1);
  }
}

async function startServer() {
  validateRequiredEnv();
  await connectDB();

  server = app.listen(PORT, () => {
    logger.info({ port: PORT }, `CodeScry API running on http://localhost:${PORT}`);
  });

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

startServer().catch((error) => {
  logger.fatal({ err: error }, "Failed to start CodeScry API");
  process.exit(1);
});
