import crypto from 'crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminCredentials,
  cryptos,
  portfolioActivities,
  portfolioAssets,
  priceAlerts,
  solanaWallets,
  triggeredNotifications,
  watchlistItems,
  watchlists,
} from './schema.ts';
import type {
  AlertCondition,
  AlertFrequency,
  CurrencyCode,
  PortfolioActivity,
  PortfolioAsset,
  PriceAlert,
  SolanaWalletRecord,
  TriggeredNotification,
} from '../types/crypto.ts';

function mapAlert(row: typeof priceAlerts.$inferSelect): PriceAlert {
  return {
    id: row.id,
    coinId: row.coinId,
    symbol: row.symbol,
    name: row.name,
    targetPrice: row.targetPrice,
    currency: (['usd', 'eur', 'btc'].includes(row.currency)
      ? row.currency
      : 'usd') as CurrencyCode,
    condition: (row.condition === 'BELOW' ? 'BELOW' : 'ABOVE') as AlertCondition,
    frequency: (row.frequency === 'REPEAT' ? 'REPEAT' : 'ONE_TIME') as AlertFrequency,
    isActive: row.isActive,
    triggeredCount: row.triggeredCount,
    lastTriggeredAt: row.lastTriggeredAt ? row.lastTriggeredAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapNotification(row: typeof triggeredNotifications.$inferSelect): TriggeredNotification {
  return {
    id: row.id,
    alertId: row.alertId,
    coinId: row.coinId,
    symbol: row.symbol,
    message: row.message,
    priceAtTrigger: row.priceAtTrigger,
    targetPrice: row.targetPrice,
    currency: (['usd', 'eur', 'btc'].includes(row.currency)
      ? row.currency
      : 'usd') as CurrencyCode,
    condition: (row.condition === 'BELOW' ? 'BELOW' : 'ABOVE') as AlertCondition,
    isRead: row.isRead,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapAsset(row: typeof portfolioAssets.$inferSelect): PortfolioAsset {
  return {
    id: row.id,
    coinId: row.coinId,
    symbol: row.symbol,
    name: row.name,
    quantity: row.quantity,
    averageBuyPrice: row.averageBuyPrice,
    addedAt: row.addedAt.toISOString(),
  };
}

function mapActivity(row: typeof portfolioActivities.$inferSelect): PortfolioActivity {
  return {
    id: row.id,
    type: (['BUY', 'RECEIVE', 'SELL', 'ALERT'].includes(row.type)
      ? row.type
      : 'BUY') as PortfolioActivity['type'],
    coinId: row.coinId,
    symbol: row.symbol,
    amount: row.amount,
    priceUsd: row.priceUsd,
    timestamp: row.timestamp.toISOString(),
  };
}

function mapWallet(row: typeof solanaWallets.$inferSelect): SolanaWalletRecord {
  return {
    id: row.id,
    label: row.label,
    address: row.address,
    provider: (['Phantom', 'Solflare', 'Backpack', 'WatchOnly'].includes(row.provider)
      ? row.provider
      : 'WatchOnly') as SolanaWalletRecord['provider'],
    network: 'mainnet-beta',
    connectedAt: row.connectedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Watchlist
// ---------------------------------------------------------------------------
export async function ensureDefaultWatchlist(uid: string): Promise<number> {
  const existing = await db
    .select({ id: watchlists.id })
    .from(watchlists)
    .where(eq(watchlists.userUid, uid))
    .orderBy(asc(watchlists.id))
    .limit(1);
  if (existing[0]) return existing[0].id;

  const inserted = await db
    .insert(watchlists)
    .values({ userUid: uid, name: 'Main Watchlist' })
    .onConflictDoNothing()
    .returning({ id: watchlists.id });
  if (inserted[0]) return inserted[0].id;

  const retry = await db
    .select({ id: watchlists.id })
    .from(watchlists)
    .where(eq(watchlists.userUid, uid))
    .limit(1);
  return retry[0].id;
}

async function resolveCryptoId(
  coinId: string,
  meta?: { name?: string; symbol?: string }
): Promise<number | null> {
  try {
    const cgId = coinId.trim().toLowerCase();
    const existing = await db
      .select({ id: cryptos.id })
      .from(cryptos)
      .where(eq(cryptos.coingeckoId, cgId))
      .limit(1);
    if (existing[0]) return existing[0].id;

    const inserted = await db
      .insert(cryptos)
      .values({
        coingeckoId: cgId,
        name: meta?.name || cgId,
        symbol: (meta?.symbol || cgId).toUpperCase(),
      })
      .onConflictDoNothing()
      .returning({ id: cryptos.id });
    if (inserted[0]) return inserted[0].id;

    const retry = await db
      .select({ id: cryptos.id })
      .from(cryptos)
      .where(eq(cryptos.coingeckoId, cgId))
      .limit(1);
    return retry[0]?.id ?? null;
  } catch {
    return null;
  }
}

export async function getUserWatchlist(uid: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ coinId: watchlistItems.coinId })
      .from(watchlistItems)
      .where(eq(watchlistItems.userUid, uid))
      .orderBy(asc(watchlistItems.id));
    return rows.map((r) => r.coinId);
  } catch (error) {
    console.error('Database query failed (getUserWatchlist):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function addUserWatchlistCoin(uid: string, coinId: string): Promise<string[]> {
  try {
    const id = coinId.trim().toLowerCase();
    const [watchlistId, cryptoId] = await Promise.all([
      ensureDefaultWatchlist(uid),
      resolveCryptoId(id),
    ]);
    await db
      .insert(watchlistItems)
      .values({ userUid: uid, watchlistId, cryptoId, coinId: id })
      .onConflictDoNothing();
    return await getUserWatchlist(uid);
  } catch (error) {
    console.error('Database query failed (addUserWatchlistCoin):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function removeUserWatchlistCoin(uid: string, coinId: string): Promise<string[]> {
  try {
    const target = coinId.trim().toLowerCase();
    await db
      .delete(watchlistItems)
      .where(and(eq(watchlistItems.userUid, uid), eq(watchlistItems.coinId, target)));
    return await getUserWatchlist(uid);
  } catch (error) {
    console.error('Database query failed (removeUserWatchlistCoin):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getAllTrackedCoinIdsFromDb(): Promise<string[]> {
  try {
    const [wlRows, alertRows] = await Promise.all([
      db.selectDistinct({ coinId: watchlistItems.coinId }).from(watchlistItems),
      db
        .selectDistinct({ coinId: priceAlerts.coinId })
        .from(priceAlerts)
        .where(eq(priceAlerts.isActive, true)),
    ]);
    return Array.from(new Set([...wlRows.map((r) => r.coinId), ...alertRows.map((r) => r.coinId)]));
  } catch (error) {
    console.error('Database query failed (getAllTrackedCoinIdsFromDb):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Price Alerts & Notifications
// ---------------------------------------------------------------------------
export async function getUserAlerts(uid: string): Promise<PriceAlert[]> {
  try {
    const rows = await db
      .select()
      .from(priceAlerts)
      .where(eq(priceAlerts.userUid, uid))
      .orderBy(desc(priceAlerts.createdAt));
    return rows.map(mapAlert);
  } catch (error) {
    console.error('Database query failed (getUserAlerts):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getAllActiveAlertsAcrossUsers(): Promise<
  Array<{ userUid: string; alert: PriceAlert }>
> {
  try {
    const rows = await db
      .select()
      .from(priceAlerts)
      .where(eq(priceAlerts.isActive, true));
    return rows.map((r) => ({ userUid: r.userUid, alert: mapAlert(r) }));
  } catch (error) {
    console.error('Database query failed (getAllActiveAlertsAcrossUsers):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createUserAlert(
  uid: string,
  params: {
    coinId: string;
    symbol: string;
    name: string;
    targetPrice: number;
    currency: CurrencyCode;
    condition: AlertCondition;
    frequency: AlertFrequency;
  }
): Promise<PriceAlert> {
  try {
    const id = `alert-${crypto.randomUUID()}`;
    const cryptoId = await resolveCryptoId(params.coinId, {
      name: params.name,
      symbol: params.symbol,
    });
    const inserted = await db
      .insert(priceAlerts)
      .values({
        id,
        userUid: uid,
        cryptoId,
        coinId: params.coinId.toLowerCase(),
        symbol: params.symbol.toUpperCase(),
        name: params.name,
        targetPrice: params.targetPrice,
        currency: params.currency,
        condition: params.condition,
        frequency: params.frequency,
        isActive: true,
        triggeredCount: 0,
      })
      .returning();
    return mapAlert(inserted[0]);
  } catch (error) {
    console.error('Database query failed (createUserAlert):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateUserAlert(
  uid: string,
  alertId: string,
  updates: Partial<{
    isActive: boolean;
    targetPrice: number;
    currency: CurrencyCode;
  }>
): Promise<PriceAlert | null> {
  try {
    const updated = await db
      .update(priceAlerts)
      .set(updates)
      .where(and(eq(priceAlerts.id, alertId), eq(priceAlerts.userUid, uid)))
      .returning();
    return updated[0] ? mapAlert(updated[0]) : null;
  } catch (error) {
    console.error('Database query failed (updateUserAlert):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function markAlertTriggeredInDb(params: {
  uid: string;
  alertId: string;
  triggeredCount: number;
  lastTriggeredAt: Date;
  isActive: boolean;
}): Promise<PriceAlert | null> {
  try {
    const updated = await db
      .update(priceAlerts)
      .set({
        triggeredCount: params.triggeredCount,
        lastTriggeredAt: params.lastTriggeredAt,
        isActive: params.isActive,
      })
      .where(and(eq(priceAlerts.id, params.alertId), eq(priceAlerts.userUid, params.uid)))
      .returning();
    return updated[0] ? mapAlert(updated[0]) : null;
  } catch (error) {
    console.error('Database query failed (markAlertTriggeredInDb):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteUserAlert(uid: string, alertId: string): Promise<PriceAlert[]> {
  try {
    await db
      .delete(priceAlerts)
      .where(and(eq(priceAlerts.id, alertId), eq(priceAlerts.userUid, uid)));
    return await getUserAlerts(uid);
  } catch (error) {
    console.error('Database query failed (deleteUserAlert):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserNotifications(uid: string): Promise<TriggeredNotification[]> {
  try {
    const rows = await db
      .select()
      .from(triggeredNotifications)
      .where(eq(triggeredNotifications.userUid, uid))
      .orderBy(desc(triggeredNotifications.createdAt))
      .limit(40);
    return rows.map(mapNotification);
  } catch (error) {
    console.error('Database query failed (getUserNotifications):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function insertUserNotification(
  uid: string,
  params: {
    alertId: string;
    coinId: string;
    symbol: string;
    message: string;
    priceAtTrigger: number;
    targetPrice: number;
    currency: CurrencyCode;
    condition: AlertCondition;
  }
): Promise<TriggeredNotification> {
  try {
    const inserted = await db
      .insert(triggeredNotifications)
      .values({
        id: `notif-${crypto.randomUUID()}`,
        userUid: uid,
        alertId: params.alertId,
        coinId: params.coinId,
        symbol: params.symbol,
        message: params.message,
        priceAtTrigger: params.priceAtTrigger,
        targetPrice: params.targetPrice,
        currency: params.currency,
        condition: params.condition,
        isRead: false,
      })
      .returning();
    return mapNotification(inserted[0]);
  } catch (error) {
    console.error('Database query failed (insertUserNotification):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function markUserNotificationsRead(uid: string): Promise<TriggeredNotification[]> {
  try {
    await db
      .update(triggeredNotifications)
      .set({ isRead: true })
      .where(eq(triggeredNotifications.userUid, uid));
    return await getUserNotifications(uid);
  } catch (error) {
    console.error('Database query failed (markUserNotificationsRead):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteUserNotification(
  uid: string,
  notifId: string
): Promise<TriggeredNotification[]> {
  try {
    await db
      .delete(triggeredNotifications)
      .where(and(eq(triggeredNotifications.id, notifId), eq(triggeredNotifications.userUid, uid)));
    return await getUserNotifications(uid);
  } catch (error) {
    console.error('Database query failed (deleteUserNotification):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function clearUserNotifications(uid: string): Promise<TriggeredNotification[]> {
  try {
    await db.delete(triggeredNotifications).where(eq(triggeredNotifications.userUid, uid));
    return [];
  } catch (error) {
    console.error('Database query failed (clearUserNotifications):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Portfolio
// ---------------------------------------------------------------------------
export async function getUserPortfolio(
  uid: string
): Promise<{ assets: PortfolioAsset[]; activity: PortfolioActivity[] }> {
  try {
    const [assetRows, actRows] = await Promise.all([
      db
        .select()
        .from(portfolioAssets)
        .where(eq(portfolioAssets.userUid, uid))
        .orderBy(desc(portfolioAssets.addedAt)),
      db
        .select()
        .from(portfolioActivities)
        .where(eq(portfolioActivities.userUid, uid))
        .orderBy(desc(portfolioActivities.timestamp))
        .limit(30),
    ]);
    return {
      assets: assetRows.map(mapAsset),
      activity: actRows.map(mapActivity),
    };
  } catch (error) {
    console.error('Database query failed (getUserPortfolio):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function buyPortfolioAsset(
  uid: string,
  params: {
    coinId: string;
    symbol: string;
    name: string;
    quantity: number;
    averageBuyPrice: number;
  }
): Promise<{ assets: PortfolioAsset[]; activity: PortfolioActivity[] }> {
  try {
    const coinId = params.coinId.toLowerCase();
    const symbol = params.symbol.toUpperCase();

    const existingRows = await db
      .select()
      .from(portfolioAssets)
      .where(and(eq(portfolioAssets.userUid, uid), eq(portfolioAssets.coinId, coinId)))
      .limit(1);

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      const totalQty = existing.quantity + params.quantity;
      const weightedAvg =
        totalQty > 0
          ? (existing.quantity * existing.averageBuyPrice +
              params.quantity * params.averageBuyPrice) /
            totalQty
          : params.averageBuyPrice;

      await db
        .update(portfolioAssets)
        .set({ quantity: totalQty, averageBuyPrice: weightedAvg })
        .where(eq(portfolioAssets.id, existing.id));
    } else {
      await db.insert(portfolioAssets).values({
        id: `asset-${crypto.randomUUID()}`,
        userUid: uid,
        coinId,
        symbol,
        name: params.name,
        quantity: params.quantity,
        averageBuyPrice: params.averageBuyPrice,
      });
    }

    await db.insert(portfolioActivities).values({
      id: `act-${crypto.randomUUID()}`,
      userUid: uid,
      type: 'BUY',
      coinId,
      symbol,
      amount: params.quantity,
      priceUsd: params.averageBuyPrice,
    });

    return await getUserPortfolio(uid);
  } catch (error) {
    console.error('Database query failed (buyPortfolioAsset):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function sellPortfolioAsset(
  uid: string,
  params: {
    coinId: string;
    quantity: number;
    sellPriceUsd: number;
  }
): Promise<{ assets: PortfolioAsset[]; activity: PortfolioActivity[] } | null> {
  try {
    const coinId = params.coinId.toLowerCase();
    const existingRows = await db
      .select()
      .from(portfolioAssets)
      .where(and(eq(portfolioAssets.userUid, uid), eq(portfolioAssets.coinId, coinId)))
      .limit(1);

    if (existingRows.length === 0) return null;
    const existing = existingRows[0];
    const soldQty = Math.min(existing.quantity, params.quantity);
    const remaining = existing.quantity - soldQty;

    if (remaining <= 1e-8) {
      await db.delete(portfolioAssets).where(eq(portfolioAssets.id, existing.id));
    } else {
      await db
        .update(portfolioAssets)
        .set({ quantity: remaining })
        .where(eq(portfolioAssets.id, existing.id));
    }

    await db.insert(portfolioActivities).values({
      id: `act-${crypto.randomUUID()}`,
      userUid: uid,
      type: 'SELL',
      coinId: existing.coinId,
      symbol: existing.symbol,
      amount: soldQty,
      priceUsd: params.sellPriceUsd,
    });

    return await getUserPortfolio(uid);
  } catch (error) {
    console.error('Database query failed (sellPortfolioAsset):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deletePortfolioAsset(
  uid: string,
  assetId: string
): Promise<{ assets: PortfolioAsset[]; activity: PortfolioActivity[] }> {
  try {
    await db
      .delete(portfolioAssets)
      .where(and(eq(portfolioAssets.id, assetId), eq(portfolioAssets.userUid, uid)));
    return await getUserPortfolio(uid);
  } catch (error) {
    console.error('Database query failed (deletePortfolioAsset):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Solana Wallets
// ---------------------------------------------------------------------------
export async function getUserWallets(uid: string): Promise<SolanaWalletRecord[]> {
  try {
    const rows = await db
      .select()
      .from(solanaWallets)
      .where(eq(solanaWallets.userUid, uid))
      .orderBy(desc(solanaWallets.connectedAt));
    return rows.map(mapWallet);
  } catch (error) {
    console.error('Database query failed (getUserWallets):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertUserWallet(
  uid: string,
  params: {
    address: string;
    label: string;
    provider: 'Phantom' | 'Solflare' | 'Backpack' | 'WatchOnly';
  }
): Promise<SolanaWalletRecord[]> {
  try {
    const trimmedAddr = params.address.trim();
    await db
      .insert(solanaWallets)
      .values({
        id: `wallet-${crypto.randomUUID()}`,
        userUid: uid,
        label: params.label.trim(),
        address: trimmedAddr,
        provider: params.provider,
        network: 'mainnet-beta',
      })
      .onConflictDoUpdate({
        target: [solanaWallets.userUid, solanaWallets.address],
        set: {
          label: params.label.trim(),
          provider: params.provider,
        },
      });
    return await getUserWallets(uid);
  } catch (error) {
    console.error('Database query failed (upsertUserWallet):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function renameUserWallet(
  uid: string,
  walletId: string,
  label: string
): Promise<SolanaWalletRecord[] | null> {
  try {
    const updated = await db
      .update(solanaWallets)
      .set({ label: label.trim() })
      .where(and(eq(solanaWallets.id, walletId), eq(solanaWallets.userUid, uid)))
      .returning();
    if (updated.length === 0) return null;
    return await getUserWallets(uid);
  } catch (error) {
    console.error('Database query failed (renameUserWallet):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteUserWallet(
  uid: string,
  walletId: string
): Promise<SolanaWalletRecord[]> {
  try {
    await db
      .delete(solanaWallets)
      .where(and(eq(solanaWallets.id, walletId), eq(solanaWallets.userUid, uid)));
    return await getUserWallets(uid);
  } catch (error) {
    console.error('Database query failed (deleteUserWallet):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Admin Credentials (stored in PostgreSQL)
// ---------------------------------------------------------------------------
export async function getStoredAdminCredential(): Promise<{
  passwordHash: string;
  passwordSalt: string;
} | null> {
  try {
    const rows = await db.select().from(adminCredentials).limit(1);
    return rows[0]
      ? { passwordHash: rows[0].passwordHash, passwordSalt: rows[0].passwordSalt }
      : null;
  } catch (error) {
    console.error('Database query failed (getStoredAdminCredential):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function saveAdminCredential(
  passwordHash: string,
  passwordSalt: string
): Promise<boolean> {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx.select({ id: adminCredentials.id }).from(adminCredentials).limit(1);
      if (existing.length > 0) {
        return false;
      }
      await tx.insert(adminCredentials).values({ passwordHash, passwordSalt });
      return true;
    });
  } catch (error) {
    console.error('Database query failed (saveAdminCredential):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
