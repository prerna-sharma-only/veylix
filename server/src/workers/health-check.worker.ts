
import { Worker, UnrecoverableError } from "bullmq";
import { redisConnection } from "../config/redis.js";
import type { HealthCheckJobData } from "../queues/health-check.types.js";
import { checkEndpoint } from "../services/health-check.service.js";
import { processHealthCheck } from "../services/incident-processor.service.js";

const WORKER_CONCURRENCY = 5;
const LOCK_DURATION_MS = 30_000;
const STALLED_INTERVAL_MS = 30_000;
const MAX_STALLED_COUNT = 2;

export const healthCheckWorker = new Worker<HealthCheckJobData>(
  "health-checks",
  async (job) => {
    const { serviceId, url } = job.data;

    const result = await checkEndpoint(url);

    try {
      await processHealthCheck(
        serviceId,
        result.status,
        result.httpStatusCode,
        result.responseTimeMs,
        result.errorMessage,
        job.id ?? null,
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Service not found"
      ) {
        throw new UnrecoverableError(
          "Service no longer exists. Skipping stale health-check job.",
        );
      }

      // Genuine processing failures should use BullMQ retries.
      throw error;
    }

    return {
      serviceId,
      status: result.status,
      httpStatusCode: result.httpStatusCode,
      responseTimeMs: result.responseTimeMs,
    };
  },
  {
    connection: redisConnection,
    concurrency: WORKER_CONCURRENCY,

    lockDuration: LOCK_DURATION_MS,
    stalledInterval: STALLED_INTERVAL_MS,
    maxStalledCount: MAX_STALLED_COUNT,
  },
);

healthCheckWorker.on("completed", (job) => {
  console.info("Health-check job completed.", {
    jobId: job.id,
    serviceId: job.data.serviceId,
  });
});

healthCheckWorker.on("failed", (job, error) => {
  console.error("Health-check job failed.", {
    jobId: job?.id ?? "unknown",
    serviceId: job?.data.serviceId ?? "unknown",
    attemptsMade: job?.attemptsMade ?? 0,
    maxAttempts: job?.opts.attempts ?? 0,
    error: error.message,
  });
});

healthCheckWorker.on("stalled", (jobId, previousState) => {
  console.error("Health-check job stalled and will be recovered by BullMQ.", {
    jobId,
    previousState,
  });
});

healthCheckWorker.on("error", (error) => {
  console.error("Health-check worker error:", error.message);
});

console.info("Health-check worker initialized.", {
  concurrency: WORKER_CONCURRENCY,
  lockDurationMs: LOCK_DURATION_MS,
  stalledIntervalMs: STALLED_INTERVAL_MS,
  maxStalledCount: MAX_STALLED_COUNT,
});
