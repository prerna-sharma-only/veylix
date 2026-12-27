
import type { RedisOptions } from "bullmq";
import { env } from "./env.js";

export const redisConnection: RedisOptions = {
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
  ...(env.redisTls ? { tls: {} } : {}),
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
};
