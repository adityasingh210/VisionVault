// One place to download an image for the AI workers (hash, CLIP, OCR, faces).
// Before this, every processor had its own copy of toJpegUrl() + fetch(), and
// only the CLIP one had a timeout.
import fs from "fs/promises";
import path from "path";
import { UPLOAD_ROOT } from "../config/storage.js";

const FETCH_TIMEOUT_MS = 20_000;

/** Ask Cloudinary for a JPEG rendition (so HEIC/TIFF decode in Jimp). */
export function toJpegUrl(url) {
  if (!/res\.cloudinary\.com/.test(url)) return url;
  return url.replace("/upload/", "/upload/f_jpg,q_auto/");
}

function localPathFor(url) {
  const m = url.match(/\/uploads\/(.+)$/);
  if (!m) return null;
  const abs = path.join(UPLOAD_ROOT, decodeURIComponent(m[1]));
  return abs.startsWith(UPLOAD_ROOT) ? abs : null;
}

export async function fetchImageBuffer(url) {
  // Local-storage images are read straight from disk (no HTTP round trip).
  const local = localPathFor(url);
  if (local) {
    try {
      return await fs.readFile(local);
    } catch {
      // fall through to HTTP (e.g. a worker on a different machine)
    }
  }

  const response = await fetch(toJpegUrl(url), {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Failed to download image: ${response.status} ${response.statusText}`);
  }
  return Buffer.from(await response.arrayBuffer());
}
