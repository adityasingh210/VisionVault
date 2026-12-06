import { Queue, QueueEvents } from "bullmq";
import { getRedis, createRedisConnection } from "../../config/redis.js";
import logger from "../../lib/logger.js";

// Text -> CLIP embedding as a request/response job over Redis. The API sets
// REMOTE_TEXT_EMBEDDINGS=true on small hosts (Render free has 512 MB and
// loading the CLIP text model there OOM-kills the process); the worker,
// which already has CLIP loaded, answers these jobs. No extra port or
// network path between API and worker is needed: both already share Redis.

export const TEXT_EMBEDDING_QUEUE = "text-embedding";
const TIMEOUT_MS = Number(process.env.TEXT_EMBEDDING_TIMEOUT_MS ?? 20_000);

let queue = null;
let queueEvents = null;

function getQueue() {
  if (!queue) {
    queue = new Queue(TEXT_EMBEDDING_QUEUE, {
      connection: getRedis(),
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: { age: 60, count: 1000 },
        removeOnFail: { age: 600, count: 1000 },
      },
    });
    queue.on("error", (err) => logger.error("Text embedding queue error", { error: err.message }));
  }
  return queue;
}

function getQueueEvents() {
  if (!queueEvents) {
    // QueueEvents uses blocking reads, so it needs its own connection.
    queueEvents = new QueueEvents(TEXT_EMBEDDING_QUEUE, { connection: createRedisConnection() });
    queueEvents.on("error", (err) => logger.error("Text embedding events error", { error: err.message }));
  }
  return queueEvents;
}

export async function embedTextRemote(text) {
  const events = getQueueEvents();
  await events.waitUntilReady();
  const job = await getQueue().add("embed", { text });
  const embedding = await job.waitUntilFinished(events, TIMEOUT_MS);
  if (!Array.isArray(embedding) || embedding.length === 0) {
    throw new Error("Worker returned an empty text embedding");
  }
  return embedding;
}

export async function closeTextEmbeddingQueue() {
  await Promise.allSettled([queue?.close(), queueEvents?.close()]);
  queue = null;
  queueEvents = null;
}
