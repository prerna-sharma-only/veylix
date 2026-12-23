-- Prevent duplicate health-check records when BullMQ retries a job.

ALTER TABLE health_checks
ADD COLUMN IF NOT EXISTS job_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS
idx_health_checks_job_id_unique
ON health_checks (job_id)
WHERE job_id IS NOT NULL;