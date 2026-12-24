
import express from "express";
import { createServer } from "node:http";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { getReadiness } from "../controllers/health.controller.js";
import {
  apiRateLimiter,
  authRateLimiter,
  closeRateLimitRedis,
} from "../middlewares/rate-limit.middleware.js";

const app = express();

app.get("/api-probe", apiRateLimiter, (_req, res) => {
  res.status(200).json({ success: true });
});

app.post("/auth-probe", authRateLimiter, (_req, res) => {
  res.status(200).json({ success: true });
});
app.get("/ready-probe", getReadiness);

// Fail-closed errors must not reach the protected route.
app.use(
  (
    error: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    res.status(503).json({
      success: false,
      message: "Rate-limit service unavailable",
    });
  },
);

const server = createServer(app);

const baseUrl = await new Promise<string>((resolve) => {
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Could not determine test server port");
    }
    resolve(`http://127.0.0.1:${address.port}`);
  });
});

test("API limiter fails open when Redis is unavailable", async () => {
  const response = await fetch(`${baseUrl}/api-probe`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
});

test("Authentication limiter fails closed when Redis is unavailable", async () => {
  const response = await fetch(`${baseUrl}/auth-probe`, {
    method: "POST",
  });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    success: false,
    message: "Rate-limit service unavailable",
  });
});
test("Readiness fails when Redis is unavailable", async () => {
  const response = await fetch(`${baseUrl}/ready-probe`);

  assert.equal(response.status, 503);

  const body = await response.json();

  assert.equal(body.success, false);
  assert.equal(body.status, "not_ready");
  assert.equal(body.dependencies.redis, "down");
  assert.equal(body.dependencies.database, "up");
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });

  await closeRateLimitRedis();
});
