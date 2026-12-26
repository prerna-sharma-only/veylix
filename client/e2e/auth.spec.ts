
import { test, expect } from "@playwright/test";

test("user can log in and open the Add Service modal", async ({ page }) => {
  // Prevent the test from connecting to a real Socket.IO server.
  await page.route("**/socket.io/**", (route) => route.abort());

  // Mock successful login.
  await page.route("**/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        message: "Login successful",
        data: {
          id: "user-123",
          name: "Test User",
          email: "test@example.com",
          token: "test-jwt-token",
        },
      }),
    });
  });

  // Mock dashboard response.
  await page.route("**/services/dashboard", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          metrics: {
            totalServices: 0,
            activeServices: 0,
            operationalServices: 0,
            activeIncidents: 0,
            averageUptime: null,
            averageResponseTime: null,
          },
          services: [],
          incidents: [],
          recentChecks: [],
        },
      }),
    });
  });

  page.on("console", (message) => {
    if (message.type() === "error") {
      console.log("BROWSER CONSOLE ERROR:", message.text());
    }
  });

  page.on("pageerror", (error) => {
    console.log("BROWSER PAGE ERROR:", error.stack || error.message);
  });

  page.on("requestfailed", (request) => {
    console.log(
      "FAILED REQUEST:",
      request.url(),
      request.failure()?.errorText
    );
  });
  await page.goto("/");

  // Verify login page.
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();

  // Enter credentials.
  await page.getByLabel("Email address").fill("test@example.com");
  await page.getByPlaceholder("Enter your password").fill("password123");

  await page.getByRole("button", { name: /sign in/i }).click();

  // Verify dashboard.
  await expect(
    page.getByRole("heading", { name: "System overview" }),
  ).toBeVisible();

  await expect(page.getByText("No active monitoring.")).toBeVisible();

  // Open Add Service modal.
  await page.getByRole("button", {
    name: "Add a monitored service",
  }).click();

  await expect(
    page.getByRole("heading", { name: "Add a service" }),
  ).toBeVisible();

  await expect(page.getByLabel("Service name")).toBeVisible();
  await expect(page.getByLabel("Endpoint URL")).toBeVisible();
});
