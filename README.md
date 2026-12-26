# Veylix — Application Reliability & Incident Intelligence Platform

Veylix is an application reliability and incident intelligence platform that monitors application availability, detects service failures, tracks incidents, and provides real-time insights into system health.

Users can register public HTTP/HTTPS health-check endpoints belonging to applications they own or are authorized to monitor. Veylix periodically checks these endpoints and records availability, response time, HTTP status codes, and failures.

The platform also includes a controlled Simulation Lab where users can explore different failure scenarios using a demo application.

---

## Key Features

### 1. Application Monitoring
- Register and manage authorized application health-check endpoints.
- Schedule periodic health checks.
- Track service availability and response times.
- Record HTTP status codes and failure information.
- Enable or disable monitoring for registered services.

### 2. Incident Management
- Automatically detect service failures.
- Create incidents after consecutive failures.
- Maintain a single unresolved incident per service.
- Track incident states: `OPEN`, `RECOVERING`, and `RESOLVED`.
- Update existing incidents instead of creating duplicate unresolved incidents.
- Confirm recovery through consecutive successful checks.

### 3. Real-Time Dashboard
- View service health and monitoring information.
- Receive live updates through Socket.IO.
- Track incident and simulation updates.
- View service metrics and recent monitoring activity.

### 4. Simulation Lab
Run controlled failure scenarios against the project's demo environment:

- HTTP 500 errors
- Slow responses
- Service unavailability
- Intermittent failures

Simulation records are kept separate from real monitoring health checks and incidents.

### 5. Background Processing
- Use BullMQ for asynchronous job processing.
- Use Redis for queue coordination.
- Execute scheduled health checks independently of normal API requests.
- Support retry and scheduling workflows.

### 6. Security and Reliability
- JWT-based authentication.
- Protected API routes.
- Input validation.
- Rate limiting.
- SSRF-aware URL validation for submitted monitoring targets.
- Database constraints and transaction-aware operations.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| Backend | Node.js, Express 5, TypeScript |
| Database | PostgreSQL |
| Background Jobs | BullMQ |
| In-memory Store | Redis |
| Real-Time Communication | Socket.IO |
| API Testing | Supertest |
| Frontend Testing | Vitest, React Testing Library |
| End-to-End Testing | Playwright |
| Containerization | Docker, Docker Compose |
| Reverse Proxy | Nginx |
| Version Control | Git, GitHub |

---

## System Architecture

Veylix follows a **Modular Monolith architecture**. The backend is organized into separate modules for authentication, services, monitoring, incidents, simulations, and other application responsibilities.

Background jobs are processed independently from regular HTTP request handling.

```text
                    VEYLIX
                       |
             +---------+---------+
             |                   |
             v                   v
       React Frontend        API Clients
             |
             v
        Nginx Reverse Proxy
             |
             v
         Express API
             |
      +------+------+
      |      |      |
      v      v      v
    Auth  Services Incidents
      |      |      |
      +------+------+
             |
             v
         PostgreSQL
             |
             v
         Redis / BullMQ
             |
             v
      Background Worker
             |
       Health Checks
             |
       Incident Detection
             |
             v
          Socket.IO
             |
             v
      React Dashboard
```

### Component Responsibilities

| Component | Responsibility |
|---|---|
| React | User interface and dashboard |
| Express | API routing and business logic |
| PostgreSQL | Persistent application data |
| Redis | Queue coordination and in-memory data |
| BullMQ | Background job scheduling and processing |
| Worker | Executes health checks and background jobs |
| Socket.IO | Real-time communication |
| Nginx | Serves frontend and proxies API/WebSocket requests |

---

## Monitoring Workflow

1. A user registers an authorized HTTP/HTTPS health-check endpoint.
2. The backend validates the submitted service configuration.
3. Service information is stored in PostgreSQL.
4. A monitoring job is scheduled.
5. A background worker executes the health check.
6. The result is stored in the health-check history.
7. Incident detection evaluates the result.
8. Socket.IO publishes relevant updates.
9. The dashboard displays the latest service information.

---

## Incident Lifecycle

Veylix maintains one unresolved incident per service.

| Status | Meaning |
|---|---|
| `OPEN` | The service is experiencing failures. |
| `RECOVERING` | A successful check has occurred, but recovery is not yet confirmed. |
| `RESOLVED` | Recovery has been confirmed. |

### Recovery Logic

- A configurable consecutive-failure threshold determines when an incident is created.
- Further failures update the existing incident.
- The first successful check moves the incident to `RECOVERING`.
- A failure during recovery moves it back to `OPEN`.
- Two consecutive successful checks confirm recovery and resolve the incident.

A database-level partial unique index helps prevent multiple unresolved incidents for the same service.

---

## Database Design

Veylix uses PostgreSQL as its primary relational database.

The five main tables are:

| Table | Purpose |
|---|---|
| `users` | Stores registered user accounts. |
| `services` | Stores monitored application endpoints and configuration. |
| `health_checks` | Stores individual monitoring results. |
| `incidents` | Stores detected incidents and their lifecycle. |
| `simulation_runs` | Stores controlled simulation execution records. |

The database uses UUID identifiers, primary keys, foreign keys, constraints, and relational associations to maintain data consistency.

Simulation results remain separate from real monitoring records.

---

## API Overview

Base path: `/api`

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Register a user |
| POST | `/auth/login` | Authenticate a user |

### Health

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | General health check |
| GET | `/health/live` | Liveness check |
| GET | `/health/ready` | Readiness check for dependencies |

### Services

