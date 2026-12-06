import "dotenv/config";
import app from "./app.js";
import { env } from "./src/config/env.js";
import { connectDatabase, disconnectDatabase } from "./src/config/database.js";
import { connectRedis, disconnectRedis } from "./src/config/redis.js";
import { verifyCloudinaryConnection } from "./src/config/cloudinary.js";
import { initializeQdrant } from "./src/config/qdrant.js";
import logger from "./src/lib/logger.js";

let server;
let inProcessWorker = null;

async function start() {
  await connectDatabase();
  await connectRedis();
  await verifyCloudinaryConnection();
  await initializeQdrant();

  if (env.RUN_WORKER_IN_PROCESS === "true") {
    // Loaded lazily so the API alone doesn't pull in the ML libraries.
    inProcessWorker = await import("./src/workers/worker.js");
    // Don't block the HTTP port on model loading (hosts kill services that
    // don't bind their port quickly).
    inProcessWorker.startWorker().catch((err) => {
      logger.error("In-process worker failed to start", { error: err.message, stack: err.stack });
    });
  }

  server = app.listen(env.PORT, () => {
    logger.info(`Server started`, {
      port: env.PORT,
      env: env.NODE_ENV,
    });
  });
}

async function shutdown(signal) {
  logger.info(`Received ${signal}, starting graceful shutdown`);

  server?.close(async () => {
    try {
      await inProcessWorker?.stopWorker();
      await disconnectDatabase();
      await disconnectRedis();
      logger.info("Graceful shutdown complete");
      process.exit(0);
    } catch (err) {
      logger.error("Error during shutdown", { error: err.message });
      process.exit(1);
    }
  });

  setTimeout(() => {
    logger.error("Shutdown timeout exceeded, forcing exit");
    process.exit(1);
  }, 10_000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGUSR2", () => shutdown("SIGUSR2")); 

process.on("uncaughtException", (err) => {
  logger.error("Uncaught exception", { error: err.message, stack: err.stack });
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled rejection", { reason: String(reason) });
  process.exit(1);
});

start().catch((err) => {
  logger.error("Failed to start server", { error: err.message, stack: err.stack });
  process.exit(1);
});
