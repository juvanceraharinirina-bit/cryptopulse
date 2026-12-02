import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import {
  clearCoinGeckoCache,
  getCoinDetail,
  getCoinGeckoCacheStats,
  getCoinHistory,
  getGlobalMarketData,
  getMarketCoins,
  getSimplePrices,
  getTrendingCoins,
  searchCoinGecko,
} from './server/coingecko.ts';
import {
  fetchLiveSolanaSlot,
  fetchSolanaWalletPortfolio,
  isValidSolanaAddress,
} from './server/solana.ts';
import {
  countAdminAlertsAndWallets,
  deleteUserByUid,
  getAdminUsersSummaryPg,
  getUserProfileByUid,
  updateUserProfileByUid,
} from './src/db/users.ts';
import {
  addUserWatchlistCoin,
  buyPortfolioAsset,
  clearUserNotifications,
  createUserAlert,
  deletePortfolioAsset,
  deleteUserAlert,
  deleteUserNotification,
  deleteUserWallet,
  getAllActiveAlertsAcrossUsers,
  getAllTrackedCoinIdsFromDb,
  getStoredAdminCredential,
  getUserAlerts,
  getUserNotifications,
  getUserPortfolio,
  getUserWallets,
  getUserWatchlist,
  insertUserNotification,
  markAlertTriggeredInDb,
  markUserNotificationsRead,
  removeUserWatchlistCoin,
  renameUserWallet,
  saveAdminCredential,
  sellPortfolioAsset,
  updateUserAlert,
  upsertUserWallet,
} from './src/db/workspace.ts';
import {
  AuthRequest,
  requireAuth,
  verifyFirebaseBearerToken,
} from './src/middleware/auth.ts';
import {
  CurrencyCode,
  LivePriceTick,
  PriceAlert,
  TriggeredNotification,
  WsServerEvent,
} from './src/types/crypto.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ADMIN_SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

