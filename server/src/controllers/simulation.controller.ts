import type { Request, Response, NextFunction } from "express";
import {
  createSimulation,
  getSimulationHistory,
} from "../services/simulation.service.js";
import type { CreateSimulationInput } from "../validators/simulation.validator.js";
import type { PaginationInput } from "../validators/pagination.validator.js";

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
    const { page, limit } = res.locals.pagination as PaginationInput;

    const result = await getSimulationHistory(userId, page, limit);

    res.status(200).json({
      success: true,
      message: "Simulation history retrieved successfully",
      data: result.simulations,
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};