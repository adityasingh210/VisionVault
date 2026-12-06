import Redis from "ioredis";
import { env } from "./env.js";
import logger from "../lib/logger.js";

let redis;

/**
 * Builds a new ioredis client from REDIS_URL, or from the separate
 * REDIS_HOST/PORT/USERNAME/PASSWORD fields. maxRetriesPerRequest must be
 * null for BullMQ.
 */
export function createRedisConnection(extra = {}) {
  const base = { maxRetriesPerRequest: null, ...extra };
  if (env.REDIS_URL) return new Redis(env.REDIS_URL, base);
  return new Redis({
    host: env.REDIS_HOST,
    port: env.REDIS_PORT ?? 6379,
    username: env.REDIS_USERNAME,
    password: env.REDIS_PASSWORD,
    ...(env.REDIS_TLS === "true" ? { tls: {} } : {}),
    ...base,
  });
}

function createRedisClient() {
  const client = createRedisConnection();

  client.on("connect", () => {
    logger.info("Redis connected");
  });

  client.on("ready", () => {
    logger.debug("Redis ready");
  });
  
  client.on("error", (err) => {
    logger.error({ error: err.message }, "Redis error");
  });

  client.on("close", () => {
    logger.warn("Redis connection closed");
  });

  client.on("reconnecting", (delay) => {
    logger.warn("Redis reconnecting", {
      delay: `${delay}ms`,
    });
  });

  return client;
}

export async function connectRedis() {
  redis = createRedisClient();

  try {
    await redis.ping();
    logger.info("Redis connection verified");
  } catch (error) {
    logger.error({ error: error.message }, "Redis connection failed");
    throw error;
  }
}

export async function disconnectRedis() {
  if (redis) {
    await redis.quit();
    logger.info("Redis disconnected");
  }
}

export function getRedis() {
  if (!redis) {
    throw new Error(
      "Redis client is not initialized. Call connectRedis() first."
    );
  }

  return redis;
}

export default {
  getRedis,
  connectRedis,
  disconnectRedis,
};