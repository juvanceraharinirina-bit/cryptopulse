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

export const watchlistItems = pgTable(
  'watchlist_items',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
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

export const usersRelations = relations(users, ({ many }) => ({
  watchlistItems: many(watchlistItems),
  priceAlerts: many(priceAlerts),
  triggeredNotifications: many(triggeredNotifications),
  portfolioAssets: many(portfolioAssets),
  portfolioActivities: many(portfolioActivities),
  solanaWallets: many(solanaWallets),
}));

export const watchlistItemsRelations = relations(watchlistItems, ({ one }) => ({
  user: one(users, {
    fields: [watchlistItems.userUid],
    references: [users.uid],
  }),
}));

export const priceAlertsRelations = relations(priceAlerts, ({ one }) => ({
  user: one(users, {
    fields: [priceAlerts.userUid],
    references: [users.uid],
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
