CREATE SCHEMA IF NOT EXISTS rdl;
SET search_path = rdl, pg_catalog;

CREATE TABLE IF NOT EXISTS people (
  id serial PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE,
  position text NOT NULL DEFAULT '',
  teams text[] NOT NULL DEFAULT '{}',
  shows text[] NOT NULL DEFAULT '{}',
  roles text[] NOT NULL DEFAULT '{}',
  permissions text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'Directory' CHECK(status IN ('Directory','Invited','Active','Disabled')),
  president boolean NOT NULL DEFAULT false,
  password_hash text,
  invite_hash text UNIQUE,
  invite_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'Active' OR (email IS NOT NULL AND password_hash IS NOT NULL))
);
-- Additive profile migration, safe to re-run.
ALTER TABLE people
  ADD COLUMN IF NOT EXISTS profile_age smallint,
  ADD COLUMN IF NOT EXISTS profile_gender text,
  ADD COLUMN IF NOT EXISTS profile_photo text,
  ADD COLUMN IF NOT EXISTS profile_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS sole_president ON people (president) WHERE president;
CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY, person int REFERENCES people NOT NULL, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS limits (
  bucket text PRIMARY KEY, attempts integer NOT NULL, until_time timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  id int PRIMARY KEY CHECK(id=1), opening int NOT NULL DEFAULT 480, closing int NOT NULL DEFAULT 1320,
  studio text NOT NULL DEFAULT 'EY Recording Studio', instructions text NOT NULL DEFAULT '',
  guidelines text NOT NULL DEFAULT '', announcement text NOT NULL DEFAULT '',
  CHECK(opening >= 0 AND opening < closing AND closing <= 1440)
);
INSERT INTO settings (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS equipment (
  id serial PRIMARY KEY, name text NOT NULL UNIQUE, quantity int NOT NULL CHECK(quantity >= 0),
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS requests (
  id serial PRIMARY KEY,
  kind text NOT NULL CHECK(kind IN ('Studio','Block','Equipment','Appointment','Street Interview')),
  owner int NOT NULL REFERENCES people,
  host int REFERENCES people,
  item int REFERENCES equipment,
  quantity int NOT NULL DEFAULT 1 CHECK(quantity > 0),
  starts timestamptz NOT NULL,
  ends timestamptz NOT NULL CHECK(ends > starts),
  status text NOT NULL CHECK(status IN ('Pending','Confirmed','Blocked','Changes requested',
    'Declined','Cancelled','Collected','Returned','Proposed')),
  details jsonb NOT NULL,
  response text NOT NULL DEFAULT '',
  revision int NOT NULL DEFAULT 1,
  approver int REFERENCES people,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT no_studio_overlap EXCLUDE USING gist
    (tstzrange(starts,ends,'[)') WITH &&)
    WHERE (kind IN ('Studio','Block') AND status IN ('Pending','Confirmed','Blocked'))
);
-- Allow the off-site editorial request type in existing portal databases.
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_kind_check,
  ADD CONSTRAINT requests_kind_check CHECK(kind IN ('Studio','Block','Equipment','Appointment','Street Interview'));
CREATE TABLE IF NOT EXISTS activity (
  id serial PRIMARY KEY, actor int REFERENCES people, person int REFERENCES people,
  request int REFERENCES requests, message text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notifications (
  id serial PRIMARY KEY, person int REFERENCES people NOT NULL, request int REFERENCES requests,
  message text NOT NULL, seen boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_notifications ON notifications(person,id DESC);
CREATE TABLE IF NOT EXISTS waitlist (
  person int REFERENCES people, starts timestamptz, PRIMARY KEY(person,starts)
);
CREATE TABLE IF NOT EXISTS jobs (
  id serial PRIMARY KEY, kind text NOT NULL, person int REFERENCES people,
  request int REFERENCES requests, revision int, payload jsonb NOT NULL DEFAULT '{}',
  due timestamptz NOT NULL DEFAULT now(), attempts int NOT NULL DEFAULT 0, leased_until timestamptz
);

-- Web Push keys and subscriptions (also in push-schema.sql for existing installations).
CREATE TABLE IF NOT EXISTS push_keys (
  origin text PRIMARY KEY, public_key text NOT NULL, private_key text NOT NULL
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint text PRIMARY KEY, origin text NOT NULL REFERENCES push_keys(origin),
  person int NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  session_token text NOT NULL, p256dh text NOT NULL, auth text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_person_idx ON push_subscriptions(person);
CREATE TABLE IF NOT EXISTS rdl.equipment_assets (
  code text PRIMARY KEY CHECK(code ~ '^RDL-[0-9A-F]{24}$'),
  item int NOT NULL REFERENCES rdl.equipment(id),
  unit int NOT NULL CHECK(unit>0),
  UNIQUE(item,unit)
);
CREATE TABLE IF NOT EXISTS rdl.asset_loans (
  id serial PRIMARY KEY,
  code text NOT NULL REFERENCES rdl.equipment_assets(code),
  request int NOT NULL REFERENCES rdl.requests(id),
  out_by int NOT NULL REFERENCES rdl.people(id),
  out_at timestamptz NOT NULL DEFAULT now(),
  in_by int REFERENCES rdl.people(id),
  in_at timestamptz,
  CHECK((in_at IS NULL)=(in_by IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_asset_loan ON rdl.asset_loans(code) WHERE in_at IS NULL;
CREATE INDEX IF NOT EXISTS asset_loans_request ON rdl.asset_loans(request);
CREATE TABLE IF NOT EXISTS rdl.asset_issues (
  id serial PRIMARY KEY,
  code text NOT NULL REFERENCES rdl.equipment_assets(code),
  reporter int NOT NULL REFERENCES rdl.people(id),
  description text NOT NULL CHECK(length(description) BETWEEN 1 AND 1200),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by int REFERENCES rdl.people(id)
);
CREATE INDEX IF NOT EXISTS unresolved_asset_issues ON rdl.asset_issues(code) WHERE resolved_at IS NULL;
CREATE TABLE IF NOT EXISTS rdl.direct_messages (
  id serial PRIMARY KEY,
  sender int NOT NULL REFERENCES rdl.people(id),
  recipient int NOT NULL REFERENCES rdl.people(id),
  body text NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
  sent_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  client_id text NOT NULL,
  UNIQUE(sender,client_id),
  CHECK(sender<>recipient)
);
CREATE INDEX IF NOT EXISTS dm_thread ON rdl.direct_messages(sender,recipient,id DESC);
CREATE INDEX IF NOT EXISTS dm_inbox ON rdl.direct_messages(recipient,sender,id DESC);
CREATE INDEX IF NOT EXISTS dm_unread ON rdl.direct_messages(recipient,sender,id) WHERE read_at IS NULL;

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
SET search_path=rdl,pg_catalog;
CREATE TABLE IF NOT EXISTS audit_events (
 id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
 person int NOT NULL REFERENCES people(id) ON DELETE CASCADE,
 category text NOT NULL CHECK(category IN ('security','action','interaction')),
 event text NOT NULL CHECK(length(event) BETWEEN 1 AND 64),
 page text CHECK(length(page)<=32),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS audit_events_time ON audit_events(occurred_at);
CREATE INDEX IF NOT EXISTS audit_events_person_time ON audit_events(person,occurred_at DESC);
-- Keep existing active sessions, never revive already expired credentials.
UPDATE sessions SET expires='infinity' WHERE expires>now() AND expires<>'infinity';
