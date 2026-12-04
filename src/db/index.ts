import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function isTransientConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = 'message' in err && typeof err.message === 'string' ? err.message : '';
  const code = 'code' in err && typeof err.code === 'string' ? err.code : '';
  return (
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('Client has encountered a connection error') ||
    msg.includes('terminating connection due to administrator command') ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03'
  );
}

function resolveRawConnectionString(): string | undefined {
  return process.env.DATABASE_URL?.trim() || process.env.SUPABASE_DB_URL?.trim() || undefined;
}

export function isSupabaseConnectionString(connectionString?: string): boolean {
  return Boolean(connectionString && /supabase\.(?:co|com)/i.test(connectionString));
}

export function isRenderExternalConnectionString(connectionString?: string): boolean {
  return Boolean(connectionString && /\.postgres\.render\.com/i.test(connectionString));
}

export function hasDatabaseConfig(): boolean {
  return Boolean(resolveRawConnectionString() || process.env.SQL_HOST?.trim());
}

export function getDatabaseProvider(): 'supabase' | 'postgresql' {
  const conn = resolveRawConnectionString();
  return isSupabaseConnectionString(conn) ? 'supabase' : 'postgresql';
}

function stripSslModeParam(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    parsed.searchParams.delete('sslmode');
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

export const createPool = () => {
  if (!global._postgresPool) {
    const rawConnectionString = resolveRawConnectionString();
    const isSupabase = isSupabaseConnectionString(rawConnectionString);
    const isRenderExternal = isRenderExternalConnectionString(rawConnectionString);
    const explicitSslDisabled = process.env.SQL_SSL === 'false';
    const useSsl =
      !explicitSslDisabled &&
      (process.env.SQL_SSL === 'true' ||
        isSupabase ||
        isRenderExternal ||
        Boolean(
          rawConnectionString && /sslmode=(?:require|verify-full|verify-ca)/i.test(rawConnectionString)
        ));

    const rejectUnauthorized = process.env.SQL_SSL_REJECT_UNAUTHORIZED
      ? process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false'
      : !(isSupabase || isRenderExternal);

    const connectionString =
      rawConnectionString && useSsl && !rejectUnauthorized
        ? stripSslModeParam(rawConnectionString)
        : rawConnectionString;

    const pool = new Pool({
      ...(connectionString
        ? { connectionString }
        : {
            host: process.env.SQL_HOST,
            port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
            user: process.env.SQL_USER,
            password: process.env.SQL_PASSWORD,
            database: process.env.SQL_DB_NAME,
          }),
      ...(useSsl
        ? {
            ssl: {
              rejectUnauthorized,
            },
          }
        : {}),
      max: 10,
      idleTimeoutMillis: isSupabase ? 10000 : 4000,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 5000,
      allowExitOnIdle: true,
    });

    pool.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (isTransientConnectionError(err)) {
        console.warn(`[SQL pool] Idle connection closed (${msg}); next query will open a fresh client.`);
      } else {
        console.warn(`[SQL pool] Client connection reset (${msg}).`);
      }
    });

    const rawQuery = pool.query.bind(pool) as (...args: unknown[]) => unknown;
    (pool as unknown as { query: (...args: unknown[]) => unknown }).query = async (
      ...args: unknown[]
    ) => {
      const hasCallback = typeof args[args.length - 1] === 'function';
      if (hasCallback) {
        return rawQuery(...args);
      }
      try {
        return await (rawQuery(...args) as Promise<unknown>);
      } catch (err) {
        if (isTransientConnectionError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          return await (rawQuery(...args) as Promise<unknown>);
        }
        throw err;
      }
    };

    global._postgresPool = pool;
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
