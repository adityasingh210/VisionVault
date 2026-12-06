import { Queue } from "bullmq";
import { getRedis } from "../../config/redis.js";
import logger from "../../lib/logger.js";
let imageQueue = null;

export function getImageQueue() {
  if (!imageQueue) {
    imageQueue = new Queue("image-processing", {
      connection: getRedis(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 5_000, // 5s, 10s, 20s
        },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 500 },
      },
    });

    imageQueue.on("error", (err) => {
      logger.error("Image queue error", { error: err.message });
    });
  }

  return imageQueue;
}

export async function enqueueHashJob(imageId, runId = "0") {
  const queue = getImageQueue();

  const job = await queue.add(
    "hash",
    { imageId, runId },
    {
      // runId makes a re-run (POST /images/:id/reprocess) a new job; with a
      // fixed id BullMQ silently ignores the add while the old job is kept.
      jobId: `hash_${imageId}_${runId}`,
    }
  );

  logger.debug("Hash job enqueued", { imageId, jobId: job.id });
  return job;
}

export async function closeImageQueue() {
  if (imageQueue) {
    await imageQueue.close();
    imageQueue = null;
  }
}