| Method | Endpoint | Description |
|---|---|---|
| POST | `/services` | Register a service |
| GET | `/services?page=1&limit=20` | List services |
| GET | `/services/dashboard` | Retrieve dashboard data |
| PATCH | `/services/:id/interval` | Update monitoring interval |
| PATCH | `/services/:id/status` | Enable or disable monitoring |

### Simulations

| Method | Endpoint | Description |
|---|---|---|
| POST | `/simulations` | Start a simulation |
| GET | `/simulations?page=1&limit=20` | List simulation records |

Protected endpoints require JWT authentication.

### Real-Time Communication

Socket.IO uses JWT authentication during the connection handshake and user-scoped rooms for delivering authorized updates.

The documented event contract includes:

- `health_check:created`
- `incident:updated`
- `simulation:completed`

---

## Project Structure

```text
veylix/
│
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── lib/
│   │   └── test/
│   ├── Dockerfile
│   └── vite.config.ts
│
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
│
├── docs/
│   ├── architecture.md
│   ├── API_CONTRACT.md
│   └── database-design.md
│
├── compose.yaml
├── docker.env.example
├── DOCKER_SETUP.md
└── README.md
```

---

## Getting Started

### Prerequisites

Install the following tools:

- Node.js 22 or compatible version
- npm
- PostgreSQL
- Redis
- Git

For containerized setup, Docker Desktop with Docker Compose v2 is required.

### 1. Clone the Repository

```bash
git clone https://github.com/prerna-sharma-only/veylix.git
cd veylix
```

### 2. Configure the Backend

```bash
cd server
npm install
```

Configure the required environment variables using the project's environment example.

Do not commit environment files containing secrets.

### 3. Configure the Frontend

Open another terminal:

```bash
cd client
npm install
```

Configure the frontend API URL using the Vite environment variable:

```env
VITE_API_URL=http://localhost:YOUR_API_PORT
```

Use the actual port configured by your backend.

### 4. Start the Application

Start the backend:

```bash
cd server
npm run dev
```

Start the frontend in another terminal:

```bash
cd client
npm run dev
```

Ensure PostgreSQL and Redis are running and the backend environment variables are configured before starting the application.

---

## Docker Setup

Veylix includes a Docker Compose setup with:

- React frontend served through Nginx.
- Express backend.
- PostgreSQL database.
- Redis.
- Database migration service.

From the project root:

```bash
cp docker.env.example .env.docker
```

On Windows PowerShell:

```powershell
Copy-Item docker.env.example .env.docker
```

Set a strong database password and a unique JWT secret in `.env.docker`.

Build and start the containers:

```bash
docker compose --env-file .env.docker up --build -d
```

Open the application:

```text
Frontend: http://localhost:8080
API liveness: http://localhost:8080/api/health/live
API readiness: http://localhost:8080/api/health/ready
```

View running containers:

```bash
docker compose --env-file .env.docker ps
```

View logs:

```bash
docker compose --env-file .env.docker logs -f api
```

Stop containers while preserving database and Redis volumes:

```bash
docker compose --env-file .env.docker down
```

For detailed instructions, see [DOCKER_SETUP.md](DOCKER_SETUP.md).

**Deployment note:** The Compose configuration is a local/single-host deployment baseline, not a complete internet-facing production deployment. Public exposure requires HTTPS, domain-specific CORS, managed secrets, backups, monitoring, and an appropriate firewall/network policy.

---

## Testing

Veylix includes backend integration and reliability tests, along with frontend component tests.

### Backend Tests

Run from the `server` directory.

Type checking:

```bash
npm run typecheck
```

Production build:

```bash
npm run build
```

API integration tests:

```bash
npm run test:integration
```

Socket.IO tests:

```bash
npm run test:socket
```

Security and incident lifecycle tests:

```bash
npm run test:security
```

Incident concurrency tests:

```bash
npm run test:concurrency
```

Scheduler integration tests:

```bash
npm run test:scheduler
```

Rate-limit resilience tests:

```bash
npm run test:resilience
```

Run the complete backend test sequence:

```bash
npm run test:all
```

The complete backend suite requires the appropriate local test environment files and PostgreSQL/Redis dependencies where applicable.

### Frontend Tests

Run from the `client` directory:

```bash
npm run test
```

Run frontend linting:

```bash
npm run lint
```

Build the frontend:

```bash
npm run build
```

---

## Engineering Focus

The project emphasizes practical backend and reliability engineering concepts:

- Modular monolith architecture.
- REST API design.
- JWT authentication.
- PostgreSQL relational database design.
- Database constraints and transaction safety.
- Asynchronous processing with BullMQ.
- Redis-backed job queues.
- Real-time communication with Socket.IO.
- Incident lifecycle management.
- Concurrency handling.
- Monitoring and failure detection.
- Automated testing.
- Docker-based application setup.

---

## Documentation

Additional technical documentation:

- [System Architecture](docs/architecture.md)
- [API Contract](docs/API_CONTRACT.md)
- [Database Design](docs/database-design.md)
- [Docker Setup](DOCKER_SETUP.md)

---

## Future Improvements

Potential areas for further development:

- Advanced uptime and latency analytics.
- OpenTelemetry integration.
- Notification integrations.
- More detailed incident correlation.
- Additional monitoring and recovery workflows.
- Automated CI/CD checks.

---

## Author

**Prerna Sharma**

B.Tech - Computer Science & Engineering

GitHub: [prerna-sharma-only](https://github.com/prerna-sharma-only)

Project Repository: [Veylix](https://github.com/prerna-sharma-only/veylix)

---

*Veylix — Monitor. Detect. Recover.*