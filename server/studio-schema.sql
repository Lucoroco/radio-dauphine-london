SET search_path=rdl,pg_catalog;
ALTER TABLE people ADD COLUMN IF NOT EXISTS analytics_excluded boolean NOT NULL DEFAULT false;
UPDATE people SET analytics_excluded=true WHERE lower(trim(name))='simon embeck' OR (lower(trim(name))='simon hombecq' AND position='Web Associate');
CREATE TABLE IF NOT EXISTS studio_sessions (
 request int PRIMARY KEY REFERENCES requests(id) ON DELETE CASCADE,
 scheduled_start timestamptz NOT NULL, scheduled_end timestamptz NOT NULL,
 closed_at timestamptz, closed_by int REFERENCES people(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS studio_attendance (
 request int NOT NULL REFERENCES studio_sessions(request) ON DELETE CASCADE,
 person int NOT NULL REFERENCES people(id) ON DELETE CASCADE,
 checked_in timestamptz NOT NULL, checked_out timestamptz,
 PRIMARY KEY(request,person), CHECK(checked_out IS NULL OR checked_out>=checked_in)
);
CREATE TABLE IF NOT EXISTS studio_reports (
 id serial PRIMARY KEY, request int NOT NULL REFERENCES studio_sessions(request) ON DELETE CASCADE,
 author int REFERENCES people(id) ON DELETE SET NULL,
 description text NOT NULL CHECK(length(description) BETWEEN 1 AND 2000),
 photo text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 present jsonb NOT NULL DEFAULT '[]', expected jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS studio_reports_request_idx ON studio_reports(request,created_at);
