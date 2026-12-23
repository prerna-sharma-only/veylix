
import { Router } from "express";
import { authenticate } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { validateQuery } from "../middlewares/validate-query.middleware.js";
import { createSimulationSchema } from "../validators/simulation.validator.js";
import { paginationSchema } from "../validators/pagination.validator.js";
import {
  runSimulation,
  getSimulations,
} from "../controllers/simulation.controller.js";

const router = Router();

router.post(
  "/",
  authenticate,
  validate(createSimulationSchema),
  runSimulation,
);

router.get(
  "/",
  authenticate,
  validateQuery(paginationSchema),
  getSimulations,
);

export default router;