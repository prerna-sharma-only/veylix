
import type { Request, Response, NextFunction } from "express";
import { pool } from "../config/db.js";
import type { PaginationInput } from "../validators/pagination.validator.js";
import type {
  CreateServiceInput,
  UpdateServiceIntervalInput,
  UpdateServiceStatusInput,
} from "../validators/service.validator.js";
import {
  syncServiceScheduler,
  removeServiceScheduler,
} from "../workers/health-check.scheduler.js";

// Best-effort scheduler synchronization.
// PostgreSQL is the source of truth.
// Periodic reconciliation repairs failures when Redis is unavailable.
const scheduleServiceSync = (
  operation: Promise<void>,
  serviceId: string,
): void => {
  void operation.catch((error: unknown) => {
    console.error(
      `Scheduler synchronization deferred for service ${serviceId}:`,
      error,
    );
  });
};

// CREATE SERVICE
export const createService = async (
  req: Request<{}, {}, CreateServiceInput>,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = res.locals.userId;
    const { name, url, intervalSeconds } = req.body;

    const result = await pool.query(
      `INSERT INTO services (user_id, name, url, interval_seconds)
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id, name, url, interval_seconds, is_active, created_at`,
      [userId, name, url, intervalSeconds],
    );

    const createdService = result.rows[0];

    scheduleServiceSync(
      syncServiceScheduler({
        id: createdService.id,
        url: createdService.url,
        interval_seconds: createdService.interval_seconds,
      }),
      createdService.id,
    );

    res.status(201).json({
      success: true,
      message: "Service created successfully",
      data: createdService,
    });
  } catch (error) {
    next(error);
  }
};

// GET SERVICES - PAGINATED
export const getServices = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = res.locals.userId;
    const { page, limit } = res.locals.pagination as PaginationInput;
    const offset = (page - 1) * limit;

    const [countResult, servicesResult] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM services
         WHERE user_id = $1`,
        [userId],
      ),
      pool.query(
        `SELECT id, name, url, interval_seconds, is_active, created_at
         FROM services
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
        [userId, limit, offset],
      ),
    ]);

    const total = countResult.rows[0].total;

    res.status(200).json({
      success: true,
      message: "Services retrieved successfully",
      data: servicesResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

// UPDATE MONITORING INTERVAL
export const updateServiceInterval = async (
  req: Request<{ id: string }, {}, UpdateServiceIntervalInput>,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = res.locals.userId;
    const { id } = req.params;
    const { intervalSeconds } = req.body;

    const result = await pool.query(
      `UPDATE services
       SET interval_seconds = $1,
           updated_at = NOW()
       WHERE id = $2 AND user_id = $3
       RETURNING id, user_id, name, url, interval_seconds, is_active, created_at`,
      [intervalSeconds, id, userId],
    );

    if (result.rows.length === 0) {
      res.status(404).json({
        success: false,
        message: "Service not found",
      });
      return;
    }

    const updatedService = result.rows[0];

    // Only active services need a recurring scheduler.
    if (updatedService.is_active) {
      scheduleServiceSync(
        syncServiceScheduler({
          id: updatedService.id,
          url: updatedService.url,
          interval_seconds: updatedService.interval_seconds,
        }),
        updatedService.id,
      );
    }

    res.status(200).json({
      success: true,
      message: "Monitoring interval updated successfully",
      data: updatedService,
    });
  } catch (error) {
    next(error);
  }
};

// PAUSE OR RESUME MONITORING
export const updateServiceStatus = async (
  req: Request<{ id: string }, {}, UpdateServiceStatusInput>,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = res.locals.userId;
    const { id } = req.params;
    const { isActive } = req.body;

    const result = await pool.query(
      `UPDATE services
       SET is_active = $1,
           updated_at = NOW()
       WHERE id = $2 AND user_id = $3
       RETURNING id, user_id, name, url, interval_seconds,
                 is_active, created_at`,
      [isActive, id, userId],
    );

    if (result.rows.length === 0) {
      res.status(404).json({
        success: false,
        message: "Service not found",
      });
      return;
    }

    const updatedService = result.rows[0];

    const schedulerOperation = updatedService.is_active
      ? syncServiceScheduler({
          id: updatedService.id,
          url: updatedService.url,
          interval_seconds: updatedService.interval_seconds,
        })
      : removeServiceScheduler(updatedService.id);

    scheduleServiceSync(schedulerOperation, updatedService.id);

    res.status(200).json({
      success: true,
      message: "Service status updated successfully",
      data: updatedService,
    });
  } catch (error) {
    next(error);
  }
};
