
import { pool } from "../config/db.js";
import type { CreateSimulationInput } from "../validators/simulation.validator.js";
import { emitToUser } from "../realtime/socket.server.js";

type SimulationResult = {
  scenarioType: CreateSimulationInput["scenarioType"];
  status: "UP" | "DOWN" | "DEGRADED";
  httpStatusCode: number | null;
  responseTimeMs: number;
  errorMessage: string | null;
  simulated: true;
  details: string;
};

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const executeScenario = async (
  scenarioType: CreateSimulationInput["scenarioType"],
): Promise<SimulationResult> => {
  switch (scenarioType) {
    case "HTTP_200":
      return {
        scenarioType,
        status: "UP",
        httpStatusCode: 200,
        responseTimeMs: 85,
        errorMessage: null,
        simulated: true,
        details: "The simulated endpoint recovered successfully.",
      };

    case "HTTP_500":
      return {
        scenarioType,
        status: "DOWN",
        httpStatusCode: 500,
        responseTimeMs: 120,
        errorMessage: "HTTP 500 Internal Server Error",
        simulated: true,
        details: "The simulated endpoint returned an internal server error.",
      };

    case "SLOW_RESPONSE":
      await delay(2500);
      return {
        scenarioType,
        status: "DEGRADED",
        httpStatusCode: 200,
        responseTimeMs: 2500,
        errorMessage: null,
        simulated: true,
        details: "The simulated endpoint responded slower than the 2000ms threshold.",
      };

    case "UNAVAILABLE":
      return {
        scenarioType,
        status: "DOWN",
        httpStatusCode: null,
        responseTimeMs: 0,
        errorMessage: "Simulated connection failure",
        simulated: true,
        details: "The simulated endpoint is unavailable.",
      };

    case "INTERMITTENT": {
      const failed = Math.random() < 0.5;

      return {
        scenarioType,
        status: failed ? "DOWN" : "UP",
        httpStatusCode: failed ? 503 : 200,
        responseTimeMs: failed ? 100 : 350,
        errorMessage: failed ? "Simulated intermittent failure" : null,
        simulated: true,
        details: failed
          ? "The simulated endpoint experienced a temporary failure."
          : "The simulated endpoint recovered successfully.",
      };
    }
  }
};

export const createSimulation = async (
  userId: string,
  input: CreateSimulationInput,
) => {
  const { serviceId, scenarioType } = input;

  // Verify service ownership before creating a simulation.
  const serviceResult = await pool.query(
    `SELECT id
     FROM services
     WHERE id = $1 AND user_id = $2`,
    [serviceId, userId],
  );

  if (serviceResult.rows.length === 0) {
    const error = new Error("Service not found");
    Object.assign(error, { statusCode: 404 });
    throw error;
  }

  // Create an isolated simulation record.
  const runResult = await pool.query(
    `INSERT INTO simulation_runs
      (user_id, service_id, scenario_type, status, started_at)
     VALUES ($1, $2, $3, 'RUNNING', NOW())
     RETURNING id, user_id, service_id, scenario_type,
               status, started_at, created_at`,
    [userId, serviceId, scenarioType],
  );

  const simulationRun = runResult.rows[0];

  try {
    const result = await executeScenario(scenarioType);

    // IMPORTANT:
    // Simulation results must never enter the real health-check
    // or incident-processing pipeline.

    const completedResult = await pool.query(
      `UPDATE simulation_runs
   SET status = 'COMPLETED',
       completed_at = NOW(),
       result = $1::jsonb
   WHERE id = $2
   RETURNING id, service_id, scenario_type, status,
             started_at, completed_at, result, created_at`,
      [JSON.stringify(result), simulationRun.id],
    );

    const completedSimulation = completedResult.rows[0];

    try {
      emitToUser(userId, "simulation:completed", {
        simulationId: completedSimulation.id,
        serviceId: completedSimulation.service_id,
        scenarioType: completedSimulation.scenario_type,
        status: "COMPLETED",
        completedAt: new Date(completedSimulation.completed_at).toISOString(),
      });
    } catch (eventError) {
      console.error("Failed to publish simulation completion event:", eventError);
    }

    return completedSimulation;
  } catch (error) {
    const failedResult = await pool.query(
      `UPDATE simulation_runs
   SET status = 'FAILED',
       completed_at = NOW(),
       result = $1::jsonb
   WHERE id = $2
   RETURNING id, service_id, scenario_type, status, completed_at`,
      [
        JSON.stringify({
          error: error instanceof Error ? error.message : "Unknown error",
        }),
        simulationRun.id,
      ],
    );

    const failedSimulation = failedResult.rows[0];

    try {
      if (failedSimulation) {
        emitToUser(userId, "simulation:completed", {
          simulationId: failedSimulation.id,
          serviceId: failedSimulation.service_id,
          scenarioType: failedSimulation.scenario_type,
          status: "FAILED",
          completedAt: new Date(failedSimulation.completed_at).toISOString(),
        });
      }
    } catch (eventError) {
      console.error("Failed to publish simulation failure event:", eventError);
    }

    throw error;
  }
};

export const getSimulationHistory = async (
  userId: string,
  page: number,
  limit: number,
) => {
  const offset = (page - 1) * limit;

  const [countResult, simulationsResult] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total
       FROM simulation_runs
       WHERE user_id = $1`,
      [userId],
    ),

    pool.query(
      `SELECT
         id, service_id, scenario_type, status,
         started_at, completed_at, result, created_at
       FROM simulation_runs
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset],
    ),
  ]);

  return {
    simulations: simulationsResult.rows,
    total: countResult.rows[0].total,
  };
};
