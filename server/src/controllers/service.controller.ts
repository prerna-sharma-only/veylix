import type { Request, Response, NextFunction } from "express";
import { pool } from "../config/db.js";
import type { CreateServiceInput } from "../validators/service.validator.js";
import { syncServiceScheduler , removeServiceScheduler} from "../workers/health-check.scheduler.js";
import type { UpdateServiceIntervalInput , UpdateServiceStatusInput } from "../validators/service.validator.js";

export const createService = async (
  req: Request<{}, {}, CreateServiceInput>,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = res.locals.userId;
    const { name, url, intervalSeconds } = req.body;

    const result = await pool.query(
      `INSERT INTO services (user_id, name, url, interval_seconds)
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id, name, url, interval_seconds, is_active, created_at`,
      [userId, name, url, intervalSeconds]
    );

    //$1, $2, $3, $4 are parameter placeholders, helping prevent SQL injection

    const createdService = result.rows[0];

    await syncServiceScheduler({
      id: createdService.id,
      url: createdService.url,
      interval_seconds: createdService.interval_seconds,
    });

    res.status(201).json({
      success: true,
      message: "Service created successfully",
      data: createdService,
    });
  } catch (error) {
    next(error);
  }
};


export const getServices = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = res.locals.userId; //gets the authenticated user's ID from our JWT middleware

    const result = await pool.query(
      `SELECT id, name, url, interval_seconds, is_active, created_at
       FROM services
       WHERE user_id = $1
       ORDER BY created_at DESC`, //displays the newest services first
      [userId]
    );

    res.status(200).json({
      success: true,
      message: "Services retrieved successfully",
      data: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

//Implement the update controller
export const updateServiceInterval = async (
  req: Request<{ id: string }, {}, UpdateServiceIntervalInput>,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = res.locals.userId;
    const { id } = req.params;
    const { intervalSeconds } = req.body;

    const result = await pool.query(
      `UPDATE services
       SET interval_seconds = $1
       WHERE id = $2 AND user_id = $3
       RETURNING id, user_id, name, url, interval_seconds, is_active, created_at`,
      [intervalSeconds, id, userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({
        success: false,
        message: "Service not found",
      });
      return;
    }

    const updatedService = result.rows[0];

    await syncServiceScheduler({
      id: updatedService.id,
      url: updatedService.url,
      interval_seconds: updatedService.interval_seconds,
    });

    res.status(200).json({
      success: true,
      message: "Monitoring interval updated successfully",
      data: updatedService,
    });
  } catch (error) {
    next(error);
  }
};

//1. Request<{ id: string }, {}, UpdateServiceIntervalInput>: TypeScript describes the route parameter and request body.
// 2. WHERE id = $2 AND user_id = $3: Ensures users can only update their own services.
// 3. syncServiceScheduler(): Calls BullMQ's upsertJobScheduler() using the same scheduler ID. It updates the existing schedule rather than intentionally creating another scheduler.

export const updateServiceStatus = async (
  req: Request<{ id: string }, {}, UpdateServiceStatusInput>,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = res.locals.userId;
    const { id } = req.params;
    const { isActive } = req.body;

    const result = await pool.query(
      `UPDATE services
       SET is_active = $1
       WHERE id = $2 AND user_id = $3
       RETURNING id, user_id, name, url, interval_seconds,
                 is_active, created_at`,
      [isActive, id, userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({
        success: false,
        message: "Service not found",
      });
      return;
    }

    const updatedService = result.rows[0];

    if (updatedService.is_active) {
      await syncServiceScheduler({
        id: updatedService.id,
        url: updatedService.url,
        interval_seconds: updatedService.interval_seconds,
      });
    } else {
      await removeServiceScheduler(updatedService.id);
    }

    res.status(200).json({
      success: true,
      message: "Service status updated successfully",
      data: updatedService,
    });
  } catch (error) {
    next(error);
  }
};

//- First, update the database.
// - If the service is active, syncServiceScheduler() creates or updates its recurring schedule.
// - If inactive, removeServiceScheduler() removes its schedule.
// - The WHERE clause checks both service ID and user ID, preventing users from changing another user's service.