import { PrismaPg } from "@prisma/adapter-pg";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Pool } from "pg";
import { PrismaClient } from "@prisma/client";
import { env } from "./env.js";
import logger from "../lib/logger.js";


// TLS used to be hard-wired to `fs.readFileSync("./ca.pem")`, which crashed
// on a plain local Postgres and whenever the process was started from any
// directory other than Backend/. Now: ca.pem is resolved relative to this
// file (used as the trusted CA when present, e.g. for Aiven), and TLS is only
// turned on when the URL has sslmode=require or DATABASE_SSL=true.
const CA_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../ca.pem");

function buildSslConfig() {
  const urlWantsSsl = /sslmode=(require|verify-ca|verify-full)/i.test(env.DATABASE_URL);
  const hasCa = fs.existsSync(CA_PATH);
  const enabled =
    env.DATABASE_SSL === "true" ||
    (env.DATABASE_SSL === "auto" && urlWantsSsl);
  if (!enabled) return false;
  if (hasCa) return { ca: fs.readFileSync(CA_PATH, "utf8") };
  // Managed hosts (Neon, Render, Supabase) use publicly trusted certs.
  return { rejectUnauthorized: true };
}

// pg treats sslmode in the URL as its own TLS config and ignores `ssl` below,
// so strip it and let buildSslConfig() decide.
const connectionString = env.DATABASE_URL.replace(/([?&])sslmode=[^&]*&?/i, "$1").replace(/[?&]$/, "");

const pool = new Pool({
  connectionString,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  ssl: buildSslConfig(),
});

const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({
  adapter,
  log:
    env.NODE_ENV === "development"
      ? [
          { emit: "event", level: "query" },
          { emit: "event", level: "warn" },
          { emit: "event", level: "error" },
        ]
      : [
          { emit: "event", level: "warn" },
          { emit: "event", level: "error" },
        ],
});

if (env.NODE_ENV === "development") {
  prisma.$on("query", (e) => {
    logger.debug("Prisma query", { query: e.query, duration: `${e.duration}ms` });
  });
}

prisma.$on("warn", (e) => {
  logger.warn("Prisma warning", { message: e.message });
});

prisma.$on("error", (e) => {
  logger.error({ message: e.message }, "Prisma error");
});

export async function connectDatabase() {
  await prisma.$queryRaw`SELECT 1`;
  logger.info("Database connected");
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
  await pool.end();
  logger.info("Database disconnected");
}

export default prisma;
