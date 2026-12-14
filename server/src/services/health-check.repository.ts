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