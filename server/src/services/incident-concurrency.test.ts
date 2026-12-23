

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { pool } from "../config/db.js";
import { processHealthCheck } from "./incident-processor.service.js";

after(async () => {
  await pool.end();
});

test("incident processor handles concurrent checks and rolls back failures", async () => {
  const email = `veylix-test-${randomUUID()}@example.test`;
  let userId: string | undefined;
  let serviceId: string | undefined;

  try {
    // Create an isolated test user.
    const userResult = await pool.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id`,
      ["Veylix Integration Test", email, "test-only-not-a-real-password"],
    );

    userId = userResult.rows[0].id;

    // Keep the service inactive so BullMQ does not monitor it.
    const serviceResult = await pool.query(
      `INSERT INTO services
         (user_id, name, url, interval_seconds, is_active)
       VALUES ($1, $2, $3, $4, FALSE)
       RETURNING id`,
      [userId, "Concurrency Test Service", "https://example.test", 60],
    );

    serviceId = serviceResult.rows[0].id;

    // Ten checks execute concurrently against the same service.
    await Promise.all(
      Array.from({ length: 10 }, () =>
        processHealthCheck(
          serviceId!,
          "DOWN",
          500,
          120,
          "Simulated integration-test failure",
        ),
      ),
    );

    const concurrentResult = await pool.query(
      `SELECT
         s.consecutive_failures,
         s.consecutive_successes,
         (SELECT COUNT(*) FROM health_checks WHERE service_id = s.id) AS check_count,
         (SELECT COUNT(*) FROM incidents
          WHERE service_id = s.id
          AND status IN ('OPEN', 'RECOVERING')) AS unresolved_count,
         (SELECT COUNT(*) FROM incidents
          WHERE service_id = s.id) AS incident_count
       FROM services s
       WHERE s.id = $1`,
      [serviceId],
    );

    const concurrent = concurrentResult.rows[0];

    assert.equal(Number(concurrent.consecutive_failures), 10);
    assert.equal(Number(concurrent.consecutive_successes), 0);
    assert.equal(Number(concurrent.check_count), 10);
    assert.equal(Number(concurrent.unresolved_count), 1);
    assert.equal(Number(concurrent.incident_count), 1);

    console.log("PASS: 10 concurrent failures created exactly one incident.");

    // First success starts recovery; second success resolves it.
    await processHealthCheck(serviceId!, "UP", 200, 100, null);
    await processHealthCheck(serviceId!, "UP", 200, 100, null);

    const recoveryResult = await pool.query(
      `SELECT
         s.consecutive_failures,
         s.consecutive_successes,
         i.status,
         i.resolved_at
       FROM services s
       JOIN incidents i ON i.service_id = s.id
       WHERE s.id = $1`,
      [serviceId],
    );

    const recovery = recoveryResult.rows[0];

    assert.equal(Number(recovery.consecutive_failures), 0);
    assert.equal(Number(recovery.consecutive_successes), 2);
    assert.equal(recovery.status, "RESOLVED");
    assert.ok(recovery.resolved_at);

    console.log("PASS: incident recovered and resolved after two UP checks.");

    // A retried BullMQ job must not create a duplicate health check.
    const retryJobId = `retry-test-${randomUUID()}`;

    await processHealthCheck(
      serviceId!,
      "DOWN",
      500,
      120,
      "Retry idempotency test",
      retryJobId,
    );

    await processHealthCheck(
      serviceId!,
      "DOWN",
      500,
      120,
      "Retry idempotency test",
      retryJobId,
    );

    const idempotencyResult = await pool.query(
      `SELECT
         s.consecutive_failures,
         (SELECT COUNT(*) FROM health_checks
          WHERE service_id = s.id AND job_id = $2) AS matching_checks
       FROM services s
       WHERE s.id = $1`,
      [serviceId, retryJobId],
    );

    assert.equal(Number(idempotencyResult.rows[0].consecutive_failures), 1);
    assert.equal(Number(idempotencyResult.rows[0].matching_checks), 1);

    console.log("PASS: duplicate BullMQ job delivery was ignored.");



    // An invalid health-check insert must roll back all transaction changes.
    const beforeRollback = await pool.query(
      `SELECT
         s.consecutive_failures,
         s.consecutive_successes,
         (SELECT COUNT(*) FROM health_checks WHERE service_id = s.id) AS check_count,
         (SELECT COUNT(*) FROM incidents WHERE service_id = s.id) AS incident_count
       FROM services s
       WHERE s.id = $1`,
      [serviceId],
    );

    await assert.rejects(
      processHealthCheck(
        serviceId!,
        "DOWN",
        500,
        -1,
        "This transaction must roll back",
      ),
    );

    const afterRollback = await pool.query(
      `SELECT
         s.consecutive_failures,
         s.consecutive_successes,
         (SELECT COUNT(*) FROM health_checks WHERE service_id = s.id) AS check_count,
         (SELECT COUNT(*) FROM incidents WHERE service_id = s.id) AS incident_count
       FROM services s
       WHERE s.id = $1`,
      [serviceId],
    );

    assert.deepEqual(
      afterRollback.rows[0],
      beforeRollback.rows[0],
    );

    console.log("PASS: invalid health check rolled back without partial changes.");
  } finally {
    // Remove only this test's records.
    if (serviceId) {
      await pool.query("DELETE FROM simulation_runs WHERE service_id = $1", [serviceId]);
      await pool.query("DELETE FROM health_checks WHERE service_id = $1", [serviceId]);
      await pool.query("DELETE FROM incidents WHERE service_id = $1", [serviceId]);
      await pool.query("DELETE FROM services WHERE id = $1", [serviceId]);
    }

    if (userId) {
      await pool.query("DELETE FROM users WHERE id = $1", [userId]);
    }
  }
});
