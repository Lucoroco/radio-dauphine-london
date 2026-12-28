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
