// src/ai/ocr.service.js

import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import Tesseract from "tesseract.js";
import { fetchImageBuffer } from "../lib/imageFetch.js";
import logger from "../lib/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(__dirname, "../..");
const LANGS = "eng+hin";

// eng/hin.traineddata ship in Backend/, but Tesseract.recognize() ignored
// them and downloaded the language data from a CDN on every new worker. It
// also spun up (and tore down) a whole worker per image. Now one worker is
// reused and the bundled language files are used when present.
let workerPromise = null;

function getWorker() {
  if (!workerPromise) {
    const hasLocalLangs = ["eng", "hin"].every((l) =>
      fs.existsSync(path.join(BACKEND_DIR, `${l}.traineddata`))
    );
    workerPromise = Tesseract.createWorker(LANGS, 1, {
      ...(hasLocalLangs ? { langPath: BACKEND_DIR, gzip: false } : {}),
      cachePath: path.join(BACKEND_DIR, ".model-cache", "tesseract"),
      logger: () => {},
    }).catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

export async function terminateOcr() {
  if (!workerPromise) return;
  const worker = await workerPromise.catch(() => null);
  workerPromise = null;
  await worker?.terminate();
}

/**
 * Extracts text from an image URL using Tesseract.js.
 *
 * @param {string} imageUrl - Publicly accessible image URL
 * @returns {Promise<{ rawText: string, language: string, confidence: number }>}
 */
export async function extractTextFromImage(imageUrl) {
  logger.debug("Starting OCR", { imageUrl });

  const buffer = await fetchImageBuffer(imageUrl);
  const worker = await getWorker();
  const result = await worker.recognize(buffer, {}, { text: true, blocks: true });

  const rawText = result.data.text?.trim() ?? "";
  const confidence = result.data.confidence ?? 0; // 0–100
  const language = detectPrimaryLanguage(result.data.blocks ?? []);

  logger.debug("OCR complete", { chars: rawText.length, confidence, language });

  return { rawText, language, confidence };
}

/**
 * Picks the most common language from Tesseract block data.
 * Falls back to "eng" if no blocks found.
 */
function detectPrimaryLanguage(blocks) {
  if (!blocks.length) return "eng";

  const counts = {};
  for (const block of blocks) {
    const lang = block.language ?? "eng";
    counts[lang] = (counts[lang] ?? 0) + 1;
  }

  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}
