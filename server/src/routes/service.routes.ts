import { Router } from "express";

import {
  createService,
  getServices,
  updateServiceInterval,
  updateServiceStatus,
} from "../controllers/service.controller.js";

import { getDashboard } from "../controllers/dashboard.controller.js";

import { authenticate } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { validateQuery } from "../middlewares/validate-query.middleware.js";

import {
  createServiceSchema,
  updateServiceIntervalSchema,
  updateServiceStatusSchema,
} from "../validators/service.validator.js";

import { paginationSchema } from "../validators/pagination.validator.js";

const router = Router();

router.get("/dashboard", authenticate, getDashboard);

router.post(
  "/",
  authenticate,
  validate(createServiceSchema),
  createService,
);

router.get(
  "/",
  authenticate,
  validateQuery(paginationSchema),
  getServices,
);

router.patch(
  "/:id/interval",
  authenticate,
  validate(updateServiceIntervalSchema),
  updateServiceInterval,
);

router.patch(
  "/:id/status",
  authenticate,
  validate(updateServiceStatusSchema),
  updateServiceStatus,
);

export default router;