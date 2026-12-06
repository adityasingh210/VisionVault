import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),

 
  DATABASE_URL: z.url(),
  // Postgres TLS. "auto" (default) turns TLS on when the URL asks for it
  // (sslmode=require); "true"/"false" force it. Backend/ca.pem, if present,
  // is used as the trusted CA.
  DATABASE_SSL: z.enum(["auto", "true", "false"]).default("auto"),

  // Redis: either one REDIS_URL (redis:// or rediss://, what Upstash/Render
  // give you) or the separate host/port/username/password fields.
  REDIS_URL: z.string().min(1).optional(),
  REDIS_HOST: z.string().min(1).optional(),
  REDIS_PORT: z.coerce.number().int().positive().optional(),
  REDIS_USERNAME: z.string().min(1).optional(),
  REDIS_PASSWORD: z.string().min(1).optional(),
  REDIS_TLS: z.enum(["true", "false"]).default("false"),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),

  COOKIE_SECRET: z
    .string()
    .min(32, "COOKIE_SECRET must be at least 32 characters"),

  // Cloudinary is optional: without it, uploads are stored on local disk
  // (UPLOAD_DIR) and served from /uploads. Fine for local dev; use Cloudinary
  // in production because most hosts (e.g. Render) have an ephemeral disk.
  CLOUDINARY_CLOUD_NAME: z.string().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),
  UPLOAD_DIR: z.string().min(1).default("./uploads"),
  // Public base URL of this API (used to build local-storage image URLs).
  PUBLIC_API_URL: z.url().optional(),

 
  QDRANT_URL: z.url(),
  QDRANT_API_KEY: z.string().optional(),

  // NOTE: Google OAuth / Google Photos import is not implemented anywhere in
  // this app (no route/controller/service reads these) — the GoogleAccount
  // Prisma model and ImageSource.GOOGLE_PHOTOS enum value exist as unused
  // schema for a feature that hasn't been built yet. These are optional so
  // the app can actually boot without inventing 4 dummy values; make them
  // required again once Google Sign-In/Photos import is actually implemented.
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_CALLBACK_URL: z.url().optional(),
  GOOGLE_PHOTOS_CALLBACK_URL: z.url().optional(),

  // One or more allowed frontend origins, comma-separated.
  FRONTEND_URL: z.string().min(1),

  // Run the BullMQ worker inside the API process (one service instead of two;
  // handy on hosts where a separate background worker costs extra).
  RUN_WORKER_IN_PROCESS: z.enum(["true", "false"]).default("false"),

  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_UPLOAD_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_SEARCH_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),

 
  PHASH_HAMMING_THRESHOLD: z.coerce.number().int().min(0).max(1024).default(50),

  DEFAULT_PAGE_SIZE: z.coerce.number().int().positive().default(50),
  MAX_PAGE_SIZE: z.coerce.number().int().positive().default(100),
  MAX_FILE_SIZE_MB: z.coerce.number().int().positive().default(25),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
});

function validateEnv() {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");

    throw new Error(`Environment validation failed:\n${formatted}`);
  }

  const data = result.data;
  if (!data.REDIS_URL && !data.REDIS_HOST) {
    throw new Error(
      "Environment validation failed:\n  - REDIS_URL: set REDIS_URL, or REDIS_HOST (+ REDIS_PORT, REDIS_USERNAME, REDIS_PASSWORD)"
    );
  }
  data.FRONTEND_ORIGINS = data.FRONTEND_URL.split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  data.CLOUDINARY_ENABLED = Boolean(
    data.CLOUDINARY_CLOUD_NAME && data.CLOUDINARY_API_KEY && data.CLOUDINARY_API_SECRET
  );
  return data;
}

export const env = validateEnv();
