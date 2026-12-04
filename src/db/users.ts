import crypto from 'crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  portfolioActivities,
  portfolioAssets,
  priceAlerts,
  solanaWallets,
  triggeredNotifications,
  users,
  watchlistItems,
  watchlists,
} from './schema.ts';
import type { CurrencyCode, UserProfile } from '../types/crypto.ts';

function splitDisplayName(displayName?: string | null, email?: string): {
  firstName: string;
  lastName: string;
} {
  const cleaned = (displayName || '').trim();
  if (cleaned) {
    const parts = cleaned.split(/\s+/);
    return {
      firstName: parts[0].slice(0, 50),
      lastName: (parts.slice(1).join(' ') || '').slice(0, 50),
    };
  }
  const handle = (email || 'user').split('@')[0] || 'User';
  return {
    firstName: handle.slice(0, 50),
    lastName: '',
  };
}

function mapRowToProfile(row: typeof users.$inferSelect): UserProfile {
  return {
    id: row.uid,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    defaultCurrency: (['usd', 'eur', 'btc'].includes(row.defaultCurrency)
      ? row.defaultCurrency
      : 'usd') as CurrencyCode,
    defaultLanguage: row.defaultLanguage,
    xHandle: row.xHandle,
    githubUrl: row.githubUrl,
    superteamUrl: row.superteamUrl,
    bio: row.bio,
    avatarUrl: row.avatarUrl,
    notificationsEnabled: row.notificationsEnabled,
    soundEnabled: row.soundEnabled,
    isAuthenticated: true,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoURL?: string | null;
}): Promise<UserProfile> {
  try {
    const normalizedEmail = (params.email || `${params.uid}@users.cryptopulse.app`)
      .trim()
      .toLowerCase();
    const { firstName, lastName } = splitDisplayName(params.displayName, normalizedEmail);
    const avatarUrl = params.photoURL?.trim() || '';

    const upserted = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: normalizedEmail,
        firstName,
        lastName,
        avatarUrl,
        seededWorkspace: true,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          ...(avatarUrl ? { avatarUrl } : {}),
        },
      })
      .returning();

    return mapRowToProfile(upserted[0]);
  } catch (error) {
    console.error('Database query failed (getOrCreateUser):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserProfileByUid(uid: string): Promise<UserProfile | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (rows.length === 0) return null;
    return mapRowToProfile(rows[0]);
  } catch (error) {
    console.error('Database query failed (getUserProfileByUid):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateUserProfileByUid(
  uid: string,
  updates: Partial<{
    firstName: string;
    lastName: string;
    phone: string;
    defaultCurrency: CurrencyCode;
    defaultLanguage: string;
    xHandle: string;
    githubUrl: string;
    superteamUrl: string;
    bio: string;
    notificationsEnabled: boolean;
    soundEnabled: boolean;
  }>
): Promise<UserProfile> {
  try {
    const rows = await db
      .update(users)
      .set(updates)
      .where(eq(users.uid, uid))
      .returning();

    if (rows.length === 0) {
      throw new Error('User profile not found.');
    }
    return mapRowToProfile(rows[0]);
  } catch (error) {
    console.error('Database query failed (updateUserProfileByUid):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getAllUserUids(): Promise<string[]> {
  try {
    const rows = await db.select({ uid: users.uid }).from(users);
    return rows.map((r) => r.uid);
  } catch (error) {
    console.error('Database query failed (getAllUserUids):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getAdminUsersSummaryPg(): Promise<
  Array<{
    id: string;
    email: string;
    fullName: string;
    watchlistCount: number;
    alertsCount: number;
    walletsCount: number;
    portfolioCount: number;
    createdAt: string;
  }>
> {
  try {
    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
    const [wlCounts, alCounts, waCounts, pfCounts] = await Promise.all([
      db
        .select({ userUid: watchlistItems.userUid, count: sql<number>`count(*)::int` })
        .from(watchlistItems)
        .groupBy(watchlistItems.userUid),
      db
        .select({ userUid: priceAlerts.userUid, count: sql<number>`count(*)::int` })
        .from(priceAlerts)
        .groupBy(priceAlerts.userUid),
      db
        .select({ userUid: solanaWallets.userUid, count: sql<number>`count(*)::int` })
        .from(solanaWallets)
        .groupBy(solanaWallets.userUid),
      db
        .select({ userUid: portfolioAssets.userUid, count: sql<number>`count(*)::int` })
        .from(portfolioAssets)
        .groupBy(portfolioAssets.userUid),
    ]);

    const wlMap = new Map(wlCounts.map((r) => [r.userUid, r.count]));
    const alMap = new Map(alCounts.map((r) => [r.userUid, r.count]));
    const waMap = new Map(waCounts.map((r) => [r.userUid, r.count]));
    const pfMap = new Map(pfCounts.map((r) => [r.userUid, r.count]));

    return allUsers.map((u) => ({
      id: u.uid,
      email: u.email,
      fullName: `${u.firstName} ${u.lastName}`.trim(),
      watchlistCount: wlMap.get(u.uid) ?? 0,
      alertsCount: alMap.get(u.uid) ?? 0,
      walletsCount: waMap.get(u.uid) ?? 0,
      portfolioCount: pfMap.get(u.uid) ?? 0,
      createdAt: u.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (getAdminUsersSummaryPg):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteUserByUid(uid: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(users)
      .where(eq(users.uid, uid))
      .returning({ uid: users.uid });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed (deleteUserByUid):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function countAdminAlertsAndWallets(): Promise<{
  totalAlerts: number;
  totalWallets: number;
  totalNotifications: number;
}> {
  try {
    const [alertsRes, walletsRes, notifRes] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(priceAlerts),
      db.select({ count: sql<number>`count(*)::int` }).from(solanaWallets),
      db.select({ count: sql<number>`count(*)::int` }).from(triggeredNotifications),
    ]);
    return {
      totalAlerts: alertsRes[0]?.count ?? 0,
      totalWallets: walletsRes[0]?.count ?? 0,
      totalNotifications: notifRes[0]?.count ?? 0,
    };
  } catch (error) {
    console.error('Database query failed (countAdminAlertsAndWallets):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
