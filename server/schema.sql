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
CREATE TABLE IF NOT EXISTS rdl.productions(request int primary key references rdl.requests on delete cascade,stage int default 0 check(stage between 0 and 6),drive text default '',updated_at timestamptz default now());
CREATE TABLE IF NOT EXISTS rdl.prep(request int references rdl.requests on delete cascade,person int references rdl.people on delete cascade, checklist boolean[] not null, primary key(request,person));
CREATE TABLE IF NOT EXISTS rdl.recovery(person int primary key references rdl.people on delete cascade, hash text unique, expires timestamptz);
CREATE TABLE IF NOT EXISTS rdl.ideas(id serial primary key,topic text,body text,contact text,created timestamptz default now(),done boolean default false);
CREATE TABLE IF NOT EXISTS rdl.gear_info(code text primary key references rdl.equipment_assets on delete cascade, photo text,purchased date,cost numeric(10,2));
CREATE TABLE IF NOT EXISTS rdl.channels(id serial primary key, label text unique);
CREATE OR REPLACE VIEW rdl.roster AS SELECT DISTINCT p.id AS person,g.label FROM rdl.people p CROSS JOIN LATERAL unnest(p.teams||p.shows||CASE WHEN p.president OR 'Executive Board'=ANY(p.roles) THEN ARRAY['Executive Board'] ELSE ARRAY[]::text[] END) AS g(label) WHERE g.label<>'';
INSERT INTO rdl.channels(label) SELECT DISTINCT label FROM rdl.roster ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS rdl.group_posts(id serial primary key, channel int references rdl.channels, sender int references rdl.people on delete cascade,body text, sent_at timestamptz default now(),client_id text,unique(sender,client_id));
CREATE INDEX IF NOT EXISTS channel_posts ON rdl.group_posts(channel,id desc);
CREATE TABLE IF NOT EXISTS rdl.room_state(room text,person int references rdl.people on delete cascade,seen int default 0,typing timestamptz,primary key(room,person));
CREATE TABLE IF NOT EXISTS rdl.message_extras(room text,post int,reply int,filename text,attachment text,pinned boolean default false,primary key(room,post));
CREATE TABLE IF NOT EXISTS rdl.reactions(room text,post int,person int references rdl.people on delete cascade,emoji text,primary key(room,post,person));
CREATE OR REPLACE FUNCTION rdl.sync_channels() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN INSERT INTO rdl.channels(label) SELECT DISTINCT label FROM rdl.roster WHERE person=NEW.id ON CONFLICT DO NOTHING;RETURN NEW; END $$;
CREATE OR REPLACE TRIGGER sync_channels AFTER INSERT OR UPDATE OF teams,shows,roles,president ON rdl.people FOR EACH ROW EXECUTE FUNCTION rdl.sync_channels();
CREATE OR REPLACE FUNCTION rdl.invalidate_recovery() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN DELETE FROM rdl.recovery WHERE person=NEW.id;RETURN NEW;END $$;
CREATE OR REPLACE TRIGGER invalidate_recovery AFTER UPDATE OF email,password_hash,status ON rdl.people FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email OR OLD.status IS DISTINCT FROM NEW.status OR OLD.password_hash IS DISTINCT FROM NEW.password_hash) EXECUTE FUNCTION rdl.invalidate_recovery();
CREATE OR REPLACE FUNCTION rdl.clean_post() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE key text;
BEGIN
IF TG_TABLE_NAME='group_posts' THEN key:='g'||OLD.channel; ELSE key:='d'||least(OLD.sender,OLD.recipient)||':'||greatest(OLD.sender,OLD.recipient); END IF;
DELETE FROM rdl.message_extras WHERE room=key AND post=OLD.id;
DELETE FROM rdl.reactions WHERE room=key AND post=OLD.id; RETURN OLD; END $$;
CREATE OR REPLACE TRIGGER clean_post AFTER DELETE ON rdl.direct_messages FOR EACH ROW EXECUTE FUNCTION rdl.clean_post();
CREATE OR REPLACE TRIGGER clean_group AFTER DELETE ON rdl.group_posts FOR EACH ROW EXECUTE FUNCTION rdl.clean_post();


-- The preview app uses a restricted database role. Keep new schema objects accessible
-- without granting ownership, DDL, or unrelated tables.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='rdl_preview_app') THEN
  GRANT SELECT, INSERT, UPDATE ON rdl.productions, rdl.prep, rdl.ideas, rdl.gear_info, rdl.room_state TO rdl_preview_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON rdl.recovery, rdl.message_extras TO rdl_preview_app;
  GRANT SELECT, INSERT, DELETE ON rdl.reactions TO rdl_preview_app;
  GRANT SELECT, INSERT ON rdl.channels, rdl.group_posts TO rdl_preview_app;
  GRANT SELECT ON rdl.roster TO rdl_preview_app;
  GRANT USAGE ON SEQUENCE rdl.channels_id_seq, rdl.group_posts_id_seq, rdl.ideas_id_seq TO rdl_preview_app;
 END IF;
END $$;
