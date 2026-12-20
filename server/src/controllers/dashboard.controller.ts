
import type { Request, Response, NextFunction } from "express";
import { pool } from "../config/db.js";

export const getDashboard = async (
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = res.locals.userId;

    // Fetch the user's services with their latest check and 24-hour metrics.
    const servicesResult = await pool.query(
      `SELECT
        s.id,
        s.name,
        s.url,
        s.interval_seconds,
        s.is_active,
        latest.status AS latest_status,
        latest.response_time_ms AS latest_response_time_ms,
        latest.checked_at AS last_checked_at,
        COALESCE(metrics.total_checks, 0)::int AS total_checks,
        COALESCE(metrics.up_checks, 0)::int AS up_checks,
        ROUND(
          100.0 * COALESCE(metrics.up_checks, 0)
          / NULLIF(metrics.total_checks, 0),
          2
        ) AS uptime_percentage,
        ROUND(metrics.average_response_time)::int AS average_response_time_ms
      FROM services s

      LEFT JOIN LATERAL (
        SELECT status, response_time_ms, checked_at
        FROM health_checks
        WHERE service_id = s.id
        ORDER BY checked_at DESC
        LIMIT 1
      ) latest ON TRUE

      LEFT JOIN LATERAL (
        SELECT
          COUNT(*) AS total_checks,
          COUNT(*) FILTER (WHERE status = 'UP') AS up_checks,
          AVG(response_time_ms) FILTER (
            WHERE status IN ('UP', 'DEGRADED')
          ) AS average_response_time
        FROM health_checks
        WHERE service_id = s.id
          AND checked_at >= NOW() - INTERVAL '24 hours'
      ) metrics ON TRUE

      WHERE s.user_id = $1
      ORDER BY s.created_at DESC`,
      [userId],
    );

    // Fetch active incidents belonging to the authenticated user.
    const incidentsResult = await pool.query(
      `SELECT
        i.id,
        i.service_id,
        s.name AS service_name,
        i.title,
        i.description,
        i.status,
        i.started_at,
        i.updated_at
      FROM incidents i
      INNER JOIN services s ON s.id = i.service_id
      WHERE s.user_id = $1
        AND i.status IN ('OPEN', 'RECOVERING')
      ORDER BY i.started_at DESC
      LIMIT 10`,
      [userId],
    );

    // Fetch recent health checks for the response-time chart.
    const checksResult = await pool.query(
      `SELECT
        h.id,
        h.service_id,
        s.name AS service_name,
        h.status,
        h.response_time_ms,
        h.http_status_code,
        h.checked_at
      FROM health_checks h
      INNER JOIN services s ON s.id = h.service_id
      WHERE s.user_id = $1
        AND h.checked_at >= NOW() - INTERVAL '24 hours'
      ORDER BY h.checked_at DESC
      LIMIT 100`,
      [userId],
    );

    const services = servicesResult.rows.map((service) => {
      let status = "UNKNOWN";

      if (!service.is_active) {
        status = "PAUSED";
      } else if (service.latest_status) {
        status = service.latest_status;
      }

      return {
        ...service,
        status,
      };
    });

    const activeServices = services.filter(
      (service) => service.is_active,
    );

    const operationalServices = activeServices.filter(
      (service) => service.status === "UP",
    ).length;

    const totalChecks = services.reduce(
      (sum, service) => sum + service.total_checks,
      0,
    );

    const totalUpChecks = services.reduce(
      (sum, service) => sum + service.up_checks,
      0,
    );

    const averageUptime =
      totalChecks > 0
        ? Number(((totalUpChecks / totalChecks) * 100).toFixed(2))
        : null;

    const latencyValues = services
      .map((service) => service.average_response_time_ms)
      .filter((value) => value !== null);

    const averageResponseTime =
      latencyValues.length > 0
        ? Math.round(
            latencyValues.reduce((sum, value) => sum + value, 0) /
              latencyValues.length,
          )
        : null;

    res.status(200).json({
      success: true,
      message: "Dashboard data retrieved successfully",
      data: {
        metrics: {
          totalServices: services.length,
          activeServices: activeServices.length,
          operationalServices,
          activeIncidents: incidentsResult.rows.length,
          averageUptime,
          averageResponseTime,
        },
        services,
        incidents: incidentsResult.rows,
        recentChecks: checksResult.rows.reverse(),
      },
    });
  } catch (error) {
    next(error);
  }
};
