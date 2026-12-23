import type { Request, Response } from "express";
import { pool } from "../config/db.js";
import { checkRateLimitRedis } from "../middlewares/rate-limit.middleware.js";

export const getHealth = (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    status: "alive",
    message: "Veylix API is running",
    timestamp: new Date().toISOString(),
  });
};

// Liveness: confirms that the application process is running.
export const getLiveness = getHealth;

// Readiness: verifies that required dependencies are reachable.
export const getReadiness = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  const [databaseResult, redisResult] = await Promise.allSettled([
    pool.query("SELECT 1"),
    checkRateLimitRedis(),
  ]);

  const dependencies = {
    database: databaseResult.status === "fulfilled" ? "up" : "down",
    redis: redisResult.status === "fulfilled" ? "up" : "down",
  };

  const ready = Object.values(dependencies).every(
    (status) => status === "up",
  );

  res.status(ready ? 200 : 503).json({
    success: ready,
    status: ready ? "ready" : "not_ready",
    dependencies,
    timestamp: new Date().toISOString(),
  });
};