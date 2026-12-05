import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { env } from 'dotenv';
import { schemas } from './schema';

env.config({ path: '.env.local' });

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: env.DATABASE_URL?.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
});

export const db = drizzle(pool, { schema: schemas });
export const poolInstance = pool;
