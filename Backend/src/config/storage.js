// Image storage: Cloudinary when configured, local disk otherwise.
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import sharp from "sharp";
import cloudinary from "./cloudinary.js";
import { env } from "./env.js";

export const LOCAL_PREFIX = "local:";
export const UPLOAD_ROOT = path.resolve(env.UPLOAD_DIR);

const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/tiff": "tif",
  "image/heic": "heic",
  "image/heif": "heif",
};

function publicBaseUrl() {
  return (env.PUBLIC_API_URL ?? `http://localhost:${env.PORT}`).replace(/\/+$/, "");
}

function uploadToCloudinary(buffer, filename, userId) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: `photo-platform/${userId}`,
        resource_type: "image",
        eager: [{ width: 400, height: 400, crop: "fill", quality: "auto" }],
        eager_async: false,
        use_filename: true,
        unique_filename: true,
        filename_override: filename,
      },
      (error, result) => (error ? reject(error) : resolve(result))
    );
    uploadStream.end(buffer);
  });
}

/**
 * @returns {Promise<{ storageId: string, url: string, width: number|null, height: number|null }>}
 */
export async function storeImage(buffer, filename, userId, mimeType) {
  if (env.CLOUDINARY_ENABLED) {
    const r = await uploadToCloudinary(buffer, filename, userId);
    return { storageId: r.public_id, url: r.secure_url, width: r.width, height: r.height };
  }

  const ext = EXT_BY_MIME[mimeType] ?? "bin";
  const relPath = `${userId}/${randomUUID()}.${ext}`;
  const absPath = path.join(UPLOAD_ROOT, relPath);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);

  let width = null;
  let height = null;
  try {
    const meta = await sharp(buffer).metadata();
    width = meta.width ?? null;
    height = meta.height ?? null;
  } catch {
    // dimensions are optional
  }

  return {
    storageId: `${LOCAL_PREFIX}${relPath}`,
    url: `${publicBaseUrl()}/uploads/${relPath}`,
    width,
    height,
  };
}

export async function removeImage(storageId) {
  if (storageId.startsWith(LOCAL_PREFIX)) {
    const absPath = path.join(UPLOAD_ROOT, storageId.slice(LOCAL_PREFIX.length));
    if (!absPath.startsWith(UPLOAD_ROOT)) return;
    await fs.rm(absPath, { force: true });
    return;
  }
  if (!env.CLOUDINARY_ENABLED) return;
  await cloudinary.uploader.destroy(storageId, { resource_type: "image" });
}
