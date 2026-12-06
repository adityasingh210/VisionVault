# Image for the AI worker (CLIP, OCR, faces). The same image can run the API
# with: docker run ... node server.js
FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production \
    MODEL_CACHE_DIR=/app/.model-cache \
    WORKER_HEALTH_PORT=7860

COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci --no-audit --no-fund

COPY . .

# Download the CLIP weights at build time so the worker starts fast.
RUN node -e "import('./src/ai/clip.service.js').then(m => m.loadClipModels()).then(() => process.exit(0))" \
    || echo "CLIP preload skipped (will download on first start)"

EXPOSE 7860
CMD ["node", "src/workers/worker.js"]
