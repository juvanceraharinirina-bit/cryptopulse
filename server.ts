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
  claimAdminPasscode,
  deleteRegisteredUser,
  DEMO_WORKSPACE_ID,
  getAdminAuthStatus,
  getAdminWorkspacesSummary,
  getAllWorkspaceIds,
  getUserProfile,
  getWorkspace,
  loginUser,
  persistStore,
  registerUser,
  updateUserPassword,
  updateUserProfile,
  verifyAdminLogin,
  verifyAdminToken,
  verifySessionToken,
} from './server/store.ts';
import {
  CurrencyCode,
  LivePriceTick,
  PortfolioActivity,
  PortfolioAsset,
  PriceAlert,
  SolanaWalletRecord,
  TriggeredNotification,
  WsServerEvent,
} from './src/types/crypto.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function getUserId(req: Request): string {
  return (req as Request & { userId?: string }).userId || DEMO_WORKSPACE_ID;
}

function attachUser(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const verifiedUid = verifySessionToken(bearer);
  (req as Request & { userId?: string }).userId = verifiedUid || DEMO_WORKSPACE_ID;
  next();
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const uid = getUserId(req);
  if (!uid || uid === DEMO_WORKSPACE_ID) {
    res.status(401).json({ error: 'Authentication required for this action.' });
    return;
  }
  next();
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
  app.use(attachUser);

  // ---------------------------------------------------------------------------
  // Health & Market Endpoints (CoinGecko Proxy)
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'cryptopulse-api',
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
  // Auth & Profile
  // ---------------------------------------------------------------------------
  const registerSchema = z.object({
    email: z.string().email(),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    firstName: z.string().min(1).max(50),
    lastName: z.string().min(1).max(50),
  });

  app.post('/api/auth/register', (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
      return;
    }
    try {
      const result = registerUser(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      res.status(500).json({ error: 'Registration failed' });
    }
  });

  const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });

  app.post('/api/auth/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }
    try {
      const result = loginUser(parsed.data.email, parsed.data.password);
      res.json(result);
    } catch {
      res.status(401).json({ error: 'Invalid email or password.' });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const userId = getUserId(req);
    res.json({ user: getUserProfile(userId) });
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

  app.get('/api/profile', (req, res) => {
    const userId = getUserId(req);
    res.json({ profile: getUserProfile(userId) });
  });

  app.patch('/api/profile', (req, res) => {
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile fields.' });
      return;
    }
    const userId = getUserId(req);
    const updated = updateUserProfile(userId, parsed.data);
    res.json({ profile: updated });
  });

  app.post('/api/profile/password', requireAuth, (req, res) => {
    const schema = z.object({
      oldPassword: z.string().min(1),
      newPassword: z.string().min(6),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const userId = getUserId(req);
    try {
      updateUserPassword(userId, parsed.data.oldPassword, parsed.data.newPassword);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error && err.message === 'INVALID_PASSWORD'
          ? 'Current password is incorrect.'
          : 'Unable to update password.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Watchlist
  // ---------------------------------------------------------------------------
  app.get('/api/watchlist', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    res.json({ watchlist: ws.watchlist });
  });

  app.post('/api/watchlist', (req, res) => {
    const schema = z.object({ coinId: z.string().min(1).max(80) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'coinId is required' });
      return;
    }
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const id = parsed.data.coinId.trim().toLowerCase();
    if (!ws.watchlist.includes(id)) {
      ws.watchlist.push(id);
      persistStore();
    }
    res.status(201).json({ watchlist: ws.watchlist });
  });

  app.delete('/api/watchlist/:coinId', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const target = req.params.coinId.trim().toLowerCase();
    ws.watchlist = ws.watchlist.filter((c) => c !== target);
    persistStore();
    res.json({ watchlist: ws.watchlist });
  });

  // ---------------------------------------------------------------------------
  // Price Alerts & Notifications
  // ---------------------------------------------------------------------------
  function formatAlertPrice(price: number, curr: CurrencyCode): string {
    const sym = curr === 'eur' ? '€' : curr === 'btc' ? '₿' : '$';
    if (curr === 'btc') {
      return `${sym}${price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
    }
    return `${sym}${price.toLocaleString('en-US', {
      minimumFractionDigits: price < 1 ? 4 : 2,
      maximumFractionDigits: price < 1 ? 6 : 2,
    })}`;
  }

  function evaluateAlertAgainstTick(
    uid: string,
    alert: PriceAlert,
    tick: LivePriceTick | undefined
  ): TriggeredNotification | null {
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

    // Avoid spamming Repeat alerts faster than every 5 minutes
    if (
      alert.frequency === 'REPEAT' &&
      alert.lastTriggeredAt &&
      Date.now() - new Date(alert.lastTriggeredAt).getTime() < 300_000
    ) {
      return null;
    }

    alert.triggeredCount += 1;
    alert.lastTriggeredAt = new Date().toISOString();
    if (alert.frequency === 'ONE_TIME') {
      alert.isActive = false;
    }

    const directionLabel = alert.condition === 'ABOVE' ? 'rose above' : 'dropped below';
    const notification: TriggeredNotification = {
      id: `notif-${crypto.randomUUID()}`,
      alertId: alert.id,
      coinId: alert.coinId,
      symbol: alert.symbol,
      message: `${alert.symbol} ${directionLabel} ${formatAlertPrice(alert.targetPrice, alertCurr)} (now ${formatAlertPrice(livePrice, alertCurr)})`,
      priceAtTrigger: livePrice,
      targetPrice: alert.targetPrice,
      currency: alertCurr,
      condition: alert.condition,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    const w = getWorkspace(uid);
    w.notifications.unshift(notification);
    w.notifications = w.notifications.slice(0, 40);

    broadcast(
      {
        type: 'alert:triggered',
        notification,
        alert,
      },
      uid
    );
    return notification;
  }

  app.get('/api/alerts', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    res.json({ alerts: ws.alerts });
  });

  app.post('/api/alerts', async (req, res) => {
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
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const alert: PriceAlert = {
      id: `alert-${crypto.randomUUID()}`,
      coinId: parsed.data.coinId.toLowerCase(),
      symbol: parsed.data.symbol.toUpperCase(),
      name: parsed.data.name,
      targetPrice: parsed.data.targetPrice,
      currency: parsed.data.currency,
      condition: parsed.data.condition,
      frequency: parsed.data.frequency,
      isActive: true,
      triggeredCount: 0,
      createdAt: new Date().toISOString(),
    };
    ws.alerts.unshift(alert);

    let triggeredNotification: TriggeredNotification | null = null;
    try {
      const { prices } = await getSimplePrices([alert.coinId]);
      triggeredNotification = evaluateAlertAgainstTick(userId, alert, prices[alert.coinId]);
    } catch {
      // Scheduled WebSocket cycle will evaluate on next tick
    }

    persistStore();
    res.status(201).json({
      alert,
      alerts: ws.alerts,
      ...(triggeredNotification ? { triggeredNotification } : {}),
    });
  });

  app.post('/api/alerts/evaluate', async (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const activeIds = Array.from(
      new Set(ws.alerts.filter((a) => a.isActive).map((a) => a.coinId))
    );
    const newlyTriggered: TriggeredNotification[] = [];
    if (activeIds.length > 0) {
      const { prices } = await getSimplePrices(activeIds);
      for (const alert of ws.alerts) {
        const notif = evaluateAlertAgainstTick(userId, alert, prices[alert.coinId]);
        if (notif) newlyTriggered.push(notif);
      }
      if (newlyTriggered.length > 0) {
        persistStore();
      }
    }
    res.json({
      alerts: ws.alerts,
      notifications: ws.notifications,
      newlyTriggered,
      checkedAt: Date.now(),
    });
  });

  app.patch('/api/alerts/:id', async (req, res) => {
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
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const item = ws.alerts.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Alert not found' });
      return;
    }
    if (typeof parsed.data.isActive === 'boolean') item.isActive = parsed.data.isActive;
    if (typeof parsed.data.targetPrice === 'number') item.targetPrice = parsed.data.targetPrice;
    if (parsed.data.currency) item.currency = parsed.data.currency;

    let triggeredNotification: TriggeredNotification | null = null;
    if (item.isActive) {
      try {
        const { prices } = await getSimplePrices([item.coinId]);
        triggeredNotification = evaluateAlertAgainstTick(userId, item, prices[item.coinId]);
      } catch {
        // Ignore transient network errors
      }
    }

    persistStore();
    res.json({
      alert: item,
      alerts: ws.alerts,
      ...(triggeredNotification ? { triggeredNotification } : {}),
    });
  });

  app.delete('/api/alerts/:id', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    ws.alerts = ws.alerts.filter((a) => a.id !== req.params.id);
    persistStore();
    res.json({ alerts: ws.alerts });
  });

  app.get('/api/notifications', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    res.json({ notifications: ws.notifications });
  });

  app.post('/api/notifications/read', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    ws.notifications.forEach((n) => {
      n.isRead = true;
    });
    persistStore();
    res.json({ notifications: ws.notifications });
  });

  app.delete('/api/notifications/:id', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    ws.notifications = ws.notifications.filter((n) => n.id !== req.params.id);
    persistStore();
    res.json({ notifications: ws.notifications });
  });

  app.delete('/api/notifications', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    ws.notifications = [];
    persistStore();
    res.json({ notifications: ws.notifications });
  });

  // ---------------------------------------------------------------------------
  // Portfolio
  // ---------------------------------------------------------------------------
  app.get('/api/portfolio', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    res.json({
      assets: ws.portfolioAssets,
      activity: ws.portfolioActivity,
    });
  });

  app.get('/api/portfolio/history', async (req, res) => {
    try {
      const range = typeof req.query.range === 'string' ? req.query.range : '1M';
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const days =
        range === '24H' ? '1' : range === '1W' ? '7' : range === '1M' ? '30' : '365';

      const userId = getUserId(req);
      const ws = getWorkspace(userId);
      const holdings = ws.portfolioAssets.slice(0, 10);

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

  app.post('/api/portfolio/assets', (req, res) => {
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
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const existing = ws.portfolioAssets.find(
      (a) => a.coinId === parsed.data.coinId.toLowerCase()
    );

    if (existing) {
      const totalQty = existing.quantity + parsed.data.quantity;
      const weightedAvg =
        totalQty > 0
          ? (existing.quantity * existing.averageBuyPrice +
              parsed.data.quantity * parsed.data.averageBuyPrice) /
            totalQty
          : parsed.data.averageBuyPrice;
      existing.quantity = totalQty;
      existing.averageBuyPrice = weightedAvg;
    } else {
      const asset: PortfolioAsset = {
        id: `asset-${crypto.randomUUID()}`,
        coinId: parsed.data.coinId.toLowerCase(),
        symbol: parsed.data.symbol.toUpperCase(),
        name: parsed.data.name,
        quantity: parsed.data.quantity,
        averageBuyPrice: parsed.data.averageBuyPrice,
        addedAt: new Date().toISOString(),
      };
      ws.portfolioAssets.unshift(asset);
    }

    const act: PortfolioActivity = {
      id: `act-${crypto.randomUUID()}`,
      type: 'BUY',
      coinId: parsed.data.coinId.toLowerCase(),
      symbol: parsed.data.symbol.toUpperCase(),
      amount: parsed.data.quantity,
      priceUsd: parsed.data.averageBuyPrice,
      timestamp: new Date().toISOString(),
    };
    ws.portfolioActivity.unshift(act);
    ws.portfolioActivity = ws.portfolioActivity.slice(0, 30);

    persistStore();
    res.status(201).json({
      assets: ws.portfolioAssets,
      activity: ws.portfolioActivity,
    });
  });

  app.post('/api/portfolio/sell', (req, res) => {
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
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const targetId = parsed.data.coinId.toLowerCase();
    const existing = ws.portfolioAssets.find((a) => a.coinId === targetId);
    if (!existing) {
      res.status(404).json({ error: 'Holding not found in portfolio.' });
      return;
    }
    const soldQty = Math.min(existing.quantity, parsed.data.quantity);
    const remaining = existing.quantity - soldQty;
    if (remaining <= 1e-8) {
      ws.portfolioAssets = ws.portfolioAssets.filter((a) => a.id !== existing.id);
    } else {
      existing.quantity = remaining;
    }

    const act: PortfolioActivity = {
      id: `act-${crypto.randomUUID()}`,
      type: 'SELL',
      coinId: existing.coinId,
      symbol: existing.symbol,
      amount: soldQty,
      priceUsd: parsed.data.sellPriceUsd,
      timestamp: new Date().toISOString(),
    };
    ws.portfolioActivity.unshift(act);
    ws.portfolioActivity = ws.portfolioActivity.slice(0, 30);

    persistStore();
    res.json({
      assets: ws.portfolioAssets,
      activity: ws.portfolioActivity,
    });
  });

  app.delete('/api/portfolio/assets/:id', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    ws.portfolioAssets = ws.portfolioAssets.filter((a) => a.id !== req.params.id);
    persistStore();
    res.json({ assets: ws.portfolioAssets, activity: ws.portfolioActivity });
  });

  // ---------------------------------------------------------------------------
  // Connected Solana Wallets
  // ---------------------------------------------------------------------------
  app.get('/api/wallet', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    res.json({ wallets: ws.wallets });
  });

  app.post('/api/wallet/connect', (req, res) => {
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
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const trimmedAddr = parsed.data.address.trim();
    const existing = ws.wallets.find((w) => w.address === trimmedAddr);
    if (existing) {
      existing.label = parsed.data.label;
      existing.provider = parsed.data.provider;
    } else {
      const record: SolanaWalletRecord = {
        id: `wallet-${crypto.randomUUID()}`,
        label: parsed.data.label,
        address: trimmedAddr,
        provider: parsed.data.provider,
        network: 'mainnet-beta',
        connectedAt: new Date().toISOString(),
      };
      ws.wallets.unshift(record);
    }
    persistStore();
    res.status(201).json({ wallets: ws.wallets });
  });

  app.patch('/api/wallet/:id', (req, res) => {
    const schema = z.object({ label: z.string().min(1).max(40) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Label is required.' });
      return;
    }
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    const found = ws.wallets.find((w) => w.id === req.params.id);
    if (!found) {
      res.status(404).json({ error: 'Wallet not found' });
      return;
    }
    found.label = parsed.data.label.trim();
    persistStore();
    res.json({ wallets: ws.wallets });
  });

  app.delete('/api/wallet/:id', (req, res) => {
    const userId = getUserId(req);
    const ws = getWorkspace(userId);
    ws.wallets = ws.wallets.filter((w) => w.id !== req.params.id);
    persistStore();
    res.json({ wallets: ws.wallets });
  });

  // ---------------------------------------------------------------------------
  // HTTP Server + WebSocket Real-Time Engine + F12 Administration
  // ---------------------------------------------------------------------------
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const wsClients = new Map<WebSocket, { clientId: string; userId: string }>();
  let lastPriceBroadcastAt: string | null = null;

  app.get('/api/admin/status', (req, res) => {
    const status = getAdminAuthStatus();
    res.json({
      ...status,
      authenticated: verifyAdminToken(getAdminToken(req)),
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    const schema = z.object({
      passcode: z.string().min(8, 'Admin passcode must be at least 8 characters').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid passcode' });
      return;
    }
    try {
      const adminToken = claimAdminPasscode(parsed.data.passcode);
      res.status(201).json({ adminToken });
    } catch (err) {
      if (err instanceof Error && err.message === 'ADMIN_ALREADY_CLAIMED') {
        res.status(409).json({ error: 'Admin passcode is already configured.' });
        return;
      }
      throw err;
    }
  });

  app.post('/api/admin/login', (req, res) => {
    const schema = z.object({
      passcode: z.string().min(1, 'Passcode is required').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Admin passcode is required.' });
      return;
    }
    try {
      const adminToken = verifyAdminLogin(parsed.data.passcode);
      res.json({ adminToken });
    } catch (err) {
      if (err instanceof Error && err.message === 'ADMIN_NOT_CONFIGURED') {
        res.status(409).json({ error: 'Admin access has not been initialized yet.' });
        return;
      }
      res.status(401).json({ error: 'Invalid admin passcode.' });
    }
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const users = getAdminWorkspacesSummary();
    const cacheStats = getCoinGeckoCacheStats();
    const totalAlerts = users.reduce((sum, u) => sum + u.alertsCount, 0);
    const totalWallets = users.reduce((sum, u) => sum + u.walletsCount, 0);
    res.json({
      cache: cacheStats,
      websocket: {
        connectedClients: wsClients.size,
        lastBroadcastAt: lastPriceBroadcastAt,
      },
      stats: {
        totalUsers: users.length,
        totalAlerts,
        totalWallets,
        hasSolanaRpcOverride: Boolean(process.env.SOLANA_RPC_URL),
      },
      users,
    });
  });

  app.post('/api/admin/cache/clear', requireAdmin, (_req, res) => {
    const cleared = clearCoinGeckoCache();
    res.json({ cleared, cache: getCoinGeckoCacheStats() });
  });

  app.post('/api/admin/ws/refresh', requireAdmin, async (_req, res, next) => {
    try {
      await runLivePriceCycle(true);
      res.json({ ok: true, lastBroadcastAt: lastPriceBroadcastAt, clients: wsClients.size });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
    try {
      const deleted = deleteRegisteredUser(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      res.json({ users: getAdminWorkspacesSummary() });
    } catch (err) {
      if (err instanceof Error && err.message === 'CANNOT_DELETE_DEMO') {
        res.status(400).json({ error: 'Cannot remove default demo workspace.' });
        return;
      }
      throw err;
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

  wss.on('connection', (socket, req) => {
    const clientId = crypto.randomUUID();
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const token = reqUrl.searchParams.get('token') || undefined;
    const userId = verifySessionToken(token) || DEMO_WORKSPACE_ID;

    wsClients.set(socket, { clientId, userId });
    socket.send(
      JSON.stringify({
        type: 'connected',
        clientId,
        serverTime: Date.now(),
      } satisfies WsServerEvent)
    );
    void runLivePriceCycle(true);

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth') {
          const verified = verifySessionToken(msg.token) || DEMO_WORKSPACE_ID;
          wsClients.set(socket, { clientId, userId: verified });
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    socket.on('close', () => {
      wsClients.delete(socket);
    });
  });

  // Live CoinGecko Price + Helius Solana Slot Broadcaster + Server-Side Alert Evaluator (every 10s)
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
      // Include any extra alert/watchlist coins
      const extraIds = new Set<string>(CORE_TRACKED_IDS);
      for (const uid of getAllWorkspaceIds()) {
        const w = getWorkspace(uid);
        w.watchlist.forEach((id) => extraIds.add(id));
        w.alerts.forEach((a) => extraIds.add(a.coinId));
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

      // Evaluate price alerts across workspaces (USD, EUR, or BTC)
      let storeDirty = false;
      for (const uid of getAllWorkspaceIds()) {
        const w = getWorkspace(uid);
        for (const alert of w.alerts) {
          const notif = evaluateAlertAgainstTick(uid, alert, prices[alert.coinId]);
          if (notif) {
            storeDirty = true;
          }
        }
      }
      if (storeDirty) {
        persistStore();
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
