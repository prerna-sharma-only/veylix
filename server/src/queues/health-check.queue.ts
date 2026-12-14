import { Queue } from "bullmq";
import { redisConnection } from "../config/redis.js";
import type { HealthCheckJobData } from "./health-check.types.js";

export const healthCheckQueue = new Queue<HealthCheckJobData>("health-checks", {
  connection: redisConnection,

  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});


//attempts: 3	- Initial attempt + up to two retries
// "type: ""exponential""" -	Retry delay increases exponentially
// delay: 2000	- Initial backoff delay is 2 seconds
// removeOnComplete: 100	- Retain the latest 100 completed jobs
// removeOnFail: 500	- Retain the latest 500 failed jobs
