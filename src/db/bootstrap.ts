import { Pool } from 'pg';
import { createPool, hasDatabaseConfig } from './index.ts';

let bootstrapPromise: Promise<void> | null = null;
let schemaReady = false;

const REQUIRED_TABLES = [
  'users',
  'cryptos',
  'watchlists',
  'watchlist_items',
  'price_alerts',
  'triggered_notifications',
  'portfolio_assets',
  'portfolio_activities',
  'solana_wallets',
  'admin_credentials',
  'market_reports',
  'solana_token_launches',
  'api_logs',
  'market_snapshots',
];

const BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS "users" (
  "uid" text PRIMARY KEY NOT NULL,
  "email" text NOT NULL,
  "role" text DEFAULT 'user' NOT NULL,
  "first_name" text DEFAULT 'CryptoPulse' NOT NULL,
  "last_name" text DEFAULT 'Analyst' NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "default_currency" text DEFAULT 'usd' NOT NULL,
  "default_language" text DEFAULT 'English' NOT NULL,
  "x_handle" text DEFAULT '' NOT NULL,
  "github_url" text DEFAULT '' NOT NULL,
  "superteam_url" text DEFAULT '' NOT NULL,
  "bio" text DEFAULT '' NOT NULL,
  "avatar_url" text DEFAULT '/src/assets/images/avatar_crypto_analyst_1796157230361.jpg' NOT NULL,
  "notifications_enabled" boolean DEFAULT true NOT NULL,
  "sound_enabled" boolean DEFAULT false NOT NULL,
  "seeded_workspace" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "cryptos" (
  "id" serial PRIMARY KEY NOT NULL,
  "coingecko_id" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "symbol" text NOT NULL,
  "image" text DEFAULT '' NOT NULL,
  "market_cap_rank" integer,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "watchlists" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_uid" text NOT NULL REFERENCES "users"("uid") ON DELETE CASCADE,
  "name" text DEFAULT 'Main Watchlist' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "watchlists_user_name_idx" ON "watchlists" ("user_uid", "name");

CREATE TABLE IF NOT EXISTS "watchlist_items" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_uid" text NOT NULL REFERENCES "users"("uid") ON DELETE CASCADE,
  "watchlist_id" integer REFERENCES "watchlists"("id") ON DELETE CASCADE,
  "crypto_id" integer REFERENCES "cryptos"("id") ON DELETE SET NULL,
  "coin_id" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "watchlist_user_coin_idx" ON "watchlist_items" ("user_uid", "coin_id");

CREATE TABLE IF NOT EXISTS "price_alerts" (
  "id" text PRIMARY KEY NOT NULL,
  "user_uid" text NOT NULL REFERENCES "users"("uid") ON DELETE CASCADE,
  "crypto_id" integer REFERENCES "cryptos"("id") ON DELETE SET NULL,
  "coin_id" text NOT NULL,
  "symbol" text NOT NULL,
  "name" text NOT NULL,
  "target_price" double precision NOT NULL,
  "currency" text DEFAULT 'usd' NOT NULL,
  "condition" text NOT NULL,
  "frequency" text DEFAULT 'ONE_TIME' NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "triggered_count" integer DEFAULT 0 NOT NULL,
  "last_triggered_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "triggered_notifications" (
  "id" text PRIMARY KEY NOT NULL,
  "user_uid" text NOT NULL REFERENCES "users"("uid") ON DELETE CASCADE,
  "alert_id" text NOT NULL,
  "coin_id" text NOT NULL,
  "symbol" text NOT NULL,
  "message" text NOT NULL,
  "price_at_trigger" double precision NOT NULL,
  "target_price" double precision NOT NULL,
  "currency" text DEFAULT 'usd' NOT NULL,
  "condition" text NOT NULL,
  "is_read" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "portfolio_assets" (
  "id" text PRIMARY KEY NOT NULL,
  "user_uid" text NOT NULL REFERENCES "users"("uid") ON DELETE CASCADE,
  "coin_id" text NOT NULL,
  "symbol" text NOT NULL,
  "name" text NOT NULL,
  "quantity" double precision NOT NULL,
  "average_buy_price" double precision NOT NULL,
  "added_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "portfolio_user_coin_idx" ON "portfolio_assets" ("user_uid", "coin_id");

CREATE TABLE IF NOT EXISTS "portfolio_activities" (
  "id" text PRIMARY KEY NOT NULL,
  "user_uid" text NOT NULL REFERENCES "users"("uid") ON DELETE CASCADE,
  "type" text NOT NULL,
  "coin_id" text NOT NULL,
  "symbol" text NOT NULL,
  "amount" double precision NOT NULL,
  "price_usd" double precision NOT NULL,
  "timestamp" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "solana_wallets" (
  "id" text PRIMARY KEY NOT NULL,
  "user_uid" text NOT NULL REFERENCES "users"("uid") ON DELETE CASCADE,
  "label" text NOT NULL,
  "address" text NOT NULL,
  "provider" text DEFAULT 'WatchOnly' NOT NULL,
  "network" text DEFAULT 'mainnet-beta' NOT NULL,
  "connected_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "wallets_user_address_idx" ON "solana_wallets" ("user_uid", "address");

CREATE TABLE IF NOT EXISTS "admin_credentials" (
  "id" serial PRIMARY KEY NOT NULL,
  "password_hash" text NOT NULL,
  "password_salt" text NOT NULL,
  "claimed_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "market_reports" (
  "id" text PRIMARY KEY NOT NULL,
  "user_uid" text REFERENCES "users"("uid") ON DELETE SET NULL,
  "title" text NOT NULL,
  "period" text DEFAULT '24h' NOT NULL,
  "focus" text DEFAULT 'global' NOT NULL,
  "report_date" text,
  "market_regime" text DEFAULT 'Neutral' NOT NULL,
  "summary" text NOT NULL,
  "content" text NOT NULL,
  "metrics_json" text DEFAULT '{}' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "solana_token_launches" (
  "pool_address" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "dex" text NOT NULL,
  "base_token_symbol" text NOT NULL,
  "base_token_mint" text NOT NULL,
  "price_usd" double precision DEFAULT 0 NOT NULL,
  "initial_liquidity_usd" double precision DEFAULT 0 NOT NULL,
  "latest_liquidity_usd" double precision DEFAULT 0 NOT NULL,
  "latest_volume_24h_usd" double precision DEFAULT 0 NOT NULL,
  "buys_24h" integer DEFAULT 0 NOT NULL,
  "sells_24h" integer DEFAULT 0 NOT NULL,
  "fdv_usd" double precision,
  "pool_created_at" timestamp with time zone NOT NULL,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_checked_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "api_logs" (
  "id" serial PRIMARY KEY NOT NULL,
  "service" text NOT NULL,
  "endpoint" text NOT NULL,
  "status" text NOT NULL,
  "status_code" integer,
  "latency_ms" integer DEFAULT 0 NOT NULL,
  "error_message" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "market_snapshots" (
  "id" serial PRIMARY KEY NOT NULL,
  "crypto_id" integer REFERENCES "cryptos"("id") ON DELETE SET NULL,
  "coin_id" text NOT NULL,
  "symbol" text NOT NULL,
  "price_usd" double precision NOT NULL,
  "volume_24h" double precision NOT NULL,
  "market_cap" double precision NOT NULL,
  "captured_at" timestamp with time zone DEFAULT now() NOT NULL
);
`;

export async function ensureDatabaseSchema(): Promise<void> {
  if (schemaReady || !hasDatabaseConfig()) return;
  if (bootstrapPromise) return bootstrapPromise;

  bootstrapPromise = (async () => {
    try {
      const pool = createPool();
      const checkRes = await pool.query<{ cnt: number }>(
        "SELECT count(*)::int AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1)",
        [REQUIRED_TABLES]
      );
      if ((checkRes.rows[0]?.cnt ?? 0) >= REQUIRED_TABLES.length) {
        schemaReady = true;
        return;
      }

      const hasConnectionUrl = Boolean(
        process.env.DATABASE_URL?.trim() || process.env.SUPABASE_DB_URL?.trim()
      );
      const adminUser = process.env.SQL_ADMIN_USER?.trim();
      const adminPassword = process.env.SQL_ADMIN_PASSWORD;

      if (!hasConnectionUrl && process.env.SQL_HOST?.trim() && adminUser && adminPassword) {
        const useSsl = process.env.SQL_SSL === 'true';
        const adminPool = new Pool({
          host: process.env.SQL_HOST,
          port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
          user: adminUser,
          password: adminPassword,
          database: process.env.SQL_DB_NAME,
          ...(useSsl
            ? { ssl: { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' } }
            : {}),
          max: 2,
          connectionTimeoutMillis: 15000,
        });
        try {
          await adminPool.query(BOOTSTRAP_SQL);
          schemaReady = true;
        } finally {
          await adminPool.end().catch(() => undefined);
        }
        return;
      }

      await pool.query(BOOTSTRAP_SQL);
      schemaReady = true;
    } catch (err) {
      schemaReady = true;
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code !== '42501') {
        console.warn(
          '[PostgreSQL] Automatic schema bootstrap skipped:',
          err instanceof Error ? err.message : err
        );
      }
    } finally {
      bootstrapPromise = null;
    }
  })();

  return bootstrapPromise;
}
