-- Additive migration: no changes to existing member, request or notification rows.
CREATE TABLE IF NOT EXISTS rdl.push_keys (
  origin text PRIMARY KEY,
  public_key text NOT NULL,
  private_key text NOT NULL
);
CREATE TABLE IF NOT EXISTS rdl.push_subscriptions (
  endpoint text PRIMARY KEY,
  origin text NOT NULL REFERENCES rdl.push_keys(origin),
  person int NOT NULL REFERENCES rdl.people(id) ON DELETE CASCADE,
  session_token text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_person_idx ON rdl.push_subscriptions(person);
