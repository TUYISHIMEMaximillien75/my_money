import 'dotenv/config';
import net from 'node:net';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { migrate } from 'drizzle-orm/neon-http/migrator';

if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === 'function') {
  net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL environment variable is required.');
  process.exit(1);
}

const sql = neon(databaseUrl);
const db = drizzle(sql);

console.log('Applying Drizzle migrations to Neon PostgreSQL via HTTPS...');
await migrate(db, { migrationsFolder: './drizzle' });
console.log('Migrations applied successfully.');
