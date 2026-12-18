
import { Router } from "express";
import { authenticate } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { createSimulationSchema } from "../validators/simulation.validator.js";
import {
  runSimulation,
  getSimulations,
} from "../controllers/simulation.controller.js";

const router = Router();

router.post("/", authenticate, validate(createSimulationSchema), runSimulation);

router.get("/", authenticate, getSimulations);

export default router;
