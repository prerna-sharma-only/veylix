
import { Redis } from "ioredis";
import { rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import type { RedisReply } from "rate-limit-redis";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";

const redis = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
  maxRetriesPerRequest: 1,
  enableReadyCheck: true,
  lazyConnect: true,
});

redis.on("error", (error: Error) => {
  logger.error("rate_limit_redis_connection_error", {
    errorMessage: error.message,
  });
});

redis.on("ready", () => {
  logger.info("rate_limit_redis_connected");
});

redis.on("close", () => {
  logger.warn("rate_limit_redis_connection_closed");
});

const createStore = (prefix: string): RedisStore =>
  new RedisStore({
    prefix,
    sendCommand: async (...args: string[]): Promise<RedisReply> => {
      const [command, ...commandArgs] = args;

      if (!command) {
        throw new Error("Redis command cannot be empty");
      }

      const result = await redis.call(command, ...commandArgs);

      return result as RedisReply;
    },
  });

const createPrefix = (name: string): string =>
  env.NODE_ENV === "test"
    ? `veylix:test:${process.pid}:rl:${name}:`
    : `veylix:rl:${name}:`;

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  passOnStoreError: true,
  store: createStore(createPrefix("api")),
  skip: (req) => req.method === "OPTIONS",
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  passOnStoreError: false,
  store: createStore(createPrefix("auth")),
  skip: (req) => req.method === "OPTIONS",
  message: {
    success: false,
    message: "Too many authentication attempts. Please try again later.",
  },
});

export const checkRateLimitRedis = async (): Promise<void> => {
  const result = await redis.ping();

  if (result !== "PONG") {
    throw new Error("Redis health check failed");
  }
};

export const closeRateLimitRedis = async (): Promise<void> => {
  if (redis.status !== "end") {
    redis.disconnect();
  }
};
