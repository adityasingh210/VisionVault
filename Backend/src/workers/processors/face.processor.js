// src/workers/processors/face.processor.js

import { randomUUID } from "crypto";
import prisma from "../../config/database.js";
import qdrantClient, { COLLECTIONS } from "../../config/qdrant.js";
import { detectFaces } from "../../ai/face.service.js";
import logger from "../../lib/logger.js";

async function updateJobStatus(imageId, status, error = null) {
  await prisma.processingJob.updateMany({
    where: { imageId, jobType: "FACE" },
    data: {
      status,
      ...(status === "RUNNING" && { startedAt: new Date() }),
      ...(status === "COMPLETED" && { completedAt: new Date() }),
      ...(error && { error: error.slice(0, 1000) }),
    },
  });
}

async function allJobsComplete(imageId) {
  const pending = await prisma.processingJob.count({
    where: {
      imageId,
      jobType: { not: "CLUSTER" },
      status: { notIn: ["COMPLETED", "FAILED"] },
    },
  });
  return pending === 0;
}

// face-api descriptors are meant to be compared by Euclidean distance (same
// person < ~0.6). Cosine similarity on them is high for almost any two faces,
// so the old "cosine >= 0.82" rule put different people in one cluster.
// Qdrant's cosine search is still used to fetch nearby candidates; the final
// decision uses Euclidean distance on the returned vectors.
const FACE_MATCH_MAX_DISTANCE = Number(process.env.FACE_MATCH_MAX_DISTANCE ?? 0.5);

function euclidean(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

async function assignCluster(userId, faceId, embedding, imageId) {
  const searchResult = await qdrantClient.search(COLLECTIONS.FACE_EMBEDDINGS, {
    vector: embedding,
    limit: 10,
    filter: {
      must: [{ key: "user_id", match: { value: userId } }],
      // Two faces in the same photo are never the same person.
      must_not: [{ key: "image_id", match: { value: imageId } }],
    },
    with_payload: true,
    with_vector: true,
  });

  const best = searchResult
    .filter((hit) => hit.payload.face_id !== faceId && Array.isArray(hit.vector))
    .map((hit) => ({ hit, distance: euclidean(embedding, hit.vector) }))
    .filter(({ distance }) => distance <= FACE_MATCH_MAX_DISTANCE)
    .sort((x, y) => x.distance - y.distance);

  for (const { hit } of best) {
    const existingFace = await prisma.face.findUnique({
      where: { qdrantId: String(hit.payload.face_id) },
      select: { clusterId: true },
    });
    if (existingFace?.clusterId) return existingFace.clusterId;
  }

  const cluster = await prisma.faceCluster.create({
    data: { userId },
  });

  return cluster.id;
}

export async function processFaceJob(job) {
  const { imageId } = job.data;

  logger.info("Processing face job", { imageId, attempt: job.attemptsMade });

  await prisma.processingJob.upsert({
    where: { imageId_jobType: { imageId, jobType: "FACE" } },
    create: {
      imageId,
      jobType: "FACE",
      status: "RUNNING",
      startedAt: new Date(),
    },
    update: {
      status: "RUNNING",
      startedAt: new Date(),
      attempts: { increment: 1 },
      error: null,
    },
  });

  let image;
  try {
    image = await prisma.image.findUnique({
      where: { id: imageId },
      select: { id: true, userId: true, cloudinaryUrl: true },
    });
  } catch (err) {
    await updateJobStatus(imageId, "FAILED", err.message);
    throw err;
  }

  if (!image) {
    logger.warn("Face job skipped — image not found", { imageId });
    return;
  }

  let faces;
  try {
    faces = await detectFaces(image.cloudinaryUrl);
  } catch (err) {
    await updateJobStatus(imageId, "FAILED", `Face detection failed: ${err.message}`);
    throw err;
  }

  logger.info("Faces detected", { imageId, count: faces.length });

  // A retried job (or a re-run) used to insert every face a second time,
  // doubling face counts in People. Clear this image's old faces first.
  const oldFaces = await prisma.face.findMany({
    where: { imageId },
    select: { qdrantId: true },
  });
  if (oldFaces.length) {
    await qdrantClient
      .delete(COLLECTIONS.FACE_EMBEDDINGS, { wait: true, points: oldFaces.map((f) => f.qdrantId) })
      .catch((err) => logger.warn("Old face vector cleanup failed", { imageId, error: err.message }));
    await prisma.face.deleteMany({ where: { imageId } });
  }

  for (const face of faces) {
    const faceId = randomUUID();
    try {
      await qdrantClient.upsert(COLLECTIONS.FACE_EMBEDDINGS, {
        wait: true,
        points: [
          {
            id: faceId,
            vector: face.embedding,
            payload: {
              face_id: faceId,
              image_id: imageId,
              user_id: image.userId,
              cluster_id: null, // will be updated after assignment
            },
          },
        ],
      });
    } catch (err) {
      logger.error("Qdrant face upsert failed", { imageId, faceId, error: err.message });
      throw err;
    }
    const clusterId = await assignCluster(image.userId, faceId, face.embedding, imageId);
    await prisma.face.create({
      data: {
        id: faceId,
        imageId,
        qdrantId: faceId,
        bboxX: face.bbox.x,
        bboxY: face.bbox.y,
        bboxW: face.bbox.w,
        bboxH: face.bbox.h,
        clusterId,
      },
    });
    await qdrantClient.setPayload(COLLECTIONS.FACE_EMBEDDINGS, {
      payload: { cluster_id: clusterId },
      points: [faceId],
    });
  }

  await updateJobStatus(imageId, "COMPLETED");

  if (await allJobsComplete(imageId)) {
    await prisma.image.update({
      where: { id: imageId },
      data: { processingStatus: "COMPLETED" },
    });
  }

  logger.info("Face job completed", { imageId, facesStored: faces.length });
}
