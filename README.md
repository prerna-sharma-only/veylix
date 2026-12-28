# Veylix --- Application Reliability & Incident Intelligence Platform

**Monitor. Detect. Recover.**

A backend-focused application reliability and incident intelligence
platform.

[![Live
Application](https://img.shields.io/badge/Live%20App-Open%20Veylix-146c5b?style=for-the-badge)](https://veylix-frontend.onrender.com)
[![Backend
API](https://img.shields.io/badge/Backend-Render-5b6da8?style=for-the-badge)](https://veylix-urcm.onrender.com)
[![Readiness](https://img.shields.io/badge/API-Readiness-2f855a?style=for-the-badge)](https://veylix-urcm.onrender.com/api/health/ready)

------------------------------------------------------------------------

## Live Deployment

  ------------------------------------------------------------------------------------------------
  Component                           Hosted service
  ----------------------------------- ------------------------------------------------------------
  Frontend                            [Veylix Web App](https://veylix-frontend.onrender.com)

  Backend API                         [Render API](https://veylix-urcm.onrender.com)

  API readiness                       [Check API
                                      status](https://veylix-urcm.onrender.com/api/health/ready)

  Database                            Supabase PostgreSQL

  Queue and cache                     Upstash Redis
  ------------------------------------------------------------------------------------------------

The readiness endpoint reports whether the API and its PostgreSQL and
Redis dependencies are reachable.

> **Hosting limitation:** The backend currently uses Render's free
> service tier. Free services may sleep after inactivity, so
> uninterrupted 24/7 monitoring is not guaranteed. Continuous production
> monitoring requires always-on hosting and suitable operational
> monitoring.

## Overview

Veylix monitors application availability, detects service failures,
tracks incidents, and provides insights into system health.

Users can register public HTTP/HTTPS health-check endpoints belonging to
applications they own or are authorized to monitor. Veylix periodically
checks these endpoints and records availability, response time, HTTP
status codes, and failures.

The platform also includes a controlled Simulation Lab for exploring
failure scenarios using a demo environment. Simulation records are
isolated from production health-check history and incident records.

## Key Features

### 1. Application Monitoring

-   Register and manage authorized application health-check endpoints.
-   Schedule periodic health checks.
-   Track service availability and response times.
-   Record HTTP status codes and failure information.
-   Enable, pause, or resume monitoring.

### 2. Incident Management

-   Detect service failures from monitoring results.
-   Create incidents after consecutive failures.
-   Maintain a single unresolved incident per service.
-   Track `OPEN`, `RECOVERING`, and `RESOLVED` states.
-   Update existing incidents rather than creating duplicate unresolved
    incidents.
-   Confirm recovery through consecutive successful checks.

### 3. Real-Time Dashboard

-   View service health and monitoring information.
-   Receive live updates through Socket.IO.
-   Track incident and simulation updates.
-   View service metrics and recent monitoring activity.

### 4. Simulation Lab

Run controlled scenarios against the configured demo environment: - HTTP
500 server errors - Slow responses - Service unavailability -
Intermittent failures

Simulation records remain separate from real monitoring health checks
and incidents. A completed simulation demonstrates the simulation
workflow; it does not itself create a production incident.

### 5. Background Processing

-   BullMQ for asynchronous job processing.
-   Redis for queue coordination.
-   Scheduled health checks independent of normal API requests.
-   Retry and scheduling workflows.

### 6. Security and Reliability

-   JWT-based authentication and protected API routes.
-   Input validation and rate limiting.
-   SSRF-aware URL validation for submitted monitoring targets.
-   Database constraints and transaction-aware operations.

## Technology Stack

  Layer                     Technologies
  ------------------------- --------------------------------
  Frontend                  React 19, TypeScript, Vite
  Backend                   Node.js, Express 5, TypeScript
  Database                  PostgreSQL
  Background Jobs           BullMQ
  Queue / Cache             Redis
  Real-Time Communication   Socket.IO
  API Testing               Supertest
  Frontend Testing          Vitest, React Testing Library
  End-to-End Testing        Playwright
  Containerization          Docker, Docker Compose
  Reverse Proxy             Nginx
  Hosting                   Render
  Managed Database          Supabase
  Managed Redis             Upstash
  Version Control           Git, GitHub

## Architecture

Veylix follows a **Modular Monolith architecture**. Authentication,
services, monitoring, incidents, simulations, and other responsibilities
are separated into backend modules. Background jobs are processed
independently from regular HTTP request handling.

### Hosted Deployment

``` text
                  Browser / Users
                        |
                        v
               Render Static Site
                 React + Vite
                        |
                HTTPS API / Socket.IO
                        |
                        v
                 Render Backend
               Express API + Worker
                  /          \
                 v            v
       Supabase PostgreSQL  Upstash Redis
          Persistent DB      Queue / Cache
```

### Local Docker Architecture

``` text
React Frontend (Nginx)
          |
          v
      Express API
       /       \
      v         v
 PostgreSQL   Redis / BullMQ
                 |
                 v
          Background Worker
                 |
                 v
           Health Checks
```

The Docker Compose configuration is intended as a local/single-host
development baseline. It is separate from the managed Render, Supabase,
and Upstash hosted deployment.

## Monitoring Workflow

1.  A user registers an authorized HTTP/HTTPS health-check endpoint.
2.  The backend validates the submitted service configuration.
3.  Service information is stored in PostgreSQL.
4.  A monitoring job is scheduled.
5.  A background worker executes the health check.
6.  The result is stored in health-check history.
7.  Incident detection evaluates the result.
8.  Socket.IO publishes relevant updates.
9.  The dashboard displays the latest service information.

## Incident Lifecycle

Veylix maintains one unresolved incident per service.

  -----------------------------------------------------------------------
  Status                              Meaning
  ----------------------------------- -----------------------------------
  `OPEN`                              The service is experiencing
                                      failures.

  `RECOVERING`                        A successful check has occurred,
                                      but recovery is not yet confirmed.

  `RESOLVED`                          Recovery has been confirmed.
  -----------------------------------------------------------------------

### Recovery Logic

-   A configurable consecutive-failure threshold determines when an
    incident is created.
-   Further failures update the existing incident.
-   The first successful check moves the incident to `RECOVERING`.
-   A failure during recovery moves it back to `OPEN`.
-   Two consecutive successful checks confirm recovery and resolve the
    incident.

A database-level partial unique index helps prevent multiple unresolved
incidents for the same service.

## Database Design

PostgreSQL is the primary relational database.

  Table               Purpose
  ------------------- ---------------------------------------
  `users`             Registered user accounts
  `services`          Monitored endpoints and configuration
  `health_checks`     Individual monitoring results
  `incidents`         Detected incidents and lifecycle
  `simulation_runs`   Controlled simulation records

The schema uses UUID identifiers, primary keys, foreign keys,
constraints, and relational associations. Simulation results remain
separate from real monitoring records.

## API Overview

Base path: `/api`

### Authentication

  Method   Endpoint           Description
  -------- ------------------ ---------------------
  POST     `/auth/register`   Register a user
  POST     `/auth/login`      Authenticate a user

### Health

  Method   Endpoint          Description
  -------- ----------------- ----------------------
  GET      `/health`         General health check
  GET      `/health/live`    Liveness check
  GET      `/health/ready`   Dependency readiness

Hosted readiness URL:
<https://veylix-urcm.onrender.com/api/health/ready>

### Services

  Method   Endpoint                      Description
  -------- ----------------------------- ------------------------------
  POST     `/services`                   Register a service
  GET      `/services?page=1&limit=20`   List services
  GET      `/services/dashboard`         Retrieve dashboard data
  PATCH    `/services/:id/interval`      Update monitoring interval
  PATCH    `/services/:id/status`        Enable or disable monitoring

### Simulations

  Method   Endpoint                         Description
  -------- -------------------------------- -------------------------
  POST     `/simulations`                   Start a simulation
  GET      `/simulations?page=1&limit=20`   List simulation records

Protected endpoints require JWT authentication.

### Real-Time Communication

Socket.IO uses JWT authentication during the connection handshake and
user-scoped rooms for authorized updates.

Documented events: - `health_check:created` - `incident:updated` -
`simulation:completed`

## Project Structure

``` text
veylix/
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── lib/
│   │   └── test/
│   ├── Dockerfile
│   └── vite.config.ts
├── server/
│   ├── src/
│   │   ├── controllers/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── validators/
│   │   ├── queues/
│   │   ├── database/
│   │   └── tests/
│   ├── Dockerfile
│   └── package.json
├── docs/
│   ├── architecture.md
│   ├── API_CONTRACT.md
│   └── database-design.md
├── compose.yaml
├── docker.env.example
├── DOCKER_SETUP.md
└── README.md
```

## Getting Started

### Prerequisites

-   Node.js 22 or compatible version
-   npm
-   PostgreSQL
-   Redis
-   Git
-   Docker Desktop with Docker Compose v2 (for containerized setup)

### 1. Clone the Repository

``` bash
git clone https://github.com/prerna-sharma-only/veylix.git
cd veylix
```

### 2. Configure the Backend

``` bash
cd server
npm install
```

Configure the required backend environment variables using the project's
environment example. Never commit environment files containing secrets.

### 3. Configure the Frontend

In another terminal:

``` bash
cd client
npm install
```

Set the Vite API base URL:

``` env
VITE_API_URL=http://localhost:YOUR_API_PORT/api
```

Use the actual backend port configured in your local environment. The
`/api` suffix is part of the frontend API base URL.

### 4. Start the Application

Start the backend:

``` bash
cd server
npm run dev
```

Start the frontend in another terminal:

``` bash
cd client
npm run dev
```

Ensure PostgreSQL and Redis are running and backend environment
variables are configured.

## Docker Setup

The Compose setup includes the React frontend served through Nginx,
Express backend, PostgreSQL, Redis, and a database migration service.

From the repository root:

``` bash
cp docker.env.example .env.docker
```

On Windows PowerShell:

``` powershell
Copy-Item docker.env.example .env.docker
```

Set a strong database password and unique JWT secret in `.env.docker`,
then run:

``` bash
docker compose --env-file .env.docker up --build -d
```

Local URLs:

``` text
Frontend:       http://localhost:8080
API liveness:   http://localhost:8080/api/health/live
API readiness:  http://localhost:8080/api/health/ready
```

View containers:

``` bash
docker compose --env-file .env.docker ps
```

View API logs:

``` bash
docker compose --env-file .env.docker logs -f api
```

Stop containers while preserving database and Redis volumes:

``` bash
docker compose --env-file .env.docker down
```

See [DOCKER_SETUP.md](DOCKER_SETUP.md) for detailed instructions.

**Deployment note:** The Compose configuration is not a complete
internet-facing production deployment. Public exposure requires HTTPS,
domain-specific CORS, managed secrets, backups, monitoring, and an
appropriate firewall/network policy.

## Testing

### Backend

Run commands from the `server` directory.

``` bash
npm run typecheck
npm run build
npm run test:integration
npm run test:socket
npm run test:security
npm run test:concurrency
npm run test:scheduler
npm run test:resilience
npm run test:all
```

The complete backend suite requires the appropriate local test
environment and PostgreSQL/Redis dependencies where applicable.

### Frontend

Run commands from the `client` directory:

``` bash
npm run test
npm run lint
npm run build
```

## Deployment Verification

The hosted deployment was manually smoke-tested on December 28, 2026.

  Check                                 Observed result
  ------------------------------------- --------------------------
  Frontend loads and user login works   Passed
  Backend readiness endpoint            HTTP 200
  PostgreSQL dependency                 Connected
  Redis dependency                      Connected
  HTTP 500 simulation                   Completed
  HTTP 200 simulation                   Completed
  Dashboard API request                 HTTP 200
  Scheduler reconciliation              Completed
  Background health-check jobs          Completion logs observed

**Verification scope:** These checks confirm the observed deployment and
simulation workflows. They are not a long-duration uptime test or a
complete production incident-creation-and-recovery test. The Simulation
Lab explicitly isolates simulation records from production health-check
and incident records.

## Engineering Focus

-   Modular monolith architecture
-   REST API design and JWT authentication
-   PostgreSQL relational database design
-   Database constraints and transaction safety
-   Asynchronous processing with BullMQ
-   Redis-backed job queues
-   Real-time communication with Socket.IO
-   Incident lifecycle management and concurrency handling
-   Monitoring and failure detection
-   Automated testing and Docker-based setup

## Documentation

-   [System Architecture](docs/architecture.md)
-   [API Contract](docs/API_CONTRACT.md)
-   [Database Design](docs/database-design.md)
-   [Docker Setup](DOCKER_SETUP.md)

## Future Improvements

-   Advanced uptime and latency analytics
-   OpenTelemetry integration
-   Notification integrations
-   More detailed incident correlation
-   Additional monitoring and recovery workflows
-   Automated CI/CD checks
-   Always-on hosting for uninterrupted monitoring

## Author

**Prerna Sharma**\
B.Tech --- Computer Science & Engineering

-   GitHub: [prerna-sharma-only](https://github.com/prerna-sharma-only)
-   Project Repository:
    [Veylix](https://github.com/prerna-sharma-only/veylix)

------------------------------------------------------------------------

*Veylix --- Monitor. Detect. Recover.*
