import { z } from "zod";

export const getFaceClusterByIdSchema = z.object({
  id: z.string().uuid(),
});


export const renameFaceClusterSchema = z.object({
  label: z.string().trim().max(100, "Name must be at most 100 characters").nullable(),
});
