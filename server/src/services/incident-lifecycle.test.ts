
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { evaluateIncidentLifecycle } from "./incident-lifecycle.service.js";

describe("Incident lifecycle", () => {
  it("creates an incident after two consecutive failures", () => {
    const first = evaluateIncidentLifecycle({
      checkStatus: "DOWN",
      consecutiveFailures: 0,
      consecutiveSuccesses: 0,
      currentIncidentStatus: null,
    });

    assert.equal(first.incidentAction, "NONE");
    assert.equal(first.consecutiveFailures, 1);

    const second = evaluateIncidentLifecycle({
      checkStatus: "DOWN",
      consecutiveFailures: first.consecutiveFailures,
      consecutiveSuccesses: first.consecutiveSuccesses,
      currentIncidentStatus: null,
    });

    assert.equal(second.incidentAction, "CREATE");
    assert.equal(second.consecutiveFailures, 2);
  });

  it("starts recovery after an UP check", () => {
    const result = evaluateIncidentLifecycle({
      checkStatus: "UP",
      consecutiveFailures: 2,
      consecutiveSuccesses: 0,
      currentIncidentStatus: "OPEN",
    });

    assert.equal(result.incidentAction, "START_RECOVERY");
    assert.equal(result.consecutiveFailures, 0);
    assert.equal(result.consecutiveSuccesses, 1);
  });

  it("resolves an incident after two successful recovery checks", () => {
    const result = evaluateIncidentLifecycle({
      checkStatus: "UP",
      consecutiveFailures: 0,
      consecutiveSuccesses: 1,
      currentIncidentStatus: "RECOVERING",
    });

    assert.equal(result.incidentAction, "RESOLVE");
    assert.equal(result.consecutiveSuccesses, 2);
  });

  it("reopens an incident when failure occurs during recovery", () => {
    const result = evaluateIncidentLifecycle({
      checkStatus: "DOWN",
      consecutiveFailures: 0,
      consecutiveSuccesses: 1,
      currentIncidentStatus: "RECOVERING",
    });

    assert.equal(result.incidentAction, "REOPEN");
    assert.equal(result.consecutiveFailures, 1);
    assert.equal(result.consecutiveSuccesses, 0);
  });

  it("does not create an incident after a single failure", () => {
    const result = evaluateIncidentLifecycle({
      checkStatus: "DOWN",
      consecutiveFailures: 0,
      consecutiveSuccesses: 0,
      currentIncidentStatus: null,
    });

    assert.equal(result.incidentAction, "NONE");
  });

  it("resets both counters for a degraded check", () => {
    const result = evaluateIncidentLifecycle({
      checkStatus: "DEGRADED",
      consecutiveFailures: 1,
      consecutiveSuccesses: 1,
      currentIncidentStatus: null,
    });

    assert.equal(result.incidentAction, "NONE");
    assert.equal(result.consecutiveFailures, 0);
    assert.equal(result.consecutiveSuccesses, 0);
  });
});
