import { Worker } from "bullmq";
import { redisConnection } from "../config/redis.js";
import type { HealthCheckJobData } from "../queues/health-check.types.js";
import { checkEndpoint } from "../services/health-check.service.js";
import { processHealthCheck } from "../services/incident-processor.service.js";

export const healthCheckWorker = new Worker<HealthCheckJobData>(
  "health-checks",
  async (job) => {
    const { serviceId, url } = job.data;
    const result = await checkEndpoint(url);

    await processHealthCheck(
      serviceId,
      result.status,
      result.httpStatusCode,
      result.responseTimeMs,
      result.errorMessage,
      job.id ?? null,
    );

    return { serviceId, ...result };
  },
  {
    connection: redisConnection,
    concurrency: 5,
  },
);

healthCheckWorker.on("completed", (job) => {
  console.info(`Health-check job ${job.id} completed.`);
});

healthCheckWorker.on("failed", (job, error) => {
  console.error(
    `Health-check job ${job?.id ?? "unknown"} failed:`,
    error.message,
  );
});

healthCheckWorker.on("error", (error) => {
  console.error("Health-check worker error:", error.message);
});

console.info("Health-check worker initialized.");