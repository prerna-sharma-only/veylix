
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { healthCheckQueue } from "./health-check.queue.js";
import {
  syncServiceScheduler,
  removeServiceScheduler,
} from "../workers/health-check.scheduler.js";

after(async () => {
  await healthCheckQueue.close();
});

test("scheduler upsert prevents duplicates and updates intervals", async () => {
  const serviceId = randomUUID();
  const schedulerId = `health-check:${serviceId}`;

  try {
    await syncServiceScheduler({
      id: serviceId,
      url: "https://example.com",
      interval_seconds: 60,
    });

    await syncServiceScheduler({
      id: serviceId,
      url: "https://example.com",
      interval_seconds: 120,
    });

    const schedulers = await healthCheckQueue.getJobSchedulers(0, -1, true);
    const matching = schedulers.filter(
      (scheduler) => scheduler.key === schedulerId,
    );

    assert.equal(matching.length, 1);
    assert.equal(matching[0].every, 120_000);

    console.log("PASS: repeated scheduler upsert creates no duplicates.");

    await removeServiceScheduler(serviceId);

    const afterRemoval = await healthCheckQueue.getJobSchedulers(0, -1, true);

    assert.equal(
      afterRemoval.some((scheduler) => scheduler.key === schedulerId),
      false,
    );

    console.log("PASS: scheduler removal works.");
  } finally {
    await removeServiceScheduler(serviceId);
  }
});
