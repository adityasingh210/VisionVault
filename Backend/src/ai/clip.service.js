import { AutoTokenizer, AutoProcessor, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, RawImage, env as transformersEnv } from "@xenova/transformers";
import logger from "../lib/logger.js";
import { Jimp } from "jimp";
import { fetchImageBuffer } from "./../lib/imageFetch.js";
transformersEnv.cacheDir = process.env.MODEL_CACHE_DIR ?? "./.model-cache";
transformersEnv.allowLocalModels = true;

const MODEL_ID = "Xenova/clip-vit-base-patch32";

let tokenizer = null;
let processor = null;
let textModel = null;
let visionModel = null;
let textLoading = null;
let visionLoading = null;

// When true (API on a small host), text embeddings are computed by the worker
// over Redis instead of loading the CLIP text model in this process.
const REMOTE_TEXT = process.env.REMOTE_TEXT_EMBEDDINGS === "true";

// Text and vision halves load separately: the API server only needs the text
// encoder (search queries), so it no longer pays for the vision model's
// memory. The worker loads both. A failed load resets so it can be retried
// (before, one failed download left a rejected promise cached forever).
export function loadClipTextModel() {
  if (REMOTE_TEXT) return Promise.resolve();
  if (tokenizer && textModel) return Promise.resolve();
  if (!textLoading) {
    textLoading = (async () => {
      const start = Date.now();
      [tokenizer, textModel] = await Promise.all([
        AutoTokenizer.from_pretrained(MODEL_ID),
        CLIPTextModelWithProjection.from_pretrained(MODEL_ID),
      ]);
      logger.info("CLIP text model loaded", { model: MODEL_ID, durationMs: Date.now() - start });
    })().finally(() => {
      textLoading = null;
    });
  }
  return textLoading;
}

export function loadClipVisionModel() {
  if (processor && visionModel) return Promise.resolve();
  if (!visionLoading) {
    visionLoading = (async () => {
      const start = Date.now();
      [processor, visionModel] = await Promise.all([
        AutoProcessor.from_pretrained(MODEL_ID),
        CLIPVisionModelWithProjection.from_pretrained(MODEL_ID),
      ]);
      logger.info("CLIP vision model loaded", { model: MODEL_ID, durationMs: Date.now() - start });
    })().finally(() => {
      visionLoading = null;
    });
  }
  return visionLoading;
}

export async function loadClipModels() {
  await Promise.all([loadClipTextModel(), loadClipVisionModel()]);
}

export async function generateImageEmbedding(imageUrl) {
  if (!visionModel || !processor) {
    await loadClipVisionModel();
  }

  logger.debug("Fetching image for CLIP embedding");
  try {
    const buffer = await fetchImageBuffer(imageUrl);

    logger.debug("Decoding image with Jimp");
    const image = await Jimp.read(buffer);
    const { width, height } = image.bitmap;

    const numPixels = width * height;
    const rgbData = new Uint8Array(numPixels * 3);

    for (let i = 0; i < numPixels; i++) {
      const idx = i * 4;
      rgbData[i * 3]     = image.bitmap.data[idx];
      rgbData[i * 3 + 1] = image.bitmap.data[idx + 1];
      rgbData[i * 3 + 2] = image.bitmap.data[idx + 2];
    }

    logger.debug("Constructing RawImage wrapper");
    const rawImage = new RawImage(rgbData, width, height, 3);

    const imageInputs = await processor(rawImage);
    const { image_embeds } = await visionModel(imageInputs);

    logger.debug("CLIP embedding generated successfully");
    return l2Normalize(Array.from(image_embeds.data));
  } catch (error) {
    logger.error("Critical error in CLIP embedding pipeline", { error: error.message });
    // Re-throw instead of returning a fake zero-vector: a zero-vector looks like a
    // "valid" embedding to Qdrant/search code, silently poisoning search results.
    // Throwing lets the caller (embedding.processor.js) mark the job FAILED and retry it.
    throw error;
  }
}

export async function generateTextEmbedding(text) {
  if (REMOTE_TEXT) {
    const { embedTextRemote } = await import("../workers/queues/text-embedding.queue.js");
    return embedTextRemote(text);
  }
  if (!textModel || !tokenizer) await loadClipTextModel();
  const textInputs = tokenizer([text], { padding: true, truncation: true });
  const { text_embeds } = await textModel(textInputs);
  return l2Normalize(Array.from(text_embeds.data));
}

function l2Normalize(vector) {
  const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
  if (magnitude === 0) return vector;
  return vector.map((val) => val / magnitude);
}