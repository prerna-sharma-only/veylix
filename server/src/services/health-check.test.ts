
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { checkEndpoint } from "./health-check.service.js";

describe("Health check endpoint security", () => {
  it("blocks localhost", async () => {
    const result = await checkEndpoint("http://localhost:3000");

    assert.equal(result.status, "DOWN");
    assert.match(result.errorMessage ?? "", /Local and internal hostnames are not allowed/);
  });

  it("blocks IPv4 loopback addresses", async () => {
    const result = await checkEndpoint("http://127.0.0.1");

    assert.equal(result.status, "DOWN");
    assert.match(result.errorMessage ?? "", /private or reserved IP address/i);
  });

  it("blocks private network addresses", async () => {
    const result = await checkEndpoint("http://192.168.1.1");

    assert.equal(result.status, "DOWN");
    assert.match(result.errorMessage ?? "", /private or reserved IP address/i);
  });

  it("blocks IPv6 loopback addresses", async () => {
    const result = await checkEndpoint("http://[::1]");

    assert.equal(result.status, "DOWN");
    assert.match(result.errorMessage ?? "", /private or reserved IP address/i);
  });

  it("blocks non-HTTP protocols", async () => {
    const result = await checkEndpoint("file:///etc/passwd");

    assert.equal(result.status, "DOWN");
    assert.match(result.errorMessage ?? "", /Only HTTP and HTTPS endpoints are allowed/);
  });

  it("blocks URLs containing credentials", async () => {
    const result = await checkEndpoint(
      "https://username:password@example.com",
    );

    assert.equal(result.status, "DOWN");
    assert.match(result.errorMessage ?? "", /URLs containing credentials are not allowed/);
  });

  it("blocks internal hostname suffixes", async () => {
    const result = await checkEndpoint("http://service.local");

    assert.equal(result.status, "DOWN");
    assert.match(result.errorMessage ?? "", /Local and internal hostnames are not allowed/);
  });
});
