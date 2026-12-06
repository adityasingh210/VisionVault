
import { Router } from "express";
import * as facesController from "./faces.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { validate, validateParams } from "../../middleware/validate.js";
import { getFaceClusterByIdSchema, renameFaceClusterSchema } from "./faces.validator.js";

const router = Router();
router.use(authenticate);
router.get("/clusters", facesController.listClusters);
router.get(
  "/clusters/:id",
  validateParams(getFaceClusterByIdSchema),
  facesController.getCluster
);
router.patch(
  "/clusters/:id",
  validateParams(getFaceClusterByIdSchema),
  validate(renameFaceClusterSchema),
  facesController.renameCluster
);

export default router;

