import {readFileSync} from 'node:fs';
import pg from 'pg';
import {digest,token} from '../server/db.mjs';
import {canonicalPortalOrigin} from '../server/origin.mjs';

const origin = new URL(canonicalPortalOrigin());
const email = process.env.PRESIDENT_EMAIL?.trim().toLowerCase();
if (!process.env.DATABASE_URL || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  throw Error('Set DATABASE_URL, PORTAL_ORIGIN and PRESIDENT_EMAIL.');
if (origin.protocol !== 'https:' && origin.hostname !== 'localhost') throw Error('HTTPS required');
const db = new pg.Client({connectionString:process.env.DATABASE_URL});
await db.connect();
try {
  await db.query('BEGIN');
  await db.query(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
  const key = token();
  const result = await db.query(`INSERT INTO people(name,email,position,roles,president,status,invite_hash,invite_until)
    VALUES('Lucas Hombecq',$1,'President',ARRAY['Executive Board'],true,'Invited',$2,now()+interval '24 hours')
    ON CONFLICT (president) WHERE president DO UPDATE SET email=$1,status='Invited',invite_hash=$2,invite_until=now()+interval '24 hours'
    WHERE people.status IN ('Directory','Invited') AND (people.email IS NULL OR people.email=$1) RETURNING id`,[email,digest(key)]);
  await db.query('COMMIT');
  if (result.rowCount) console.log('Private one-time setup link (24 hours):',origin.origin+'/login#invite='+key);
  else console.log('Schema ready. President account already provisioned.');
} finally { await db.end(); }
