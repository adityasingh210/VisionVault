import { v2 as cloudinary } from "cloudinary";
import { env } from "./env.js";
import logger from "../lib/logger.js";

if (env.CLOUDINARY_ENABLED) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export async function verifyCloudinaryConnection() {
  if (!env.CLOUDINARY_ENABLED) {
    logger.warn(
      { uploadDir: env.UPLOAD_DIR },
      "Cloudinary not configured, storing uploads on local disk"
    );
    return;
  }
  const result = await cloudinary.api.ping();

  if (result.status !== "ok") {
    throw new Error(`Cloudinary ping returned unexpected status: ${result.status}`);
  }

  logger.info({ cloud: env.CLOUDINARY_CLOUD_NAME }, "Cloudinary connected");
}

export default cloudinary;
