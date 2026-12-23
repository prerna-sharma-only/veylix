-- Support user-owned service listings ordered by creation date.
CREATE INDEX IF NOT EXISTS idx_services_user_created
ON services (user_id, created_at DESC);

-- Support latest health-check lookups for each service.
CREATE INDEX IF NOT EXISTS idx_health_checks_service_checked
ON health_checks (service_id, checked_at DESC);

-- Support incident history lookups for each service.
CREATE INDEX IF NOT EXISTS idx_incidents_service_started
ON incidents (service_id, started_at DESC);

-- Support paginated simulation history for each user.
CREATE INDEX IF NOT EXISTS idx_simulation_runs_user_created
ON simulation_runs (user_id, created_at DESC);

-- Support service-specific simulation lookups.
CREATE INDEX IF NOT EXISTS idx_simulation_runs_service
ON simulation_runs (service_id);
