
import type { Request, Response, NextFunction } from "express";

import { pool } from "../config/db.js";

import type { PaginationInput } from "../validators/pagination.validator.js";

import type {
  CreateServiceInput,
  UpdateServiceInput,
  UpdateServiceIntervalInput,
  UpdateServiceStatusInput,
} from "../validators/service.validator.js";

import { validateEndpoint } from "../services/endpoint-validation.service.js";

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

// EDIT SERVICE
export const updateService = async (
  req: Request<{ id: string }, {}, UpdateServiceInput>,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = res.locals.userId;
    const { id } = req.params;

    const { name, url, intervalSeconds } = req.body;

    // 1. Verify service ownership.
    const existingService = await pool.query(
      `SELECT id
       FROM services
       WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );

    if (existingService.rows.length === 0) {
      res.status(404).json({
        success: false,
        message: "Service not found",
      });
      return;
    }

    // 2. Validate the updated URL using SSRF protection.
    let validatedUrl: string;

    try {
      const validatedEndpoint = await validateEndpoint(url);

      validatedUrl = validatedEndpoint.url.toString();
    } catch (error) {
      res.status(400).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Invalid endpoint URL",
      });
      return;
    }

    // 3. Update service details.
    // Existing health-check history and incidents remain untouched.
    const result = await pool.query(
      `UPDATE services
       SET name = $1,
           url = $2,
           interval_seconds = $3,
           updated_at = NOW()
       WHERE id = $4 AND user_id = $5
       RETURNING id, user_id, name, url, interval_seconds,
                 is_active, created_at, updated_at`,
      [
        name,
        validatedUrl,
        intervalSeconds,
        id,
        userId,
      ],
    );

    if (result.rows.length === 0) {
      res.status(404).json({
        success: false,
        message: "Service not found",
      });
      return;
    }

    const updatedService = result.rows[0];

    // 4. Synchronize scheduler according to service status.
    const schedulerOperation = updatedService.is_active
      ? syncServiceScheduler({
          id: updatedService.id,
          url: updatedService.url,
          interval_seconds: updatedService.interval_seconds,
        })
      : removeServiceScheduler(updatedService.id);

    scheduleServiceSync(
      schedulerOperation,
      updatedService.id,
    );

    // 5. Send response.
    res.status(200).json({
      success: true,
      message: "Service updated successfully",
      data: updatedService,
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

    scheduleServiceSync(
      schedulerOperation,
      updatedService.id,
    );

    res.status(200).json({
      success: true,
      message: "Service status updated successfully",
      data: updatedService,
    });
  } catch (error) {
    next(error);
  }
};
