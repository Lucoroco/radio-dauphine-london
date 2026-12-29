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
