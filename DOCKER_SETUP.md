# Veylix — Docker setup

This setup runs the existing Veylix modular-monolith backend (API, Socket.IO,
BullMQ worker and scheduler) in one container, with PostgreSQL, Redis, and an
Nginx-served React frontend.

## Requirements

- Docker Desktop with Docker Compose v2
- Git (to clone the repository)

## 1. Prepare environment variables

From the repository root:

```bash
cp docker.env.example .env.docker
```

On Windows PowerShell:

```powershell
Copy-Item docker.env.example .env.docker
```

Edit `.env.docker` and set:
- `DB_PASSWORD` to a strong, unique password.
- `JWT_SECRET` to a unique random secret of at least 32 characters.

Do not commit `.env.docker`.

## 2. Build and start

```bash
docker compose --env-file .env.docker up --build -d
```

The startup order is:
1. PostgreSQL becomes healthy.
2. The one-shot migration container applies pending SQL migrations.
3. Redis and the API become healthy.
4. Nginx starts serving the frontend and proxies `/api` and `/socket.io`.

Open:

- Frontend: http://localhost:8080
- API liveness: http://localhost:8080/api/health/live
- API readiness: http://localhost:8080/api/health/ready

The API, PostgreSQL and Redis ports are not published to the host. The browser
uses the same-origin `/api` path through Nginx, and Socket.IO uses the same
origin through the WebSocket proxy.

## 3. Inspect containers and logs

```bash
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker logs -f api
docker compose --env-file .env.docker logs -f migrate
docker compose --env-file .env.docker logs -f frontend
```

## 4. Stop the stack

Keep database and Redis data:

```bash
docker compose --env-file .env.docker down
```

Delete containers AND persistent database/Redis volumes (destructive):

```bash
docker compose --env-file .env.docker down -v
```

Do not use `down -v` unless you intentionally want to erase the Docker-managed
PostgreSQL and Redis data.

## Notes and boundaries

- The SQL migration files are copied into `dist/database/migrations`; the
  migration runner reads them relative to its compiled JavaScript location.
- The frontend is built with `VITE_API_URL=/api`. This avoids hard-coding a
  host-specific API URL and keeps REST and Socket.IO same-origin.
- Nginx forwards WebSocket upgrade headers for Socket.IO.
- PostgreSQL uses a named volume; Redis uses a named volume with AOF enabled.
- This is a local/single-host Compose deployment baseline, not a complete
  internet-facing production deployment. Before public exposure, add HTTPS,
  domain-specific CORS origins, managed secrets, backups, monitoring, and an
  explicit network/firewall policy.
- The container build has not been executed in this document-generation
  environment. Run the commands above on the development machine and resolve
  any Docker build/runtime output before treating the stack as verified.
