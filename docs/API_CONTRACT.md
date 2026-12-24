
# Veylix API Contract

Version: 1.0
Status: Backend API Freeze
Base URL: `/api`

## 1. Authentication

Protected endpoints require:

`Authorization: Bearer <JWT_TOKEN>`

### Register

`POST /auth/register`

Request:
```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "password": "password123"
}
```

Success: `201 Created`

Response:
```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "id": "uuid",
    "name": "John Doe",
    "email": "john@example.com",
    "created_at": "timestamp"
  }
}
```

### Login

`POST /auth/login`

Request:
```json
{
  "email": "john@example.com",
  "password": "password123"
}
```

Success: `200 OK`

Response:
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "id": "uuid",
    "name": "John Doe",
    "email": "john@example.com",
    "token": "JWT_TOKEN"
  }
}
```

## 2. Health Endpoints

| Method | Endpoint | Authentication |
|---|---|---|
| GET | `/health` | Public |
| GET | `/health/live` | Public |
| GET | `/health/ready` | Public |

Readiness checks PostgreSQL and Redis availability.

## 3. Services

### Create Service

`POST /services`

Request:
```json
{
  "name": "Payments API",
  "url": "https://example.com/health",
  "intervalSeconds": 60
}
```

Success: `201 Created`

### List Services

`GET /services?page=1&limit=20`

Returns:
- `data`: service records
- `pagination`: page, limit, total, totalPages

### Dashboard

`GET /services/dashboard`

Returns:
- `metrics`
- `services`
- `incidents`
- `recentChecks`

Dashboard metrics include:
- totalServices
- activeServices
- operationalServices
- activeIncidents
- averageUptime
- averageResponseTime

Average metrics may be `null` when no health-check data exists.

### Update Monitoring Interval

`PATCH /services/:id/interval`

Request:
```json
{
  "intervalSeconds": 120
}
```

Allowed interval: 30–86400 seconds.

### Pause or Resume Monitoring

`PATCH /services/:id/status`

Request:
```json
{
  "isActive": false
}
```

## 4. Simulations

### Run Simulation

`POST /simulations`

Request:
```json
{
  "serviceId": "service-uuid",
  "scenarioType": "HTTP_500"
}
```

Supported scenarios:
- HTTP_200
- HTTP_500
- SLOW_RESPONSE
- UNAVAILABLE
- INTERMITTENT

Success: `201 Created`

Simulation results are isolated from real health checks and incidents.

### Simulation History

`GET /simulations?page=1&limit=20`

Returns:
- `data`: simulation records
- `pagination`: page, limit, total, totalPages

## 5. Pagination

Default page: `1`

Default limit: `20`

Minimum limit: `1`

Maximum limit: `100`

Pagination response:
```json
{
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 50,
    "totalPages": 3
  }
}
```

## 6. Socket.IO Events

Authenticated connection uses JWT through handshake authentication.

Server events:

| Event | Purpose |
|---|---|
| health_check:created | New monitoring result |
| incident:updated | Incident lifecycle update |
| simulation:completed | Simulation completion or failure |

Events are scoped to authenticated user rooms.

REST APIs remain the source of truth. Socket events trigger frontend data refreshes.

## 7. Important HTTP Status Codes

| Status | Meaning |
|---|---|
| 200 | Successful request |
| 201 | Resource created |
| 400 | Invalid request |
| 401 | Authentication required or invalid credentials |
| 404 | Resource not found |
| 409 | Duplicate registration |
| 429 | Rate limit exceeded |
| 500 | Internal server error |
| 503 | Dependency readiness failure |

## 8. API Freeze Policy

- Existing endpoint paths and HTTP methods remain stable.
- Request and response structures remain stable.
- Authentication and authorization rules remain enforced.
- Only justified bug fixes or security fixes may change backend behavior.
- Any intentional API contract change must update this document and frontend integration.
