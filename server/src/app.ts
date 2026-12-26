import express from "express";
import cors from "cors";

import { env } from "./config/env.js";
import healthRoutes from "./routes/health.routes.js";
import serviceRoutes from "./routes/service.routes.js";
import authRoutes from "./routes/auth.routes.js";
import simulationRoutes from "./routes/simulation.routes.js";
import { requestLogger } from "./middlewares/request-logger.middleware.js";
import { errorHandler } from "./middlewares/error.middleware.js";
import { notFoundHandler } from "./middlewares/not-found.middleware.js";
import {
  apiRateLimiter,
  authRateLimiter,
} from "./middlewares/rate-limit.middleware.js";

const app = express();

// Trust exactly one reverse proxy (Nginx) in the Docker deployment.
app.set("trust proxy", 1);

app.disable("x-powered-by");

app.use(cors({
  origin(origin, callback) {
    if (!origin || env.corsOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error("Origin is not allowed by CORS"));
  },
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  exposedHeaders: ["X-Request-Id"],
  maxAge: 600,
}));

app.use(requestLogger);
app.use(express.json({ limit: "100kb" }));

// Health probes must remain accessible during API rate limiting.
app.use("/api/health", healthRoutes);

app.use("/api", apiRateLimiter);
app.use("/api/auth", authRateLimiter, authRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/simulations", simulationRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
