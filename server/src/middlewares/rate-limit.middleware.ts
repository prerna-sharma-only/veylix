
import { Redis } from "ioredis";
import { rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import type { RedisReply } from "rate-limit-redis";
import { env } from "../config/env.js";

const redis = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
  maxRetriesPerRequest: 1,
  enableReadyCheck: true,
});

redis.on("error", (error: Error) => {
  console.error("Rate-limit Redis connection error:", error.message);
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

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  store: createStore(
    env.NODE_ENV === "test"
      ? `veylix:test:${process.pid}:rl:api:`
      : "veylix:rl:api:",
  ),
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
  store: createStore(
    env.NODE_ENV === "test"
      ? `veylix:test:${process.pid}:rl:auth:`
      : "veylix:rl:auth:",
  ),
  skip: (req) => req.method === "OPTIONS",
  message: {
    success: false,
    message: "Too many authentication attempts. Please try again later.",
  },
});

export const closeRateLimitRedis = async (): Promise<void> => {
  redis.disconnect();
};
