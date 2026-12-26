import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import app from "../app.js";
import { pool } from "../config/db.js";
import { env } from "../config/env.js";
import { closeRateLimitRedis } from "../middlewares/rate-limit.middleware.js";
import { healthCheckQueue } from "../queues/health-check.queue.js";

let userId = "";
let token = "";
let serviceId = "";

const testEmail = "integration-test@veylix.local";
const testPassword = "VeylixTestPassword123!";

before(async () => {
  // Never allow this suite to run against a development database.
  if (env.NODE_ENV !== "test" || env.DB_NAME !== "veylix_test") {
    throw new Error(
      "Safety check failed: integration tests require NODE_ENV=test and DB_NAME=veylix_test.",
    );
  }

  await pool.query("SELECT 1");

  // Safe only because the database name was explicitly verified above.
  await pool.query("TRUNCATE TABLE users RESTART IDENTITY CASCADE");
});

after(async () => {
  try {
    if (env.NODE_ENV === "test" && env.DB_NAME === "veylix_test") {
      await pool.query(
        "TRUNCATE TABLE users RESTART IDENTITY CASCADE",
      );
    }
  } finally {
    await healthCheckQueue.close();
    await closeRateLimitRedis();
    await pool.end();
  }
});

test("Veylix API integration tests", async (t) => {
  await t.test("returns API health status", async () => {
    const response = await request(app).get("/api/health");

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.status, "alive");
    assert.ok(response.body.timestamp);
  });

  await t.test("returns successful liveness status", async () => {
    const response = await request(app).get("/api/health/live");

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.status, "alive");
  });

  await t.test("returns ready when database and Redis are available", async () => {
    const response = await request(app).get("/api/health/ready");

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.status, "ready");
    assert.equal(response.body.dependencies.database, "up");
    assert.equal(response.body.dependencies.redis, "up");
  });

  await t.test("assigns request ID to malformed JSON responses", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send('{"name":');

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.equal(
      response.body.message,
      "Request body contains invalid JSON",
    );

    assert.ok(response.headers["x-request-id"]);
  });
  await t.test("rejects unauthenticated access to protected routes", async () => {
    const response = await request(app).get("/api/services");

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
  });

  await t.test("rejects invalid registration data", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "X",
        email: "not-an-email",
        password: "short",
      });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(Array.isArray(response.body.errors));
  });

  await t.test("registers a new user", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Integration Tester",
        email: testEmail,
        password: testPassword,
      });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.email, testEmail);
    assert.ok(response.body.data.id);

    userId = response.body.data.id;
  });

  await t.test("rejects duplicate registration", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Integration Tester",
        email: testEmail,
        password: testPassword,
      });

    assert.equal(response.status, 409);
    assert.equal(response.body.success, false);
  });

  await t.test("logs in and returns a JWT", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: testEmail,
        password: testPassword,
      });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.email, testEmail);
    assert.equal(typeof response.body.data.token, "string");

    token = response.body.data.token;
  });

  await t.test("rejects invalid login credentials", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: testEmail,
        password: "IncorrectPassword123!",
      });

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
  });

  await t.test("rejects invalid pagination parameters", async () => {
    const response = await request(app)
      .get("/api/services?page=0&limit=10")
      .set("Authorization", `Bearer ${token}`);

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
  });

  await t.test("returns paginated service listings", async () => {
    await pool.query(
      `INSERT INTO services (user_id, name, url, interval_seconds)
       VALUES ($1, $2, $3, $4)`,
      [userId, "Integration Test Service", "https://example.com", 60],
    );

    const response = await request(app)
      .get("/api/services?page=1&limit=10")
      .set("Authorization", `Bearer ${token}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.ok(Array.isArray(response.body.data));
    assert.equal(response.body.data.length, 1);
    serviceId = response.body.data[0].id;
    assert.ok(serviceId);
    assert.equal(response.body.pagination.page, 1);
    assert.equal(response.body.pagination.limit, 10);
    assert.equal(response.body.pagination.total, 1);
    assert.equal(response.body.pagination.totalPages, 1);
  });


  await t.test("updates an existing service successfully", async () => {
    const response = await request(app)
      .patch(`/api/services/${serviceId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Updated Integration Service",
        url: "https://8.8.8.8/health",
        intervalSeconds: 120,
      });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(
      response.body.message,
      "Service updated successfully",
    );

    assert.equal(
      response.body.data.name,
      "Updated Integration Service",
    );
    assert.equal(
      response.body.data.url,
      "https://8.8.8.8/health",
    );
    assert.equal(
      response.body.data.interval_seconds,
      120,
    );
    assert.equal(response.body.data.id, serviceId);
  });

  await t.test("rejects private URLs when editing a service", async () => {
    const response = await request(app)
      .patch(`/api/services/${serviceId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Updated Integration Service",
        url: "http://127.0.0.1/health",
        intervalSeconds: 120,
      });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.match(response.body.message, /private|reserved/i);
  });

  await t.test("rejects invalid monitoring intervals when editing", async () => {
    const response = await request(app)
      .patch(`/api/services/${serviceId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Updated Integration Service",
        url: "https://8.8.8.8/health",
        intervalSeconds: 10,
      });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
  });

  await t.test("prevents another user from editing a service", async () => {
    const secondEmail = "another-integration-test@veylix.local";

    // Register another user.
    const registerResponse = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Another Tester",
        email: secondEmail,
        password: testPassword,
      });

    assert.equal(registerResponse.status, 201);

    // Login as the second user.
    const loginResponse = await request(app)
      .post("/api/auth/login")
      .send({
        email: secondEmail,
        password: testPassword,
      });

    assert.equal(loginResponse.status, 200);

    const secondUserToken = loginResponse.body.data.token;

    // Attempt to edit the first user's service.
    const response = await request(app)
      .patch(`/api/services/${serviceId}`)
      .set("Authorization", `Bearer ${secondUserToken}`)
      .send({
        name: "Unauthorized Update",
        url: "https://8.8.8.8/health",
        intervalSeconds: 120,
      });

    assert.equal(response.status, 404);
    assert.equal(response.body.success, false);

    // Confirm the original service was not modified.
    const serviceResult = await pool.query(
      `SELECT name
       FROM services
       WHERE id = $1 AND user_id = $2`,
      [serviceId, userId],
    );

    assert.equal(
      serviceResult.rows[0].name,
      "Updated Integration Service",
    );
  });


  await t.test("returns paginated simulation history", async () => {
    const response = await request(app)
      .get("/api/simulations?page=1&limit=10")
      .set("Authorization", `Bearer ${token}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.ok(Array.isArray(response.body.data));
    assert.equal(response.body.pagination.page, 1);
    assert.equal(response.body.pagination.limit, 10);
    assert.equal(response.body.pagination.total, 0);
    assert.equal(response.body.pagination.totalPages, 0);
  });

  await t.test("enforces authentication rate limiting", async () => {
    let rateLimitReached = false;

    // Previous authentication tests have already used five requests.
    // Continue until the configured limit is exceeded.
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await request(app)
        .post("/api/auth/login")
        .send({
          email: testEmail,
          password: "IncorrectPassword123!",
        });

      if (response.status === 429) {
        rateLimitReached = true;
        break;
      }
    }

    assert.equal(rateLimitReached, true);
  });
});