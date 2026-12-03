import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  uid: text('uid').primaryKey(),
  email: text('email').notNull(),
  role: text('role').notNull().default('user'),
  firstName: text('first_name').notNull().default('CryptoPulse'),
  lastName: text('last_name').notNull().default('Analyst'),
  phone: text('phone').notNull().default(''),
  defaultCurrency: text('default_currency').notNull().default('usd'),
  defaultLanguage: text('default_language').notNull().default('English'),
  xHandle: text('x_handle').notNull().default(''),
  githubUrl: text('github_url').notNull().default(''),
  superteamUrl: text('superteam_url').notNull().default(''),
  bio: text('bio').notNull().default(''),
  avatarUrl: text('avatar_url')
    .notNull()
    .default('/src/assets/images/avatar_crypto_analyst_1796157230361.jpg'),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  soundEnabled: boolean('sound_enabled').notNull().default(false),
  seededWorkspace: boolean('seeded_workspace').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const cryptos = pgTable('cryptos', {
  id: serial('id').primaryKey(),
  coingeckoId: text('coingecko_id').notNull().unique(),
  name: text('name').notNull(),
  symbol: text('symbol').notNull(),
  image: text('image').notNull().default(''),
  marketCapRank: integer('market_cap_rank'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const watchlists = pgTable(
  'watchlists',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull().default('Main Watchlist'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('watchlists_user_name_idx').on(table.userUid, table.name)]
);

export const watchlistItems = pgTable(
  'watchlist_items',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    watchlistId: integer('watchlist_id').references(() => watchlists.id, { onDelete: 'cascade' }),
    cryptoId: integer('crypto_id').references(() => cryptos.id, { onDelete: 'set null' }),
    coinId: text('coin_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('watchlist_user_coin_idx').on(table.userUid, table.coinId)]
);

export const priceAlerts = pgTable('price_alerts', {
  id: text('id').primaryKey(),
  userUid: text('user_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  cryptoId: integer('crypto_id').references(() => cryptos.id, { onDelete: 'set null' }),
  coinId: text('coin_id').notNull(),
  symbol: text('symbol').notNull(),
  name: text('name').notNull(),
  targetPrice: doublePrecision('target_price').notNull(),
  currency: text('currency').notNull().default('usd'),
  condition: text('condition').notNull(),
  frequency: text('frequency').notNull().default('ONE_TIME'),
  isActive: boolean('is_active').notNull().default(true),
  triggeredCount: integer('triggered_count').notNull().default(0),
  lastTriggeredAt: timestamp('last_triggered_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const triggeredNotifications = pgTable('triggered_notifications', {
  id: text('id').primaryKey(),
  userUid: text('user_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  alertId: text('alert_id').notNull(),
  coinId: text('coin_id').notNull(),
  symbol: text('symbol').notNull(),
  message: text('message').notNull(),
  priceAtTrigger: doublePrecision('price_at_trigger').notNull(),
  targetPrice: doublePrecision('target_price').notNull(),
  currency: text('currency').notNull().default('usd'),
  condition: text('condition').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const portfolioAssets = pgTable(
  'portfolio_assets',
  {
    id: text('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    coinId: text('coin_id').notNull(),
    symbol: text('symbol').notNull(),
    name: text('name').notNull(),
    quantity: doublePrecision('quantity').notNull(),
    averageBuyPrice: doublePrecision('average_buy_price').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('portfolio_user_coin_idx').on(table.userUid, table.coinId)]
);

export const portfolioActivities = pgTable('portfolio_activities', {
  id: text('id').primaryKey(),
  userUid: text('user_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  coinId: text('coin_id').notNull(),
  symbol: text('symbol').notNull(),
  amount: doublePrecision('amount').notNull(),
  priceUsd: doublePrecision('price_usd').notNull(),
  timestamp: timestamp('timestamp', { withTimezone: true }).defaultNow().notNull(),
});

export const solanaWallets = pgTable(
  'solana_wallets',
  {
    id: text('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    address: text('address').notNull(),
    provider: text('provider').notNull().default('WatchOnly'),
    network: text('network').notNull().default('mainnet-beta'),
    connectedAt: timestamp('connected_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('wallets_user_address_idx').on(table.userUid, table.address)]
);

export const adminCredentials = pgTable('admin_credentials', {
  id: serial('id').primaryKey(),
  passwordHash: text('password_hash').notNull(),
  passwordSalt: text('password_salt').notNull(),
  claimedAt: timestamp('claimed_at', { withTimezone: true }).defaultNow().notNull(),
});

export const marketReports = pgTable('market_reports', {
  id: text('id').primaryKey(),
  userUid: text('user_uid').references(() => users.uid, { onDelete: 'set null' }),
  title: text('title').notNull(),
  period: text('period').notNull().default('24h'),
  focus: text('focus').notNull().default('global'),
  reportDate: text('report_date'),
  marketRegime: text('market_regime').notNull().default('Neutral'),
  summary: text('summary').notNull(),
  content: text('content').notNull(),
  metricsJson: text('metrics_json').notNull().default('{}'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const solanaTokenLaunches = pgTable('solana_token_launches', {
  poolAddress: text('pool_address').primaryKey(),
  name: text('name').notNull(),
  dex: text('dex').notNull(),
  baseTokenSymbol: text('base_token_symbol').notNull(),
  baseTokenMint: text('base_token_mint').notNull(),
  priceUsd: doublePrecision('price_usd').notNull().default(0),
  initialLiquidityUsd: doublePrecision('initial_liquidity_usd').notNull().default(0),
  latestLiquidityUsd: doublePrecision('latest_liquidity_usd').notNull().default(0),
  latestVolume24hUsd: doublePrecision('latest_volume_24h_usd').notNull().default(0),
  buys24h: integer('buys_24h').notNull().default(0),
  sells24h: integer('sells_24h').notNull().default(0),
  fdvUsd: doublePrecision('fdv_usd'),
  poolCreatedAt: timestamp('pool_created_at', { withTimezone: true }).notNull(),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).defaultNow().notNull(),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }).defaultNow().notNull(),
});

export const apiLogs = pgTable('api_logs', {
  id: serial('id').primaryKey(),
  service: text('service').notNull(),
  endpoint: text('endpoint').notNull(),
  status: text('status').notNull(),
  statusCode: integer('status_code'),
  latencyMs: integer('latency_ms').notNull().default(0),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const marketSnapshots = pgTable('market_snapshots', {
  id: serial('id').primaryKey(),
  cryptoId: integer('crypto_id').references(() => cryptos.id, { onDelete: 'set null' }),
  coinId: text('coin_id').notNull(),
  symbol: text('symbol').notNull(),
  priceUsd: doublePrecision('price_usd').notNull(),
  volume24h: doublePrecision('volume_24h').notNull(),
  marketCap: doublePrecision('market_cap').notNull(),
  capturedAt: timestamp('captured_at', { withTimezone: true }).defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  watchlists: many(watchlists),
  watchlistItems: many(watchlistItems),
  priceAlerts: many(priceAlerts),
  triggeredNotifications: many(triggeredNotifications),
  portfolioAssets: many(portfolioAssets),
  portfolioActivities: many(portfolioActivities),
  solanaWallets: many(solanaWallets),
  marketReports: many(marketReports),
}));

export const cryptosRelations = relations(cryptos, ({ many }) => ({
  watchlistItems: many(watchlistItems),
  priceAlerts: many(priceAlerts),
  marketSnapshots: many(marketSnapshots),
}));

export const watchlistsRelations = relations(watchlists, ({ one, many }) => ({
  user: one(users, {
    fields: [watchlists.userUid],
    references: [users.uid],
  }),
  items: many(watchlistItems),
}));

export const watchlistItemsRelations = relations(watchlistItems, ({ one }) => ({
  user: one(users, {
    fields: [watchlistItems.userUid],
    references: [users.uid],
  }),
  watchlist: one(watchlists, {
    fields: [watchlistItems.watchlistId],
    references: [watchlists.id],
  }),
  crypto: one(cryptos, {
    fields: [watchlistItems.cryptoId],
    references: [cryptos.id],
  }),
}));

export const priceAlertsRelations = relations(priceAlerts, ({ one }) => ({
  user: one(users, {
    fields: [priceAlerts.userUid],
    references: [users.uid],
  }),
  crypto: one(cryptos, {
    fields: [priceAlerts.cryptoId],
    references: [cryptos.id],
  }),
}));

export const triggeredNotificationsRelations = relations(triggeredNotifications, ({ one }) => ({
  user: one(users, {
    fields: [triggeredNotifications.userUid],
    references: [users.uid],
  }),
}));

export const portfolioAssetsRelations = relations(portfolioAssets, ({ one }) => ({
  user: one(users, {
    fields: [portfolioAssets.userUid],
    references: [users.uid],
  }),
}));

export const portfolioActivitiesRelations = relations(portfolioActivities, ({ one }) => ({
  user: one(users, {
    fields: [portfolioActivities.userUid],
    references: [users.uid],
  }),
}));

export const solanaWalletsRelations = relations(solanaWallets, ({ one }) => ({
  user: one(users, {
    fields: [solanaWallets.userUid],
    references: [users.uid],
  }),
}));

export const marketReportsRelations = relations(marketReports, ({ one }) => ({
  user: one(users, {
    fields: [marketReports.userUid],
    references: [users.uid],
  }),
}));

export const marketSnapshotsRelations = relations(marketSnapshots, ({ one }) => ({
  crypto: one(cryptos, {
    fields: [marketSnapshots.cryptoId],
    references: [cryptos.id],
  }),
}));
