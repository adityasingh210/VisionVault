import path from "path";
import { fileURLToPath } from "url";
import * as tf from "@tensorflow/tfjs";
import * as wasm from "@tensorflow/tfjs-backend-wasm";
import * as faceapi from "@vladmandic/face-api/dist/face-api.node-wasm.js";
import logger from "../lib/logger.js";
import fs from "fs";
import { createRequire } from "module";
import { Jimp } from "jimp";
import { fetchImageBuffer } from "../lib/imageFetch.js";


const __dirname = path.dirname(fileURLToPath(import.meta.url));
// .face-models/ is git-ignored, so a fresh clone had no weights and every
// FACE job failed. The npm package ships the same weights in model/, so use
// those unless a custom .face-models/ folder (or FACE_MODELS_DIR) exists.
const require = createRequire(import.meta.url);
function resolveModelsDir() {
  const candidates = [
    process.env.FACE_MODELS_DIR,
    path.resolve(__dirname, "../../.face-models"),
    path.join(path.dirname(require.resolve("@vladmandic/face-api/package.json")), "model"),
  ].filter(Boolean);
  return candidates.find((dir) => fs.existsSync(path.join(dir, "ssd_mobilenetv1_model-weights_manifest.json"))) ?? candidates.at(-1);
}
const MODELS_DIR = resolveModelsDir();
let modelsLoaded = false;
let modelsLoading = null;

export async function loadFaceModels() {
  if (modelsLoaded) return;
  if (modelsLoading) return modelsLoading;
  

  modelsLoading = (async () => {
    const start = Date.now();
    await tf.setBackend("wasm");
    await tf.ready();
    logger.info("Loading face-api models", { dir: MODELS_DIR });

    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromDisk(MODELS_DIR),
      faceapi.nets.faceLandmark68Net.loadFromDisk(MODELS_DIR),
      faceapi.nets.faceRecognitionNet.loadFromDisk(MODELS_DIR),
    ]);

    modelsLoaded = true;
    modelsLoading = null;
    logger.info("Face-api models loaded", { durationMs: Date.now() - start });
  })().catch((err) => {
    modelsLoading = null;
    throw err;
  });

  return modelsLoading;
}
async function fetchImageAsTensor(imageUrl) {
  const buffer = await fetchImageBuffer(imageUrl);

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

  return tf.tensor3d(rgbData, [height, width, 3], "int32");
}

export async function detectFaces(imageUrl) {
  if (!modelsLoaded) {
    await loadFaceModels();
  }
  const tensor = await fetchImageAsTensor(imageUrl);

  try {
    const detections = await faceapi
      .detectAllFaces(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    return detections.map((d) => ({
      bbox: {
        x: d.detection.box.x,
        y: d.detection.box.y,
        w: d.detection.box.width,
        h: d.detection.box.height,
      },
      embedding: Array.from(d.descriptor),
    }));
  } finally {
    tensor.dispose();
  }
}

export function cosineSimilarity(a, b) {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export const FACE_SIMILARITY_THRESHOLD = 0.82;