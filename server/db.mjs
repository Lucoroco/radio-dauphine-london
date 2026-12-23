import pg from 'pg';
import {randomBytes, createHash, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

let pool;
export class PortalError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export function check(condition, message = 'Permission denied.', status = 403) {
  if (!condition) throw new PortalError(message, status);
}
export const digest = value => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('hex');
export async function passwordHash(password, salt = token()) {
  check(typeof password === 'string' && password.length >= 12 && password.length <= 256,
    'Use a password of 12 to 256 characters.', 400);
  const bytes = await promisify(scrypt)(password, salt, 64, {N:32768, r:8, p:3, maxmem:64*1024*1024});
  return salt + ':' + bytes.toString('hex');
}
export async function matches(password, stored) {
  const hash = await passwordHash(password, stored?.split(':')[0]);
  return !!stored && timingSafeEqual(Buffer.from(hash), Buffer.from(stored));
}

export async function transaction(fn, write = true) {
  check(process.env.DATABASE_URL, 'Member access is awaiting database setup.', 503);
  if (!pool) {
    pool = new pg.Pool({connectionString: process.env.DATABASE_URL, max:3, connectionTimeoutMillis:6000, allowExitOnIdle:true});
    pool.on('error',error=>console.warn('Idle DB connection closed',error.code));
  }
  const db = await pool.connect();
  try {
    // Combine transaction setup into one database round trip. Reads use a
    // consistent snapshot for authentication and the dashboard data.
    await db.query((write?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')+'; SET LOCAL search_path = rdl, pg_catalog');
    // Keep permission checks, stock changes and scheduling decisions atomic for this small club.
    if (write) await db.query('SELECT pg_advisory_xact_lock(1806247)');
    const all = async (sql, args=[]) => (await db.query(sql,args)).rows;
    const one = async (...args) => (await all(...args))[0];
    const value = await fn({all,one});
    await db.query('COMMIT');
    return value;
  } catch(error) {
    await db.query('ROLLBACK');
    if (error.code === '23P01') throw new PortalError('This time is already taken. Choose another slot.',409);
    if (error.code === '23505') throw new PortalError('This entry already exists.',409);
    throw error;
  } finally { db.release(); }
}
