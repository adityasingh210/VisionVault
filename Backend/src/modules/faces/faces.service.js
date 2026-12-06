import prisma from "../../config/database.js";
import { NotFoundError, ForbiddenError } from "../../lib/errors.js";

export async function listFaceClusters(userId) {
  const clusters = await prisma.faceCluster.findMany({
    where: { userId },
    select: {
      id: true,
      label: true,
      createdAt: true,
      _count: { select: { faces: { where: { image: { deletedAt: null } } } } },
      faces: {
        where: { image: { deletedAt: null } },
        take: 1,
        orderBy: { createdAt: "asc" },
        select: {
          bboxX: true,
          bboxY: true,
          bboxW: true,
          bboxH: true,
          // The People page shows this as the cluster thumbnail, but only
          // the id was selected, so every person card had a blank image.
          image: {
            select: { id: true, cloudinaryUrl: true, width: true, height: true },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return {
    clusters: clusters
      .filter((c) => c._count.faces > 0)
      .map((c) => ({
      id: c.id,
      label: c.label,
      faceCount: c._count.faces,
      representativeImage: c.faces[0]?.image ?? null,
      // Where the face is inside representativeImage, so the UI can show a
      // face crop instead of the whole (often group) photo.
      representativeFace: c.faces[0]
        ? { x: c.faces[0].bboxX, y: c.faces[0].bboxY, w: c.faces[0].bboxW, h: c.faces[0].bboxH }
        : null,
      createdAt: c.createdAt,
    })),
  };
}
export async function getFaceClusterById(clusterId, userId) {
  const cluster = await prisma.faceCluster.findUnique({
    where: { id: clusterId },
    select: {
      id: true,
      userId: true,
      label: true,
      createdAt: true,
      faces: {
        where: { image: { deletedAt: null } },
        select: {
          id: true,
          bboxX: true,
          bboxY: true,
          bboxW: true,
          bboxH: true,
          image: {
            select: {
              id: true,
              cloudinaryUrl: true,
              takenAt: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!cluster) throw new NotFoundError("FaceCluster");
  if (cluster.userId !== userId) throw new ForbiddenError();

  return {
    id: cluster.id,
    label: cluster.label,
    createdAt: cluster.createdAt,
    faces: cluster.faces,
  };
}


/**
 * Name (or un-name) a person. Search's "with <name>" signal matches on this
 * label, but nothing could ever set it before, so that signal never fired.
 */
export async function renameFaceCluster(clusterId, userId, label) {
  const cluster = await prisma.faceCluster.findUnique({
    where: { id: clusterId },
    select: { id: true, userId: true },
  });
  if (!cluster) throw new NotFoundError("FaceCluster");
  if (cluster.userId !== userId) throw new ForbiddenError();

  const updated = await prisma.faceCluster.update({
    where: { id: clusterId },
    data: { label: label && label.length ? label : null },
    select: { id: true, label: true },
  });
  return updated;
}