function hashPasscode(passcode: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

function verifyPasscode(passcode: string, storedHash: string, salt: string): boolean {
  if (!storedHash || !salt) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function createAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 12,
      jti: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SIGNING_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function getAdminToken(req: Request): string | undefined {
  const header = req.headers['x-admin-token'];
  return typeof header === 'string' ? header.trim() : undefined;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!verifyAdminToken(getAdminToken(req))) {
    res.status(403).json({ error: 'Administrator authentication required.' });
    return;
  }
  next();
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // ---------------------------------------------------------------------------
  // Health & Public Market Endpoints (CoinGecko Proxy)
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'cryptopulse-api',
      database: 'postgresql',
      timestamp: new Date().toISOString(),
      hasCoinGeckoKey: Boolean(process.env.COINGECKO_API_KEY),
    });
  });

  app.get('/api/coins/markets', async (req, res) => {
    try {
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const perPage = Number(req.query.per_page) || 50;
      const page = Number(req.query.page) || 1;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const ids = typeof req.query.ids === 'string' ? req.query.ids : undefined;
      const data = await getMarketCoins({ vsCurrency: vs, perPage, page, category, ids });
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: 'Failed to fetch market coins', details: String(err) });
    }
  });

  app.get('/api/coins/trending', async (_req, res) => {
    try {
      const data = await getTrendingCoins();
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: 'Failed to fetch trending coins', details: String(err) });
    }
  });

  app.get('/api/market/global', async (_req, res) => {
    try {
      const data = await getGlobalMarketData();
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: 'Failed to fetch global market stats', details: String(err) });
    }
  });

  app.get('/api/coins/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const data = await searchCoinGecko(q);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: 'Failed to search CoinGecko', details: String(err) });
    }
  });

  app.get('/api/coins/prices', async (req, res) => {
    try {
      const rawIds = typeof req.query.ids === 'string' ? req.query.ids : 'bitcoin,ethereum,solana';
      const ids = rawIds
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 60);
      const data = await getSimplePrices(ids);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: 'Failed to fetch simple prices', details: String(err) });
    }
  });

  app.get('/api/coins/:id', async (req, res) => {
    try {
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const detail = await getCoinDetail(req.params.id, vs);
      res.json(detail);
    } catch (err) {
      res.status(502).json({ error: 'Failed to fetch coin details', details: String(err) });
    }
  });

  app.get('/api/coins/:id/history', async (req, res) => {
    try {
      const days = typeof req.query.days === 'string' ? req.query.days : '7';
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const points = await getCoinHistory(req.params.id, days, vs);
      res.json({ coinId: req.params.id, days, points });
    } catch (err) {
      res.status(502).json({ error: 'Failed to fetch coin history', details: String(err) });
    }
  });

  app.get('/api/compare', async (req, res) => {
    try {
      const rawIds = typeof req.query.ids === 'string' ? req.query.ids : 'bitcoin,ethereum,solana';
      const ids = rawIds
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 4);
      const days = typeof req.query.days === 'string' ? req.query.days : '30';
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const results = await Promise.all(
        ids.map(async (id) => ({
          id,
          history: await getCoinHistory(id, days, vs),
        }))
      );
      res.json({ days, series: results });
    } catch (err) {
      res.status(502).json({ error: 'Failed to compare coins', details: String(err) });
    }
  });

  // ---------------------------------------------------------------------------
  // Solana On-Chain RPC Proxy
  // ---------------------------------------------------------------------------
  app.get('/api/solana/wallet/:address', async (req, res) => {
    try {
      const address = req.params.address;
      if (!isValidSolanaAddress(address)) {
        res.status(400).json({ error: 'Invalid Solana wallet address.' });
        return;
      }
      const portfolio = await fetchSolanaWalletPortfolio(address);
      res.json(portfolio);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Solana RPC request failed';
      res.status(502).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Auth & Profile (Firebase Auth + PostgreSQL)
  // ---------------------------------------------------------------------------
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getUserProfileByUid(req.user!.uid);
      if (!user) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }
      res.json({ user });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load profile.',
      });
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  const profilePatchSchema = z.object({
    firstName: z.string().min(1).max(50).optional(),
    lastName: z.string().min(1).max(50).optional(),
    phone: z.string().max(40).optional(),
    defaultCurrency: z.enum(['usd', 'eur', 'btc']).optional(),
    defaultLanguage: z.string().max(30).optional(),
    xHandle: z.string().max(100).optional(),
    githubUrl: z.string().max(200).optional(),
    superteamUrl: z.string().max(200).optional(),
    bio: z.string().max(400).optional(),
    notificationsEnabled: z.boolean().optional(),
    soundEnabled: z.boolean().optional(),
  });

  app.get('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const profile = await getUserProfileByUid(req.user!.uid);
      if (!profile) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }
      res.json({ profile });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load profile.',
      });
    }
  });

  app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile fields.' });
      return;
    }
    try {
      const updated = await updateUserProfileByUid(req.user!.uid, parsed.data);
      res.json({ profile: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Watchlist (PostgreSQL)
  // ---------------------------------------------------------------------------
  app.get('/api/watchlist', requireAuth, async (req: AuthRequest, res) => {
    try {
      const watchlist = await getUserWatchlist(req.user!.uid);
      res.json({ watchlist });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch watchlist.',
      });
    }
  });

  app.post('/api/watchlist', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({ coinId: z.string().min(1).max(80) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'coinId is required' });
      return;
    }
    try {
      const watchlist = await addUserWatchlistCoin(req.user!.uid, parsed.data.coinId);
      res.status(201).json({ watchlist });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update watchlist.',
      });
    }
  });

  app.delete('/api/watchlist/:coinId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const watchlist = await removeUserWatchlistCoin(req.user!.uid, req.params.coinId);
      res.json({ watchlist });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to remove from watchlist.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Price Alerts & Notifications (PostgreSQL + Live Tick Evaluation)
  // ---------------------------------------------------------------------------
  function formatAlertPrice(price: number, curr: CurrencyCode): string {
    const sym = curr === 'eur' ? '€' : curr === 'btc' ? '₿' : '$';
    if (curr === 'btc') {
      return `${sym}${price.toLocaleString('en-US', {
        minimumFractionDigits: 4,
        maximumFractionDigits: 6,
      })}`;
    }
    return `${sym}${price.toLocaleString('en-US', {
      minimumFractionDigits: price < 1 ? 4 : 2,
      maximumFractionDigits: price < 1 ? 6 : 2,
    })}`;
  }

  async function evaluateAlertAgainstTick(
    uid: string,
    alert: PriceAlert,
    tick: LivePriceTick | undefined
  ): Promise<{ notification: TriggeredNotification; updatedAlert: PriceAlert } | null> {
    if (!alert.isActive || !tick) return null;
    const alertCurr: CurrencyCode = alert.currency || 'usd';
    const livePrice =
      alertCurr === 'eur'
        ? tick.priceEur
        : alertCurr === 'btc'
          ? tick.priceBtc
          : tick.priceUsd;
    if (typeof livePrice !== 'number' || !Number.isFinite(livePrice) || livePrice <= 0) {
      return null;
    }

    const hitAbove = alert.condition === 'ABOVE' && livePrice >= alert.targetPrice;
    const hitBelow = alert.condition === 'BELOW' && livePrice <= alert.targetPrice;
    if (!hitAbove && !hitBelow) return null;

    if (
      alert.frequency === 'REPEAT' &&
      alert.lastTriggeredAt &&
      Date.now() - new Date(alert.lastTriggeredAt).getTime() < 300_000
    ) {
      return null;
    }

    const now = new Date();
    const nextTriggeredCount = alert.triggeredCount + 1;
    const nextActive = alert.frequency === 'ONE_TIME' ? false : alert.isActive;

    const updatedAlert = await markAlertTriggeredInDb({
      uid,
      alertId: alert.id,
      triggeredCount: nextTriggeredCount,
      lastTriggeredAt: now,
      isActive: nextActive,
    });
    if (!updatedAlert) return null;

    const directionLabel = alert.condition === 'ABOVE' ? 'rose above' : 'dropped below';
    const notification = await insertUserNotification(uid, {
      alertId: alert.id,
      coinId: alert.coinId,
      symbol: alert.symbol,
      message: `${alert.symbol} ${directionLabel} ${formatAlertPrice(alert.targetPrice, alertCurr)} (now ${formatAlertPrice(livePrice, alertCurr)})`,
      priceAtTrigger: livePrice,
      targetPrice: alert.targetPrice,
      currency: alertCurr,
      condition: alert.condition,
    });

    broadcast(
      {
        type: 'alert:triggered',
        notification,
        alert: updatedAlert,
      },
      uid
    );
    return { notification, updatedAlert };
  }

  app.get('/api/alerts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const alerts = await getUserAlerts(req.user!.uid);
      res.json({ alerts });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch alerts.',
      });
    }
  });

  app.post('/api/alerts', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      coinId: z.string().min(1).max(80),
      symbol: z.string().min(1).max(20),
      name: z.string().min(1).max(80),
      targetPrice: z.number().positive(),
      currency: z.enum(['usd', 'eur', 'btc']).default('usd'),
      condition: z.enum(['ABOVE', 'BELOW']),
      frequency: z.enum(['ONE_TIME', 'REPEAT']).default('ONE_TIME'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid alert payload.' });
      return;
    }

    const uid = req.user!.uid;
    try {
      let alert = await createUserAlert(uid, parsed.data);
      let triggeredNotification: TriggeredNotification | null = null;
      try {
        const { prices } = await getSimplePrices([alert.coinId]);
        const evaluated = await evaluateAlertAgainstTick(uid, alert, prices[alert.coinId]);
        if (evaluated) {
          triggeredNotification = evaluated.notification;
          alert = evaluated.updatedAlert;
        }
      } catch {
        // WebSocket cycle will evaluate on next tick
      }

      const alerts = await getUserAlerts(uid);
      res.status(201).json({
        alert,
        alerts,
        ...(triggeredNotification ? { triggeredNotification } : {}),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create alert.',
      });
    }
  });

  app.post('/api/alerts/evaluate', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    try {
      const currentAlerts = await getUserAlerts(uid);
      const activeIds = Array.from(
        new Set(currentAlerts.filter((a) => a.isActive).map((a) => a.coinId))
      );
      const newlyTriggered: TriggeredNotification[] = [];

      if (activeIds.length > 0) {
        const { prices } = await getSimplePrices(activeIds);
        for (const alert of currentAlerts) {
          const result = await evaluateAlertAgainstTick(uid, alert, prices[alert.coinId]);
          if (result) newlyTriggered.push(result.notification);
        }
      }

      const [alerts, notifications] = await Promise.all([
        getUserAlerts(uid),
        getUserNotifications(uid),
      ]);
      res.json({
        alerts,
        notifications,
        newlyTriggered,
        checkedAt: Date.now(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to evaluate alerts.',
      });
    }
  });

  app.patch('/api/alerts/:id', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      isActive: z.boolean().optional(),
      targetPrice: z.number().positive().optional(),
      currency: z.enum(['usd', 'eur', 'btc']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid alert update.' });
      return;
    }

    const uid = req.user!.uid;
    try {
      let item = await updateUserAlert(uid, req.params.id, parsed.data);
      if (!item) {
        res.status(404).json({ error: 'Alert not found' });
        return;
      }

      let triggeredNotification: TriggeredNotification | null = null;
      if (item.isActive) {
        try {
          const { prices } = await getSimplePrices([item.coinId]);
          const evaluated = await evaluateAlertAgainstTick(uid, item, prices[item.coinId]);
          if (evaluated) {
            triggeredNotification = evaluated.notification;
            item = evaluated.updatedAlert;
          }
        } catch {
          // Ignore transient network errors
        }
      }

      const alerts = await getUserAlerts(uid);
      res.json({
        alert: item,
        alerts,
        ...(triggeredNotification ? { triggeredNotification } : {}),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update alert.',
      });
    }
  });

  app.delete('/api/alerts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const alerts = await deleteUserAlert(req.user!.uid, req.params.id);
      res.json({ alerts });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete alert.',
      });
    }
  });

  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const notifications = await getUserNotifications(req.user!.uid);
      res.json({ notifications });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch notifications.',
      });
    }
  });

  app.post('/api/notifications/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const notifications = await markUserNotificationsRead(req.user!.uid);
      res.json({ notifications });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update notifications.',
      });
    }
  });

  app.delete('/api/notifications/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const notifications = await deleteUserNotification(req.user!.uid, req.params.id);
      res.json({ notifications });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete notification.',
      });
    }
  });

  app.delete('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const notifications = await clearUserNotifications(req.user!.uid);
      res.json({ notifications });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to clear notifications.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Portfolio (PostgreSQL + CoinGecko Historical Valuation)
  // ---------------------------------------------------------------------------
  app.get('/api/portfolio', requireAuth, async (req: AuthRequest, res) => {
    try {
      const portfolio = await getUserPortfolio(req.user!.uid);
      res.json(portfolio);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch portfolio.',
      });
    }
  });

  app.get('/api/portfolio/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const range = typeof req.query.range === 'string' ? req.query.range : '1M';
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const days =
        range === '24H' ? '1' : range === '1W' ? '7' : range === '1M' ? '30' : '365';

      const { assets } = await getUserPortfolio(req.user!.uid);
      const holdings = assets.slice(0, 10);

      if (holdings.length === 0) {
        res.json({ range, currency: vs, points: [] });
        return;
      }

      const seriesList = await Promise.all(
        holdings.map(async (h) => ({
          holding: h,
          history: await getCoinHistory(h.coinId, days, vs).catch(() => []),
        }))
      );

      const nonEmpty = seriesList.filter((s) => s.history.length > 0);
      if (nonEmpty.length === 0) {
        res.json({ range, currency: vs, points: [] });
        return;
      }

      const referenceSeries = nonEmpty.reduce((longest, curr) =>
        curr.history.length > longest.history.length ? curr : longest
      ).history;

      const points = referenceSeries.map((refPt, idx) => {
        const progress = idx / Math.max(1, referenceSeries.length - 1);
        let total = 0;
        for (const item of nonEmpty) {
          const matchedIdx = Math.min(
            item.history.length - 1,
            Math.round(progress * (item.history.length - 1))
          );
          total += item.holding.quantity * (item.history[matchedIdx]?.price ?? 0);
        }
        return {
          timestamp: refPt.timestamp,
          label: refPt.dateLabel,
          value: Number(total.toFixed(vs === 'btc' ? 6 : 2)),
        };
      });

      res.json({ range, currency: vs, points });
    } catch (err) {
      res.status(502).json({ error: 'Failed to compute portfolio history', details: String(err) });
    }
  });

  app.post('/api/portfolio/assets', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      coinId: z.string().min(1).max(80),
      symbol: z.string().min(1).max(20),
      name: z.string().min(1).max(80),
      quantity: z.number().positive(),
      averageBuyPrice: z.number().nonnegative(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid portfolio asset payload.' });
      return;
    }
    try {
      const portfolio = await buyPortfolioAsset(req.user!.uid, parsed.data);
      res.status(201).json(portfolio);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to add portfolio asset.',
      });
    }
  });

  app.post('/api/portfolio/sell', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      coinId: z.string().min(1).max(80),
      quantity: z.number().positive(),
      sellPriceUsd: z.number().nonnegative(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sell order payload.' });
      return;
    }
    try {
      const portfolio = await sellPortfolioAsset(req.user!.uid, parsed.data);
      if (!portfolio) {
        res.status(404).json({ error: 'Holding not found in portfolio.' });
        return;
      }
      res.json(portfolio);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to sell portfolio asset.',
      });
    }
  });

  app.delete('/api/portfolio/assets/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const portfolio = await deletePortfolioAsset(req.user!.uid, req.params.id);
      res.json(portfolio);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete portfolio asset.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Connected Solana Wallets (PostgreSQL)
  // ---------------------------------------------------------------------------
  app.get('/api/wallet', requireAuth, async (req: AuthRequest, res) => {
    try {
      const wallets = await getUserWallets(req.user!.uid);
      res.json({ wallets });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load Solana wallets.',
      });
    }
  });

  app.post('/api/wallet/connect', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      address: z.string().min(32).max(50),
      label: z.string().min(1).max(40).default('Solana Wallet'),
      provider: z.enum(['Phantom', 'Solflare', 'Backpack', 'WatchOnly']).default('WatchOnly'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isValidSolanaAddress(parsed.data.address)) {
      res.status(400).json({ error: 'Valid Solana address is required.' });
      return;
    }
    try {
      const wallets = await upsertUserWallet(req.user!.uid, parsed.data);
      res.status(201).json({ wallets });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save Solana wallet.',
      });
    }
  });

  app.patch('/api/wallet/:id', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({ label: z.string().min(1).max(40) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Label is required.' });
      return;
    }
    try {
      const wallets = await renameUserWallet(req.user!.uid, req.params.id, parsed.data.label);
      if (!wallets) {
        res.status(404).json({ error: 'Wallet not found' });
        return;
      }
      res.json({ wallets });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to rename wallet.',
      });
    }
  });

  app.delete('/api/wallet/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const wallets = await deleteUserWallet(req.user!.uid, req.params.id);
      res.json({ wallets });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to remove wallet.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // HTTP Server + WebSocket Real-Time Engine + Administration (PostgreSQL)
  // ---------------------------------------------------------------------------
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const wsClients = new Map<WebSocket, { clientId: string; userId: string | null }>();
  let lastPriceBroadcastAt: string | null = null;

  app.get('/api/admin/status', requireAuth, async (req, res) => {
    try {
      const configuredViaEnv = Boolean(process.env.ADMIN_PASSCODE?.trim());
      const storedCred = await getStoredAdminCredential();
      res.json({
        configuredViaEnv,
        claimed: Boolean(storedCred?.passwordHash),
        authenticated: verifyAdminToken(getAdminToken(req)),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load admin status.',
      });
    }
  });

  app.post('/api/admin/claim', requireAuth, async (req, res) => {
    const schema = z.object({
      passcode: z.string().min(8, 'Admin passcode must be at least 8 characters').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid passcode' });
      return;
    }
    try {
      const stored = await getStoredAdminCredential();
      if (process.env.ADMIN_PASSCODE?.trim() || stored?.passwordHash) {
        res.status(409).json({ error: 'Admin passcode is already configured.' });
        return;
      }
      const { hash, salt } = hashPasscode(parsed.data.passcode);
      await saveAdminCredential(hash, salt);
      res.status(201).json({ adminToken: createAdminToken() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to claim admin passcode.',
      });
    }
  });

  app.post('/api/admin/login', requireAuth, async (req, res) => {
    const schema = z.object({
      passcode: z.string().min(1, 'Passcode is required').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Admin passcode is required.' });
      return;
    }
    try {
      const envPass = process.env.ADMIN_PASSCODE?.trim();
      if (envPass) {
        const a = crypto.createHash('sha256').update(parsed.data.passcode).digest();
        const b = crypto.createHash('sha256').update(envPass).digest();
        if (!crypto.timingSafeEqual(a, b)) {
          res.status(401).json({ error: 'Invalid admin passcode.' });
          return;
        }
        res.json({ adminToken: createAdminToken() });
        return;
      }

      const stored = await getStoredAdminCredential();
      if (!stored?.passwordHash) {
        res.status(409).json({ error: 'Admin access has not been initialized yet.' });
        return;
      }
      if (!verifyPasscode(parsed.data.passcode, stored.passwordHash, stored.passwordSalt)) {
        res.status(401).json({ error: 'Invalid admin passcode.' });
        return;
      }
      res.json({ adminToken: createAdminToken() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Admin login failed.',
      });
    }
  });

  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const [usersSummary, counts] = await Promise.all([
        getAdminUsersSummaryPg(),
        countAdminAlertsAndWallets(),
      ]);
      const cacheStats = getCoinGeckoCacheStats();
      res.json({
        cache: cacheStats,
        websocket: {
          connectedClients: wsClients.size,
          lastBroadcastAt: lastPriceBroadcastAt,
        },
        stats: {
          totalUsers: usersSummary.length,
          totalAlerts: counts.totalAlerts,
          totalWallets: counts.totalWallets,
          hasSolanaRpcOverride: Boolean(process.env.SOLANA_RPC_URL),
        },
        users: usersSummary,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load admin overview.',
      });
    }
  });

  app.post('/api/admin/cache/clear', requireAuth, requireAdmin, (_req, res) => {
    const cleared = clearCoinGeckoCache();
    res.json({ cleared, cache: getCoinGeckoCacheStats() });
  });

  app.post('/api/admin/ws/refresh', requireAuth, requireAdmin, async (_req, res, next) => {
    try {
      await runLivePriceCycle(true);
      res.json({ ok: true, lastBroadcastAt: lastPriceBroadcastAt, clients: wsClients.size });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    if (req.params.id === req.user?.uid) {
      res.status(400).json({ error: 'Cannot delete the currently signed-in account.' });
      return;
    }
    try {
      const deleted = await deleteUserByUid(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      const users = await getAdminUsersSummaryPg();
      res.json({ users });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete user.',
      });
    }
  });

  // Centralized API Error Handler
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Validation failed.' });
      return;
    }
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : 'An unexpected server error occurred.';
    console.error('[CryptoPulse API Error]', err);
    res.status(status).json({ error: IS_PROD && status >= 500 ? 'Internal server error' : message });
  });

  // ---------------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Assets (Prod)
  // ---------------------------------------------------------------------------
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  function broadcast(event: WsServerEvent, targetUserId?: string): void {
    const payload = JSON.stringify(event);
    for (const [client, meta] of wsClients.entries()) {
      if (client.readyState === WebSocket.OPEN) {
        if (!targetUserId || meta.userId === targetUserId) {
          client.send(payload);
        }
      }
    }
  }

  wss.on('connection', async (socket, req) => {
    const clientId = crypto.randomUUID();
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const token = reqUrl.searchParams.get('token') || undefined;
    const decoded = await verifyFirebaseBearerToken(token);
    const userId = decoded?.uid || null;

    wsClients.set(socket, { clientId, userId });
    socket.send(
      JSON.stringify({
        type: 'connected',
        clientId,
        serverTime: Date.now(),
      } satisfies WsServerEvent)
    );
    void runLivePriceCycle(true);

    socket.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth') {
          const verified = await verifyFirebaseBearerToken(msg.token);
          wsClients.set(socket, { clientId, userId: verified?.uid || null });
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    socket.on('close', () => {
      wsClients.delete(socket);
    });
  });

  // Live CoinGecko Price + Helius Solana Slot Broadcaster + PostgreSQL Alert Evaluator (every 10s)
  const CORE_TRACKED_IDS = [
    'bitcoin',
    'ethereum',
    'solana',
    'tether',
    'usd-coin',
    'binancecoin',
    'ripple',
    'dogecoin',
    'cardano',
    'tron',
    'chainlink',
    'avalanche-2',
    'sui',
    'toncoin',
    'polkadot',
    'litecoin',
    'uniswap',
    'near',
    'aptos',
    'aave',
    'pepe',
    'arbitrum',
    'optimism',
    'jupiter-exchange-solana',
    'jito-staked-sol',
    'msol',
    'raydium',
    'orca',
    'render-token',
    'helium',
    'bonk',
    'dogwifcoin',
    'pyth-network',
  ];

  async function runLivePriceCycle(force: boolean = false): Promise<void> {
    if (!force && wsClients.size === 0) return;
    try {
      const hasAuthenticatedWsClient = Array.from(wsClients.values()).some((m) => m.userId !== null);
      const extraIds = new Set<string>(CORE_TRACKED_IDS);

      if (hasAuthenticatedWsClient) {
        const trackedFromDb = await getAllTrackedCoinIdsFromDb().catch(() => []);
        trackedFromDb.forEach((id) => extraIds.add(id));
      }

      const [{ prices, source }, solanaSlot] = await Promise.all([
        getSimplePrices(Array.from(extraIds)),
        fetchLiveSolanaSlot().catch(() => null),
      ]);
      if (Object.keys(prices).length === 0) return;

      lastPriceBroadcastAt = new Date().toISOString();

      broadcast({
        type: 'market:ticks',
        ticks: prices,
        source,
        timestamp: Date.now(),
        ...(solanaSlot ? { solanaSlot } : {}),
      });

      if (hasAuthenticatedWsClient) {
        const activeAlerts = await getAllActiveAlertsAcrossUsers().catch(() => []);
        for (const { userUid, alert } of activeAlerts) {
          await evaluateAlertAgainstTick(userUid, alert, prices[alert.coinId]).catch(() => null);
        }
      }
    } catch (err) {
      console.warn('Live price cycle skipped:', err);
    }
  }

  setInterval(runLivePriceCycle, 10_000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CryptoPulse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
