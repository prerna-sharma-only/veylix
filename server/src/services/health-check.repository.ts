import { pool } from "../config/db.js";
import type { HealthCheckResult } from "./health-check.service.js";

export const saveHealthCheck = async (
    serviceId: string,
    result: HealthCheckResult,
): Promise<void> => {
    await pool.query(
        `INSERT INTO health_checks (
        service_id,
        status,
        http_status_code,
        response_time_ms,
        error_message
    )
    VALUES ($1, $2, $3, $4, $5)`,
        [
            serviceId,
            result.status,
            result.httpStatusCode,
            result.responseTimeMs,
            result.errorMessage,
        ],
    );
};

export type ActiveService = {
    id: string;
    url: string;
    interval_seconds: number;
};

export const getActiveServices = async (): Promise<ActiveService[]> => {
    const result = await pool.query(
        `SELECT
      id,
      url,
      interval_seconds
    FROM services
    WHERE is_active = TRUE`
    );

    return result.rows;
};