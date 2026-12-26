
import { performance } from "node:perf_hooks";
import { Agent, fetch, type Response as UndiciResponse } from "undici";

import { validateEndpoint } from "./endpoint-validation.service.js";
import type { LookupFunction } from "node:net";

export type HealthStatus = "UP" | "DOWN" | "DEGRADED";

export interface HealthCheckResult {
  status: HealthStatus;
  httpStatusCode: number | null;
  responseTimeMs: number;
  errorMessage: string | null;
}

const REQUEST_TIMEOUT_MS = 5000;
const RESPONSE_TIME_THRESHOLD_MS = 2000;
const MAX_RESPONSE_SIZE_BYTES = 1024 * 1024;

// Checks whether the endpoint response exceeds the allowed size.
const checkResponseSize = async (
  response: UndiciResponse,
): Promise<void> => {
  const contentLength = response.headers.get("content-length");

  if (contentLength !== null) {
    const size = Number(contentLength);

    if (
      !Number.isFinite(size) ||
      size < 0 ||
      size > MAX_RESPONSE_SIZE_BYTES
    ) {
      await response.body?.cancel();
      throw new Error("Endpoint response exceeds the allowed size");
    }
  }

  if (!response.body) return;

  const reader = response.body.getReader();
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_RESPONSE_SIZE_BYTES) {
        throw new Error("Endpoint response exceeds the allowed size");
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore response cleanup errors.
    }
  }
};

// Performs a secure health check on the given endpoint.
export const checkEndpoint = async (
  input: string,
): Promise<HealthCheckResult> => {
  const startTime = performance.now();

  let dispatcher: Agent | undefined;

  try {
    // Validate URL and resolve a public IP address.
    const validated = await validateEndpoint(input);

    // Pin the validated IP to prevent DNS rebinding.
    const pinnedLookup: LookupFunction = (
      _hostname,
      options,
      callback,
    ) => {
      const selectedAddress = {
        address: validated.address,
        family: validated.family,
      };

      if (options.all) {
        callback(null, [selectedAddress]);
      } else {
        callback(
          null,
          selectedAddress.address,
          selectedAddress.family,
        );
      }
    };

    dispatcher = new Agent({
      connect: {
        lookup: pinnedLookup,
      },
    });

    const response = await fetch(validated.url, {
      method: "GET",
      dispatcher,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: "manual",
      headers: {
        "User-Agent": "Veylix-Health-Monitor/1.0",
      },
    });

    const responseTimeMs = Math.round(
      performance.now() - startTime,
    );

    const httpStatusCode = response.status;

    // Redirects are not followed for security reasons.
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();

      return {
        status: "DOWN",
        httpStatusCode,
        responseTimeMs,
        errorMessage: "Endpoint returned a redirect",
      };
    }

    // Prevent excessively large responses.
    await checkResponseSize(response);

    const isSuccessfulStatus = response.ok;

    let status: HealthStatus;

    if (!isSuccessfulStatus) {
      status = "DOWN";
    } else if (responseTimeMs > RESPONSE_TIME_THRESHOLD_MS) {
      status = "DEGRADED";
    } else {
      status = "UP";
    }

    return {
      status,
      httpStatusCode,
      responseTimeMs,
      errorMessage: isSuccessfulStatus
        ? null
        : `HTTP ${httpStatusCode}`,
    };
  } catch (error) {
    const responseTimeMs = Math.round(
      performance.now() - startTime,
    );

    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";

    const isTimeout =
      error instanceof Error &&
      (error.name === "TimeoutError" ||
        error.name === "AbortError");

    return {
      status: "DOWN",
      httpStatusCode: null,
      responseTimeMs,
      errorMessage: isTimeout
        ? "Request timed out"
        : errorMessage,
    };
  } finally {
    if (dispatcher) {
      await dispatcher.close();
    }
  }
};
