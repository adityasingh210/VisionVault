import "dotenv/config";
import { Worker } from "bullmq";
import { env } from "../config/env.js";
import { getRedis } from "../config/redis.js";
import {
  connectDatabase,
  disconnectDatabase,
} from "../config/database.js";
import {
  connectRedis,
  disconnectRedis,
} from "../config/redis.js";

import { processHashJob } from "./processors/hash.processor.js";
import { processEmbeddingJob } from "./processors/embedding.processor.js";
import { processOcrJob } from "./processors/ocr.processor.js";
import { processFaceJob } from "./processors/face.processor.js";
import { processCategoryJob } from "./processors/category.processor.js";

import { closeImageQueue } from "./queues/image.queue.js";
import { closeEmbeddingQueue } from "./queues/embedding.queue.js";
import { closeOcrQueue } from "./queues/ocr.queue.js";
import { closeFaceQueue } from "./queues/face.queue.js";
import { closeCategoryQueue } from "./queues/category.queue.js";
import { TEXT_EMBEDDING_QUEUE, closeTextEmbeddingQueue } from "./queues/text-embedding.queue.js";

import { loadClipModels, generateTextEmbedding } from "../ai/clip.service.js";
import { loadCategoryEmbeddings } from "../ai/category.service.js";
import { loadFaceModels } from "../ai/face.service.js";

import logger from "../lib/logger.js";
import { pathToFileURL } from "url";
import { terminateOcr } from "../ai/ocr.service.js";

import { processEventJob } from "./processors/event.processor.js";
import { closeEventQueue } from "./queues/event.queue.js";
import { seedCategories } from "./processors/category.processor.js";

let worker = null;
let textWorker = null;

async function processJob(job) {
  switch (job.name) {
    case "hash":
      return processHashJob(job);

    case "embedding":
      return processEmbeddingJob(job);

    case "ocr":
      return processOcrJob(job);

    case "face":
      return processFaceJob(job);

    case "category":
      return processCategoryJob(job);

    case "event":
      return processEventJob(job);

    default:
      throw new Error(`Unknown job type: ${job.name}`);
  }
}

/**
 * Loads the models and starts consuming the queue. Expects the database and
 * Redis to be connected already. Used by the standalone worker below and by
 * server.js when RUN_WORKER_IN_PROCESS=true.
 */
export async function startWorker() {
    if (process.env.REMOTE_TEXT_EMBEDDINGS === "true") {
      // The worker is what answers remote text-embedding jobs; with this set
      // it would send them to itself and wait forever.
      throw new Error("REMOTE_TEXT_EMBEDDINGS must not be set for the worker process");
    }
    await seedCategories();

    logger.info("Preloading AI models...");

    await Promise.all([
      loadClipModels().then(() => {
        logger.info("CLIP models ready");
      }),

      loadCategoryEmbeddings().then(() => {
        logger.info("Category embeddings ready");
      }),
    ]);

    try {
      await loadFaceModels();

      logger.info("Face models ready");
    } catch (err) {
      logger.error("Face models failed to load", {
        error: err?.message,
        stack: err?.stack,
      });
    }

    worker = new Worker("image-processing", processJob, {
      connection: getRedis(),
      concurrency: 1,
      lockDuration: 300000,
      stalledInterval: 60000,
      maxStalledCount: 1,
      limiter: {
        max: 10,
        duration: 1000,
      },
    });

    // Answers search-time text embedding requests from the API (see
    // queues/text-embedding.queue.js). Separate from image processing so a
    // long image job never delays a user's search.
    textWorker = new Worker(
      TEXT_EMBEDDING_QUEUE,
      (job) => generateTextEmbedding(String(job.data.text ?? "")),
      { connection: getRedis(), concurrency: 2 }
    );
    textWorker.on("failed", (job, err) => {
      logger.error({ error: err?.message }, "Text embedding job failed");
    });

    worker.on("active", (job) => {
      logger.debug("Job started", {
        jobId: job.id,
        jobName: job.name,
        imageId: job.data.imageId,
      });
    });

    worker.on("completed", (job) => {
      logger.info("Job completed", {
        jobId: job.id,
        jobName: job.name,
        imageId: job.data.imageId,
      });
    });

    worker.on("failed", (job, err) => {
      logger.error(
        {
          jobName: job?.name,
          imageId: job?.data?.imageId,
          error: err?.stack || err?.message,
        },
        "Job failed"
      );
    });

    worker.on("error", (err) => {
      logger.error("Worker error", {
        error: err?.stack || err?.message,
      });
    });

    getRedis().on("error", (err) => {
      logger.error("Redis connection error", {
        error: err?.stack || err?.message,
      });
    });

    worker.on("stalled", (jobId) => {
      logger.warn("Job stalled detected and handled", {
        jobId,
      });
    });

    logger.info("Worker started", {
      queue: "image-processing",
      concurrency: 1,
      env: env.NODE_ENV,
    });
    return worker;
}

export async function stopWorker() {
  if (worker) {
    await worker.close();
    worker = null;
  }
  if (textWorker) {
    await textWorker.close();
    textWorker = null;
  }
  await Promise.allSettled([
    closeTextEmbeddingQueue(),
    closeImageQueue(),
    closeEmbeddingQueue(),
    closeOcrQueue(),
    closeFaceQueue(),
    closeCategoryQueue(),
    closeEventQueue(),
    terminateOcr(),
  ]);
}

// Optional tiny HTTP endpoint for hosts that require the container to listen
// on a port (e.g. Hugging Face Spaces, Render web services).
function startHealthServer(port) {
  return import("http").then(({ createServer }) =>
    createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: worker ? "running" : "starting" }));
    }).listen(port, () => logger.info("Worker health endpoint listening", { port }))
  );
}

async function start() {
  try {
    if (process.env.WORKER_HEALTH_PORT) await startHealthServer(Number(process.env.WORKER_HEALTH_PORT));
    await connectDatabase();
    await connectRedis();
    await startWorker();
  } catch (err) {
    console.error("========== WORKER START FAILED ==========");
    console.error(err);
    console.error("MESSAGE:", err?.message);
    console.error("STACK:", err?.stack);

    logger.error("Worker start failed", {
      error: err?.stack || err?.message,
    });

    process.exit(1);
  }
}

async function shutdown(signal) {
  logger.info(
    `Worker received ${signal}, shutting down gracefully`
  );

  try {
    await stopWorker();

    await disconnectDatabase();
    await disconnectRedis();

    logger.info("Worker shutdown complete");

    process.exit(0);
  } catch (err) {
    logger.error("Worker shutdown error", {
      error: err?.message,
      stack: err?.stack,
    });

    process.exit(1);
  }
}

const isMain = import.meta.url === pathToFileURL(process.argv[1] ?? "").href;

if (isMain) {
  process.on("SIGTERM", () => {
    shutdown("SIGTERM");
  });

  process.on("SIGINT", () => {
    shutdown("SIGINT");
  });

  process.on("uncaughtException", (err) => {
    console.error("========== UNCAUGHT EXCEPTION ==========");
    console.error(err);
    console.error(err?.stack);

    logger.error("Worker uncaught exception", {
      error: err?.message,
      stack: err?.stack,
    });

    process.exit(1);
  });

  process.on("unhandledRejection", (reason) => {
    console.error("========== UNHANDLED REJECTION ==========");
    console.error(reason);

    logger.error("Worker unhandled rejection", {
      reason,
    });
  });

  start().catch((err) => {
    console.error("========== WORKER START FAILED ==========");
    console.error(err);
    console.error("MESSAGE:", err?.message);
    console.error("STACK:", err?.stack);

    process.exit(1);
  });
}
