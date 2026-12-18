
import type { Request, Response, NextFunction } from "express";
import {
  createSimulation,
  getSimulationHistory,
} from "../services/simulation.service.js";
import type { CreateSimulationInput } from "../validators/simulation.validator.js";

export const runSimulation = async (
  req: Request<{}, {}, CreateSimulationInput>,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = res.locals.userId;

    const result = await createSimulation(userId, req.body);

    res.status(201).json({
      success: true,
      message: "Simulation completed successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getSimulations = async (
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = res.locals.userId;

    const simulations = await getSimulationHistory(userId);

    res.status(200).json({
      success: true,
      message: "Simulation history retrieved successfully",
      data: simulations,
    });
  } catch (error) {
    next(error);
  }
};
