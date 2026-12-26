
import { Router } from "express";

import {
  createService,
  getServices,
  updateService,
  updateServiceInterval,
  updateServiceStatus,
} from "../controllers/service.controller.js";

import { getDashboard } from "../controllers/dashboard.controller.js";

import { authenticate } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { validateQuery } from "../middlewares/validate-query.middleware.js";

import {
  createServiceSchema,
  updateServiceSchema,
  updateServiceIntervalSchema,
  updateServiceStatusSchema,
} from "../validators/service.validator.js";

import { paginationSchema } from "../validators/pagination.validator.js";

const router = Router();

// DASHBOARD
router.get(
  "/dashboard",
  authenticate,
  getDashboard,
);

// CREATE SERVICE
router.post(
  "/",
  authenticate,
  validate(createServiceSchema),
  createService,
);

// GET SERVICES
router.get(
  "/",
  authenticate,
  validateQuery(paginationSchema),
  getServices,
);

// EDIT SERVICE
router.patch(
  "/:id",
  authenticate,
  validate(updateServiceSchema),
  updateService,
);

// UPDATE MONITORING INTERVAL
router.patch(
  "/:id/interval",
  authenticate,
  validate(updateServiceIntervalSchema),
  updateServiceInterval,
);

// PAUSE OR RESUME MONITORING
router.patch(
  "/:id/status",
  authenticate,
  validate(updateServiceStatusSchema),
  updateServiceStatus,
);

export default router;
