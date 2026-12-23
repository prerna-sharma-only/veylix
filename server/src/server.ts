
import { createServer, type Server } from "node:http";

import app from "./app.js";
import { env } from "./config/env.js";
import { pool, testDatabaseConnection } from "./config/db.js";
import { healthCheckQueue } from "./queues/health-check.queue.js";
import {
  initializeHealthCheckSchedulers,
  reconcileHealthCheckSchedulers,
} from "./workers/health-check.scheduler.js";
import { healthCheckWorker } from "./workers/health-check.worker.js";
import { closeRateLimitRedis } from "./middlewares/rate-limit.middleware.js";
import {
  closeSocketServer,
  initializeSocketServer,
} from "./realtime/socket.server.js";

let httpServer: Server | undefined;
let shuttingDown = false;
let reconciliationTimer: NodeJS.Timeout | undefined;
let reconciliationRunning = false;

const closeHttpServer = async (): Promise<void> => {
  if (!httpServer?.listening) return;

  await new Promise<void>((resolve, reject) => {
    httpServer!.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
};

const shutdown = async (signal: string): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;

  if (reconciliationTimer) {
    clearInterval(reconciliationTimer);
  }

  console.info(`Received ${signal}; shutting down Veylix gracefully...`);

  const forceExit = setTimeout(() => {
    console.error("Graceful shutdown timed out; forcing process exit.");
    process.exit(1);
  }, 15_000);

  forceExit.unref();

  try {
    await closeSocketServer();
    await closeHttpServer();
    await healthCheckWorker.close();
    await healthCheckQueue.close();
    await closeRateLimitRedis();
    await pool.end();

    clearTimeout(forceExit);
    console.info("Veylix shutdown completed.");
    process.exit(0);
  } catch (error) {
    clearTimeout(forceExit);
    console.error("Error during graceful shutdown:", error);
    process.exit(1);
  }
};

const startSchedulerReconciliation = (): void => {
  reconciliationTimer = setInterval(() => {
    if (shuttingDown || reconciliationRunning) return;

    reconciliationRunning = true;

    void reconcileHealthCheckSchedulers()
      .catch((error) => {
        console.error("Scheduler reconciliation failed:", error);
      })
      .finally(() => {
        reconciliationRunning = false;
      });
  }, 60_000);

  reconciliationTimer.unref();
};

const startServer = async (): Promise<void> => {
  try {
    await testDatabaseConnection();
    await healthCheckQueue.waitUntilReady();
    await healthCheckWorker.waitUntilReady();
    await initializeHealthCheckSchedulers();

    httpServer = createServer(app);

    await initializeSocketServer(httpServer);

    startSchedulerReconciliation();

    httpServer.listen(env.PORT, () => {
      console.info(`Veylix API listening on http://localhost:${env.PORT}`);
      console.info(`Environment: ${env.NODE_ENV}`);
      console.info("Real-time communication is enabled.");
    });

    httpServer.on("error", (error) => {
      console.error("HTTP server error:", error);
      void shutdown("server error");
    });
  } catch (error) {
    console.error("Veylix startup failed:", error);

    await Promise.allSettled([
      closeSocketServer(),
      healthCheckWorker.close(),
      healthCheckQueue.close(),
      closeRateLimitRedis(),
      pool.end(),
    ]);

    await closeHttpServer();

    process.exit(1);
  }
};

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

void startServer();
