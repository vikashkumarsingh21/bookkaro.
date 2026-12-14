-- Generated CSV remains accessible only through an authorized, unexpired download.
CREATE TABLE bookkaro.export_snapshots (
  job_id uuid PRIMARY KEY REFERENCES bookkaro.export_jobs(id) ON DELETE CASCADE,
  csv text NOT NULL
);
ALTER TABLE bookkaro.export_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bookkaro.export_snapshots FROM PUBLIC, anon, authenticated;
CREATE INDEX export_jobs_active_expiry ON bookkaro.export_jobs(expires_at) WHERE status = 'READY';
UPDATE bookkaro.export_jobs SET status = 'EXPIRED' WHERE status = 'READY';
