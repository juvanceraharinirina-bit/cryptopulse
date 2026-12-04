import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const rawUrl = process.env.DATABASE_URL?.trim() || process.env.SUPABASE_DB_URL?.trim();

function buildDbCredentials() {
  if (rawUrl) {
    const parsed = new URL(rawUrl);
    const isSupabase = /supabase\.(?:co|com)/i.test(parsed.hostname);
    const isRenderExternal = /\.postgres\.render\.com/i.test(parsed.hostname);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    const explicitSslDisabled = process.env.SQL_SSL === 'false';
    const useSsl =
      !explicitSslDisabled &&
      (process.env.SQL_SSL === 'true' ||
        isSupabase ||
        isRenderExternal ||
        sslMode === 'require' ||
        sslMode === 'verify-full' ||
        sslMode === 'verify-ca');

    const rejectUnauthorized = process.env.SQL_SSL_REJECT_UNAUTHORIZED
      ? process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false'
      : !(isSupabase || isRenderExternal);

    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 5432,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, '') || 'postgres',
      ssl: useSsl ? { rejectUnauthorized } : (false as const),
    };
  }

  const sqlHost = process.env.SQL_HOST;
  const sqlDbName = process.env.SQL_DB_NAME;
  const user = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
  const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;

  if (!sqlHost || !sqlDbName || !user || !password) {
    throw new Error(
      'Set DATABASE_URL (recommended for Supabase) or SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER, and SQL_ADMIN_PASSWORD.'
    );
  }

  const useSsl = process.env.SQL_SSL === 'true';
  return {
    host: sqlHost,
    port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
    user,
    password,
    database: sqlDbName,
    ssl: useSsl
      ? { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' }
      : (false as const),
  };
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: buildDbCredentials(),
  verbose: true,
});
