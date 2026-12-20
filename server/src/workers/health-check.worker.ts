import { Worker } from "bullmq";
import { redisConnection } from "../config/redis.js";
import type { HealthCheckJobData } from "../queues/health-check.types.js";
import { checkEndpoint } from "../services/health-check.service.js";
import { processHealthCheck } from "../services/incident-processor.service.js";


const healthCheckWorker = new Worker<HealthCheckJobData>(
  "health-checks",

  async (job) => {
    console.log("Processing job:", job.id);

    const { serviceId, url } = job.data;

    console.log(`Checking service: ${serviceId}`);

    const result = await checkEndpoint(url);

    await processHealthCheck(
      serviceId,
      result.status,
      result.httpStatusCode,
      result.responseTimeMs,
      result.errorMessage,
    );

    console.log("Health check result:", result);

    // DOWN is a valid health-check result, not a job-processing failure.
    // The job should complete normally after saving the result.
    // if (result.status === "DOWN") {
    //   throw new Error(
    //     `Health check failed for service ${serviceId}: ${result.errorMessage ?? "Endpoint returned an unsuccessful status"
    //     }`,
    //   );
    // }

    // UP and DEGRADED results complete the job.
    return {
      serviceId,
      ...result,
    };
  },
  {
    connection: redisConnection,
    concurrency: 5, //This worker can process up to five jobs simultaneously. It does not mean five workers; it means one worker with a maximum of five concurrent jobs
  },
);

healthCheckWorker.on("completed", (job) => {
  console.log(`Job ${job.id} completed successfully`);
});

healthCheckWorker.on("failed", (job, error) => {
  console.error(`Job ${job?.id} failed:`, error.message);
});

console.log("Health check worker is running...");