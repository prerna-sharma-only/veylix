import type { Server } from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import { pool, testDatabaseConnection } from "./config/db.js";
import { healthCheckQueue } from "./queues/health-check.queue.js";
import { initializeHealthCheckSchedulers } from "./workers/health-check.scheduler.js";
import { healthCheckWorker } from "./workers/health-check.worker.js";

let httpServer: Server | undefined;
let shuttingDown = false;

const closeHttpServer = async (): Promise<void> => {
  if (!httpServer || !httpServer.listening) return;

  await new Promise<void>((resolve, reject) => {
    httpServer!.close((error) => error ? reject(error) : resolve());
  });
};

const shutdown = async (signal: string): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;

  console.info(`Received ${signal}; shutting down Veylix gracefully...`);

  const forceExit = setTimeout(() => {
    console.error("Graceful shutdown timed out; forcing process exit.");
    process.exit(1);
  }, 15_000);
  forceExit.unref();

  try {
    await closeHttpServer();
    await healthCheckWorker.close();
    await healthCheckQueue.close();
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

const startServer = async (): Promise<void> => {
  try {
    await testDatabaseConnection();
    await healthCheckQueue.waitUntilReady();
    await healthCheckWorker.waitUntilReady();
    await initializeHealthCheckSchedulers();

    httpServer = app.listen(env.PORT, () => {
      console.info(`Veylix API listening on http://localhost:${env.PORT}`);
      console.info(`Environment: ${env.NODE_ENV}`);
    });

    httpServer.on("error", (error) => {
      console.error("HTTP server error:", error);
      void shutdown("server error");
    });
  } catch (error) {
    console.error("Veylix startup failed:", error);
    await Promise.allSettled([
      healthCheckWorker.close(),
      healthCheckQueue.close(),
      pool.end(),
    ]);
    process.exit(1);
  }
};

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

void startServer();
