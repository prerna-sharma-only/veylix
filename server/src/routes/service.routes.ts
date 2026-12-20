import { Router } from "express";
import { createService, getServices , updateServiceInterval ,updateServiceStatus } from "../controllers/service.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { createServiceSchema , updateServiceIntervalSchema ,updateServiceStatusSchema } from "../validators/service.validator.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { getDashboard } from "../controllers/dashboard.controller.js";


//Router: Creates a modular Express router.
// createService: Controller that will handle valid service creation requests.
// validate: Our reusable validation middleware.
// createServiceSchema: The Zod rules for service creation.

const router = Router();

router.get("/dashboard", authenticate, getDashboard);

router.post(
  "/",
  authenticate,
  validate(createServiceSchema),
  createService
);

router.get("/", authenticate, getServices);

router.patch(
  "/:id/interval",
  authenticate,
  validate(updateServiceIntervalSchema),
  updateServiceInterval
);

router.patch(
  "/:id/status",
  authenticate,
  validate(updateServiceStatusSchema),
  updateServiceStatus
);

export default router;

// authenticate checks whether the user has a valid token.
// validate checks whether the request body is valid.
// createService handles the request.