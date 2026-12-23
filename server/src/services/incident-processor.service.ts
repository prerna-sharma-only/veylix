
import { pool } from "../config/db.js";
import { emitToUser } from "../realtime/socket.server.js";
import { evaluateIncidentLifecycle } from "./incident-lifecycle.service.js";
import type { CheckStatus } from "./incident-lifecycle.service.js";

export const processHealthCheck = async (
  serviceId: string,
  checkStatus: CheckStatus,
  httpStatusCode: number | null,
  responseTimeMs: number,
  errorMessage: string | null,
): Promise<void> => {
  const client = await pool.connect();

  let userId: string;
  let incidentId: string | null = null;
  let incidentAction:
    | "NONE"
    | "CREATE"
    | "START_RECOVERY"
    | "REOPEN"
    | "RESOLVE" = "NONE";

  try {
    await client.query("BEGIN");

    const serviceResult = await client.query(
      `SELECT
         id,
         user_id,
         consecutive_failures,
         consecutive_successes
       FROM services
       WHERE id = $1
       FOR UPDATE`,
      [serviceId],
    );

    if (serviceResult.rows.length === 0) {
      throw new Error("Service not found");
    }

    const service = serviceResult.rows[0];
    userId = service.user_id;

    const incidentResult = await client.query(
      `SELECT id, status
       FROM incidents
       WHERE service_id = $1
         AND status IN ('OPEN', 'RECOVERING')
       FOR UPDATE`,
      [serviceId],
    );

    const currentIncident = incidentResult.rows[0] ?? null;

    const lifecycleResult = evaluateIncidentLifecycle({
      checkStatus,
      consecutiveFailures: service.consecutive_failures,
      consecutiveSuccesses: service.consecutive_successes,
      currentIncidentStatus: currentIncident?.status ?? null,
    });

    await client.query(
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
        checkStatus,
        httpStatusCode,
        responseTimeMs,
        errorMessage,
      ],
    );

    await client.query(
      `UPDATE services
       SET consecutive_failures = $1,
           consecutive_successes = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [
        lifecycleResult.consecutiveFailures,
        lifecycleResult.consecutiveSuccesses,
        serviceId,
      ],
    );

    incidentAction = lifecycleResult.incidentAction;
    incidentId = currentIncident?.id ?? null;

    switch (incidentAction) {
      case "CREATE": {
        const createdIncident = await client.query(
          `INSERT INTO incidents (
             service_id,
             status,
             title,
             description
           )
           VALUES ($1, 'OPEN', $2, $3)
           RETURNING id`,
          [serviceId, "Service is unavailable", errorMessage],
        );

        incidentId = createdIncident.rows[0].id;
        break;
      }

      case "START_RECOVERY":
        if (!currentIncident) {
          throw new Error("Cannot start recovery: incident not found");
        }

        await client.query(
          `UPDATE incidents
           SET status = 'RECOVERING',
               updated_at = NOW()
           WHERE id = $1`,
          [currentIncident.id],
        );
        break;

      case "REOPEN":
        if (!currentIncident) {
          throw new Error("Cannot reopen: incident not found");
        }

        await client.query(
          `UPDATE incidents
           SET status = 'OPEN',
               resolved_at = NULL,
               updated_at = NOW()
           WHERE id = $1`,
          [currentIncident.id],
        );
        break;

      case "RESOLVE":
        if (!currentIncident) {
          throw new Error("Cannot resolve: incident not found");
        }

        await client.query(
          `UPDATE incidents
           SET status = 'RESOLVED',
               resolved_at = NOW(),
               updated_at = NOW()
           WHERE id = $1`,
          [currentIncident.id],
        );
        break;

      case "NONE":
        break;
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  // Publish only after the PostgreSQL transaction commits.
  const checkedAt = new Date().toISOString();

  try {
    emitToUser(userId!, "health_check:created", {
      serviceId,
      status: checkStatus,
      httpStatusCode,
      responseTimeMs,
      checkedAt,
    });

    if (incidentAction !== "NONE" && incidentId) {
      const status =
        incidentAction === "CREATE" || incidentAction === "REOPEN"
          ? "OPEN"
          : incidentAction === "START_RECOVERY"
            ? "RECOVERING"
            : "RESOLVED";

      emitToUser(userId!, "incident:updated", {
        serviceId,
        incidentId,
        status,
        action: incidentAction,
        updatedAt: checkedAt,
      });
    }
  } catch (error) {
    // A notification failure must not cause a committed health check
    // to be retried and inserted a second time.
    console.error("Failed to publish health-check events:", error);
  }
};
