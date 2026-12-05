import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import {
  clearCoinGeckoCache,
  getCoinDetail,
  getCoinGeckoCacheStats,
  getCoinHistory,
  getGlobalMarketData,
  getMarketCategories,
  getMarketCoins,
  getSimplePrices,
  getSolanaNarratives,
  getSolanaPoolOhlcv,
  getSolanaPools,
  getSolanaSurvivalPools,
  getSolanaTokenMeta,
  getSolanaTokenPoolsForDiagnostics,
  getTrendingCoins,
  resolveKnownSolanaMint,
  searchCoinGecko,
} from './server/coingecko.ts';
import { explainSolanaTokenVitality, generateMarketIntelligenceReport } from './server/ai.ts';
import {
  fetchLiveSolanaSlot,
  fetchSolanaWalletPortfolio,
  inspectSolanaTokenOnChain,
  isValidSolanaAddress,
} from './server/solana.ts';
import { ensureDatabaseSchema } from './src/db/bootstrap.ts';
import { db, getDatabaseProvider } from './src/db/index.ts';
import {
  countMarketReports,
  deleteMarketReport,
  getDailyMarketReport,
  getMarketReportsForUser,
  getRecentApiLogs,
  getRecentDailyReports,
  getRecentReportsAdmin,
  getStoredLaunchBaseline,
  recordMarketSnapshots,
  saveMarketReport,
  upsertAndSummarizeSolanaSurvival,
} from './src/db/reports.ts';
import {
  countAdminAlertsAndWallets,
  deleteUserByUid,
  getAdminUsersSummaryPg,
  getOrCreateUser,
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
  type AuthRequest,
  requireAuth,
  verifyFirebaseBearerToken,
} from './src/middleware/auth.ts';
import type {
  AiMarketReport,
  CurrencyCode,
  LivePriceTick,
  PriceAlert,
  ServiceHealthStatus,
  SolanaTokenVitalityReport,
  SolanaVitalityCheck,
  TriggeredNotification,
  WsServerEvent,
} from './src/types/crypto.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const COIN_ID_REGEX = /^[a-z0-9][a-z0-9-]{0,79}$/;
const RECORD_ID_REGEX = /^[a-zA-Z0-9_-]{1,120}$/;

function isValidHttpsUrlOrEmpty(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  return raw
    .replace(/([?&](?:api[-_]?key|key|token|secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .slice(0, 220);
}

interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  message: string;
}) {
  const buckets = new Map<string, RateBucket>();

  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(30_000, options.windowMs)).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = buckets.get(clientIp);
    if (!existing || existing.resetAt <= now) {
      buckets.set(clientIp, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.message });
      return;
    }
    existing.count += 1;
    next();
  };
}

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
  if (!token || token.length > 512) return false;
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
      jti?: string;
    };
    return (
      parsed.role === 'admin' &&
      typeof parsed.jti === 'string' &&
      parsed.jti.length >= 8 &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    );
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

function isSameRequestOrigin(originHeader: string | undefined, hostHeader: string | undefined): boolean {
  if (!originHeader) return true;
  if (!hostHeader) return false;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const expectedHost = hostHeader.split(',')[0].trim().toLowerCase();
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global Security Headers (no X-Frame-Options so preview iframe works cleanly)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '512kb' }));

  const generalApiLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 150,
    message: 'Too many API requests. Please slow down and try again shortly.',
  });
  const rpcHeavyLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    message: 'Rate limit reached for Solana on-chain RPC inspection. Please retry in a minute.',
  });
  const aiCostLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 8,
    message: 'Rate limit reached for AI analysis requests. Please wait a minute.',
  });
  const adminAuthLimiter = createRateLimiter({
    windowMs: 15 * 60_000,
    maxRequests: 12,
    message: 'Too many administrator authentication attempts. Please wait 15 minutes.',
  });

  // Origin check for state-changing API routes & strict cache control on sensitive routes
  app.use('/api', generalApiLimiter, (req, res, next) => {
    if (
      req.path.startsWith('/auth') ||
      req.path.startsWith('/profile') ||
      req.path.startsWith('/portfolio') ||
      req.path.startsWith('/alerts') ||
      req.path.startsWith('/notifications') ||
      req.path.startsWith('/wallet') ||
      req.path.startsWith('/admin')
    ) {
      res.setHeader('Cache-Control', 'no-store');
    }

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const host =
        (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host']) ||
        req.headers.host;
      if (origin && !isSameRequestOrigin(origin, host)) {
        res.status(403).json({ error: 'Cross-origin state mutation is not permitted.' });
        return;
      }
    }
    if (req.path !== '/health') {
      void ensureDatabaseSchema().then(() => next()).catch(() => next());
      return;
    }
    next();
  });

  // ---------------------------------------------------------------------------
  // Health & Public Market Endpoints (CoinGecko Proxy)
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'cryptopulse-api',
      database: getDatabaseProvider(),
      timestamp: new Date().toISOString(),
      hasCoinGeckoKey: Boolean(process.env.COINGECKO_API_KEY),
    });
  });

  let lastSnapshotSavedAt = 0;

  app.get('/api/coins/markets', async (req, res) => {
    try {
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const perPageRaw = Number(req.query.per_page);
      const pageRaw = Number(req.query.page);
      const perPage = Number.isFinite(perPageRaw) ? Math.min(100, Math.max(1, Math.trunc(perPageRaw))) : 50;
      const page = Number.isFinite(pageRaw) ? Math.min(50, Math.max(1, Math.trunc(pageRaw))) : 1;
      const category =
        typeof req.query.category === 'string' && COIN_ID_REGEX.test(req.query.category.trim())
          ? req.query.category.trim()
          : undefined;
      const ids = typeof req.query.ids === 'string' ? req.query.ids.slice(0, 600) : undefined;
      const data = await getMarketCoins({ vsCurrency: vs, perPage, page, category, ids });

      if (
        vs === 'usd' &&
        page === 1 &&
        !category &&
        !ids &&
        data.coins.length > 0 &&
        Date.now() - lastSnapshotSavedAt > 600_000
      ) {
        lastSnapshotSavedAt = Date.now();
        void recordMarketSnapshots(
          data.coins.slice(0, 15).map((c) => ({
            coinId: c.id,
            name: c.name,
            symbol: c.symbol,
            image: c.image,
            marketCapRank: c.market_cap_rank,
            priceUsd: c.current_price,
            volume24h: c.total_volume,
            marketCap: c.market_cap,
          }))
        );
      }

      res.json(data);
    } catch (err) {
      console.error('Market fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch market coins' });
    }
  });

  app.get('/api/coins/trending', async (_req, res) => {
    try {
      const data = await getTrendingCoins();
      res.json(data);
    } catch (err) {
      console.error('Trending fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch trending coins' });
    }
  });

  app.get('/api/market/global', async (_req, res) => {
    try {
      const data = await getGlobalMarketData();
      res.json(data);
    } catch (err) {
      console.error('Global market fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch global market stats' });
    }
  });

  app.get('/api/market/categories', async (_req, res) => {
    try {
      const data = await getMarketCategories();
      res.json(data);
    } catch (err) {
      console.error('Market categories fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch market categories' });
    }
  });

  app.get('/api/coins/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
      const data = await searchCoinGecko(q);
      res.json(data);
    } catch (err) {
      console.error('Search fetch error:', err);
      res.status(502).json({ error: 'Failed to search CoinGecko' });
    }
  });

  app.get('/api/coins/prices', async (req, res) => {
    try {
      const rawIds = typeof req.query.ids === 'string' ? req.query.ids : 'bitcoin,ethereum,solana';
      const ids = rawIds
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => COIN_ID_REGEX.test(s))
        .slice(0, 60);
      if (ids.length === 0) {
        res.status(400).json({ error: 'Valid coin IDs are required.' });
        return;
      }
      const data = await getSimplePrices(ids);
      res.json(data);
    } catch (err) {
      console.error('Simple prices fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch simple prices' });
    }
  });

  app.get('/api/coins/:id', async (req, res) => {
    const coinId = req.params.id.trim().toLowerCase();
    if (!COIN_ID_REGEX.test(coinId)) {
      res.status(400).json({ error: 'Invalid cryptocurrency identifier.' });
      return;
    }
    try {
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const detail = await getCoinDetail(coinId, vs);
      res.json(detail);
    } catch (err) {
      console.error('Coin detail fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch coin details' });
    }
  });

  app.get('/api/coins/:id/history', async (req, res) => {
    const coinId = req.params.id.trim().toLowerCase();
    if (!COIN_ID_REGEX.test(coinId)) {
      res.status(400).json({ error: 'Invalid cryptocurrency identifier.' });
      return;
    }
    try {
      const days = typeof req.query.days === 'string' ? req.query.days : '7';
      const vs = (['usd', 'eur', 'btc'].includes(String(req.query.vs_currency))
        ? String(req.query.vs_currency)
        : 'usd') as CurrencyCode;
      const points = await getCoinHistory(coinId, days, vs);
      res.json({ coinId, days, points });
    } catch (err) {
      console.error('Coin history fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch coin history' });
    }
  });

  app.get('/api/compare', async (req, res) => {
    try {
      const rawIds = typeof req.query.ids === 'string' ? req.query.ids : 'bitcoin,ethereum,solana';
      const ids = rawIds
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => COIN_ID_REGEX.test(s))
        .slice(0, 4);
      if (ids.length === 0) {
        res.status(400).json({ error: 'Valid coin IDs are required.' });
        return;
      }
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
      console.error('Compare fetch error:', err);
      res.status(502).json({ error: 'Failed to compare coins' });
    }
  });

  // ---------------------------------------------------------------------------
  // Solana On-Chain RPC & DEX Pools Proxy
  // ---------------------------------------------------------------------------
  app.get('/api/solana/pools', async (req, res) => {
    try {
      const mode = req.query.mode === 'top' ? 'top' : 'trending';
      const query = typeof req.query.query === 'string' ? req.query.query.slice(0, 120) : undefined;
      const data = await getSolanaPools({ mode, query });
      res.json(data);
    } catch (err) {
      console.error('Solana pools fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch Solana DEX pools' });
    }
  });

  app.get('/api/solana/pools/:address/ohlcv', async (req, res) => {
    const address = req.params.address.trim();
    if (!isValidSolanaAddress(address)) {
      res.status(400).json({ error: 'Invalid Solana pool address.' });
      return;
    }
    try {
      const tfRaw = String(req.query.timeframe || 'hour');
      const timeframe = (['minute', 'hour', 'day'].includes(tfRaw) ? tfRaw : 'hour') as
        | 'minute'
        | 'hour'
        | 'day';
      const data = await getSolanaPoolOhlcv(address, timeframe);
      res.json(data);
    } catch (err) {
      console.error('Solana pool OHLCV fetch error:', err);
      res.status(502).json({ error: 'Failed to fetch pool OHLCV' });
    }
  });

  app.get('/api/solana/survival', rpcHeavyLimiter, async (req, res) => {
    try {
      const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const { pools, source } = await getSolanaSurvivalPools(refresh);
      const summary = await upsertAndSummarizeSolanaSurvival(pools, source);
      res.json(summary);
    } catch (err) {
      console.error('Solana survival fetch error:', err);
      res.status(502).json({
        error: 'Failed to compute Solana token survival metrics',
      });
    }
  });

  app.get('/api/solana/narratives', async (_req, res) => {
    try {
      const data = await getSolanaNarratives();
      res.json(data);
    } catch (err) {
      console.error('Solana narratives fetch error:', err);
      res.status(502).json({
        error: 'Failed to compute Solana narrative rotation',
      });
    }
  });

  async function buildSolanaVitalityReport(query: string): Promise<SolanaTokenVitalityReport | null> {
    const cleanQuery = query.trim() || 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
    const resolvedTarget = resolveKnownSolanaMint(cleanQuery) || cleanQuery;
    const { pools } = await getSolanaTokenPoolsForDiagnostics(resolvedTarget);

    if (pools.length === 0) {
      if (!isValidSolanaAddress(resolvedTarget)) return null;
      const [onChain, meta, baseline] = await Promise.all([
        inspectSolanaTokenOnChain(resolvedTarget),
        getSolanaTokenMeta(resolvedTarget),
        getStoredLaunchBaseline(resolvedTarget),
      ]);
      if (!onChain.verifiedMint && onChain.recentTxSampleCount === 0) {
        return null;
      }

      const initialLiquidityUsd = baseline?.initialLiquidityUsd ?? null;
      const concStatus: SolanaVitalityCheck['status'] =
        onChain.top10ConcentrationPct === null
          ? 'warn'
          : onChain.top10ConcentrationPct <= 35
            ? 'pass'
            : onChain.top10ConcentrationPct <= 65
              ? 'warn'
              : 'fail';
      const authStatus: SolanaVitalityCheck['status'] =
        onChain.mintAuthorityActive === false && onChain.freezeAuthorityActive === false
          ? 'pass'
          : onChain.mintAuthorityActive === null
            ? 'warn'
            : 'fail';
      const recencyStatus: SolanaVitalityCheck['status'] =
        onChain.minutesSinceLastTx === null
          ? 'fail'
          : onChain.minutesSinceLastTx <= 120
            ? 'pass'
            : onChain.minutesSinceLastTx <= 1440
              ? 'warn'
              : 'fail';

      return {
        mint: resolvedTarget,
        symbol: meta?.symbol || `${resolvedTarget.slice(0, 4)}...${resolvedTarget.slice(-3)}`,
        name: meta?.name || `SPL Token (${resolvedTarget.slice(0, 6)})`,
        primaryPoolAddress: baseline?.poolAddress || resolvedTarget,
        primaryDex: 'No Active DEX Pool',
        priceUsd: 0,
        priceChange1hPct: 0,
        priceChange24hPct: 0,
        vitalityStatus: 'Dormant / Illiquid',
        lifecycleStage: 'Newborn (<24h)',
        ageDays: 0,
        poolCreatedAt: null,
        totalLiquidityUsd: 0,
        initialLiquidityUsd,
        liquidityRetentionPct: initialLiquidityUsd ? 0 : null,
        totalVolume24hUsd: 0,
        turnoverRatio: 0,
        fdvUsd: null,
        liquidityToFdvPct: null,
        poolCount: 0,
        buys24h: 0,
        sells24h: 0,
        buyPressurePct: null,
        onChain,
        pools: [],
        checks: [
          {
            id: 'liquidity',
            label: 'Pool Liquidity Depth',
            status: 'fail',
            metric: '$0',
            detail: 'No active Solana DEX liquidity pool found across GeckoTerminal or DexScreener.',
          },
          {
            id: 'activity',
            label: '24h Swap Activity',
            status: 'fail',
            metric: '$0 · 0 txns',
            detail: 'No live AMM swap volume detected in the past 24 hours.',
          },
          {
            id: 'recency',
            label: 'On-Chain Liveness',
            status: recencyStatus,
            metric:
              onChain.minutesSinceLastTx !== null
                ? onChain.minutesSinceLastTx < 60
                  ? `${onChain.minutesSinceLastTx}m ago`
                  : `${Math.round(onChain.minutesSinceLastTx / 60)}h ago`
                : `${onChain.recentTxSampleCount} recent sigs`,
            detail: `Verified directly via ${onChain.rpcSource}.`,
          },
          {
            id: 'concentration',
            label: 'Top-10 Holder Share',
            status: concStatus,
            metric:
              onChain.top10ConcentrationPct !== null
                ? `${onChain.top10ConcentrationPct}%`
                : 'Unavailable',
            detail:
              onChain.top1HolderPct !== null
                ? `Largest single account holds ${onChain.top1HolderPct}% of total SPL supply.`
                : 'Could not compute largest SPL token accounts.',
          },
          {
            id: 'authorities',
            label: 'Mint & Freeze Safety',
            status: authStatus,
            metric:
              onChain.mintAuthorityActive === null
                ? 'Unverified'
                : `${onChain.mintAuthorityActive ? 'Mint Active' : 'Mint Revoked'} · ${onChain.freezeAuthorityActive ? 'Freeze Active' : 'No Freeze'}`,
            detail:
              authStatus === 'pass'
                ? 'Supply is fixed and accounts cannot be frozen by deployer.'
                : 'Active mint or freeze authority allows supply dilution or account freezing.',
          },
        ],
        checkedAt: new Date().toISOString(),
      };
    }

    const sortedPools = [...pools].sort((a, b) => b.liquidityUsd - a.liquidityUsd);
    const primaryPool = sortedPools[0];
    const targetMint = primaryPool.baseTokenMint || cleanQuery;
    const sameMintPools = sortedPools.filter(
      (p) => !primaryPool.baseTokenMint || p.baseTokenMint === primaryPool.baseTokenMint
    );
    const activePools = sameMintPools.length > 0 ? sameMintPools : sortedPools;

    const [onChain, baseline] = await Promise.all([
      isValidSolanaAddress(targetMint)
        ? inspectSolanaTokenOnChain(targetMint)
        : Promise.resolve({
            verifiedMint: false,
            decimals: null,
            totalSupply: null,
            mintAuthorityActive: null,
            freezeAuthorityActive: null,
            top10ConcentrationPct: null,
            top1HolderPct: null,
            lastTxAt: null,
            minutesSinceLastTx: null,
            recentTxSampleCount: 0,
            rpcSource: 'Off-Chain Pool Lookup',
          }),
      getStoredLaunchBaseline(primaryPool.address || targetMint),
    ]);

    const totalLiquidityUsd = activePools.reduce((s, p) => s + p.liquidityUsd, 0);
    const totalVolume24hUsd = activePools.reduce((s, p) => s + p.volume24hUsd, 0);
    const buys24h = activePools.reduce((s, p) => s + p.txns24h.buys, 0);
    const sells24h = activePools.reduce((s, p) => s + p.txns24h.sells, 0);
    const totalTxns = buys24h + sells24h;
    const buyPressurePct =
      totalTxns > 0 ? Number(((buys24h / totalTxns) * 100).toFixed(1)) : null;

    const createdMs = primaryPool.poolCreatedAt
      ? new Date(primaryPool.poolCreatedAt).getTime()
      : NaN;
    const ageDays = Number.isFinite(createdMs)
      ? Math.max(0, Number(((Date.now() - createdMs) / 86_400_000).toFixed(1)))
      : 0;

    const lifecycleStage: SolanaTokenVitalityReport['lifecycleStage'] =
      ageDays >= 30
        ? 'Established (30d+)'
        : ageDays >= 7
          ? 'Survival Window (7–30d)'
          : ageDays >= 1
            ? 'Discovery (1–7d)'
            : 'Newborn (<24h)';

    const turnoverRatio =
      totalLiquidityUsd > 0 ? Number((totalVolume24hUsd / totalLiquidityUsd).toFixed(2)) : 0;
    const fdvUsd = primaryPool.fdvUsd;
    const liquidityToFdvPct =
      fdvUsd && fdvUsd > 0 ? Number(((totalLiquidityUsd / fdvUsd) * 100).toFixed(2)) : null;

    const initialLiquidityUsd = baseline?.initialLiquidityUsd ?? null;
    const liquidityRetentionPct =
      initialLiquidityUsd && initialLiquidityUsd > 0
        ? Number(((primaryPool.liquidityUsd / initialLiquidityUsd) * 100).toFixed(1))
        : null;

    const liqStatus: SolanaVitalityCheck['status'] =
      totalLiquidityUsd >= 10_000 ? 'pass' : totalLiquidityUsd >= 2_500 ? 'warn' : 'fail';
    const actStatus: SolanaVitalityCheck['status'] =
      totalVolume24hUsd >= 1_000 && totalTxns >= 20
        ? 'pass'
        : totalVolume24hUsd >= 200 || totalTxns >= 5
          ? 'warn'
          : 'fail';
    const recencyStatus: SolanaVitalityCheck['status'] =
      onChain.minutesSinceLastTx === null
        ? totalTxns > 0
          ? 'warn'
          : 'fail'
        : onChain.minutesSinceLastTx <= 120
          ? 'pass'
          : onChain.minutesSinceLastTx <= 1440
            ? 'warn'
            : 'fail';
    const concStatus: SolanaVitalityCheck['status'] =
      onChain.top10ConcentrationPct === null
        ? 'warn'
        : onChain.top10ConcentrationPct <= 35
          ? 'pass'
          : onChain.top10ConcentrationPct <= 65
            ? 'warn'
            : 'fail';
    const authStatus: SolanaVitalityCheck['status'] =
      onChain.mintAuthorityActive === false && onChain.freezeAuthorityActive === false
        ? 'pass'
        : onChain.mintAuthorityActive === null
          ? 'warn'
          : 'fail';

    const vitalityStatus: SolanaTokenVitalityReport['vitalityStatus'] =
      liqStatus === 'pass' && actStatus === 'pass'
        ? 'Alive & Active'
        : liqStatus === 'fail' || actStatus === 'fail'
          ? 'Dormant / Illiquid'
          : 'Thinning / Watch';

    const checks: SolanaVitalityCheck[] = [
      {
        id: 'liquidity',
        label: 'Pool Liquidity Depth',
        status: liqStatus,
        metric: `$${Math.round(totalLiquidityUsd).toLocaleString('en-US')}`,
        detail:
          liqStatus === 'pass'
            ? `Exceeds $10,000 survival threshold across ${activePools.length} DEX pool(s).`
            : liqStatus === 'warn'
              ? 'Below $10,000 healthy threshold; vulnerable to high slippage.'
              : 'Severely illiquid (<$2,500); minimal exit liquidity.',
      },
      {
        id: 'activity',
        label: '24h Swap Activity',
        status: actStatus,
        metric: `$${Math.round(totalVolume24hUsd).toLocaleString('en-US')} · ${totalTxns} txns`,
        detail: `${buys24h} buys / ${sells24h} sells (${turnoverRatio}x liquidity turnover).`,
      },
      {
        id: 'recency',
        label: 'On-Chain Liveness',
        status: recencyStatus,
        metric:
          onChain.minutesSinceLastTx !== null
            ? onChain.minutesSinceLastTx < 60
              ? `${onChain.minutesSinceLastTx}m ago`
              : `${Math.round(onChain.minutesSinceLastTx / 60)}h ago`
            : `${onChain.recentTxSampleCount} recent sigs`,
        detail: `Verified directly via ${onChain.rpcSource}.`,
      },
      {
        id: 'concentration',
        label: 'Top-10 Holder Share',
        status: concStatus,
        metric:
          onChain.top10ConcentrationPct !== null
            ? `${onChain.top10ConcentrationPct}%`
            : 'Unavailable',
        detail:
          onChain.top1HolderPct !== null
            ? `Largest single account holds ${onChain.top1HolderPct}% of total SPL supply.`
            : 'Could not compute largest SPL token accounts.',
      },
      {
        id: 'authorities',
        label: 'Mint & Freeze Safety',
        status: authStatus,
        metric:
          onChain.mintAuthorityActive === null
            ? 'Unverified'
            : `${onChain.mintAuthorityActive ? 'Mint Active' : 'Mint Revoked'} · ${onChain.freezeAuthorityActive ? 'Freeze Active' : 'No Freeze'}`,
        detail:
          authStatus === 'pass'
            ? 'Supply is fixed and accounts cannot be frozen by deployer.'
            : 'Active mint or freeze authority allows supply dilution or account freezing.',
      },
    ];

    return {
      mint: targetMint,
      symbol: primaryPool.baseTokenSymbol || 'TOKEN',
      name: primaryPool.baseTokenName || primaryPool.baseTokenSymbol || 'Solana Token',
      primaryPoolAddress: primaryPool.address,
      primaryDex: primaryPool.dex,
      priceUsd: primaryPool.priceUsd,
      priceChange1hPct: primaryPool.priceChange1hPct,
      priceChange24hPct: primaryPool.priceChange24hPct,
      vitalityStatus,
      lifecycleStage,
      ageDays,
      poolCreatedAt: primaryPool.poolCreatedAt,
      totalLiquidityUsd,
      initialLiquidityUsd,
      liquidityRetentionPct,
      totalVolume24hUsd,
      turnoverRatio,
      fdvUsd,
      liquidityToFdvPct,
      poolCount: activePools.length,
      buys24h,
      sells24h,
      buyPressurePct,
      onChain,
      pools: activePools.slice(0, 6),
      checks,
      checkedAt: new Date().toISOString(),
    };
  }

  app.get('/api/solana/vitality', rpcHeavyLimiter, async (req, res) => {
    try {
      const query = typeof req.query.query === 'string' ? req.query.query.slice(0, 120) : '';
      if (!query.trim()) {
        res.status(400).json({ error: 'Token mint address or symbol query is required.' });
        return;
      }
      const report = await buildSolanaVitalityReport(query);
      if (!report) {
        res.status(404).json({
          error: 'No active Solana DEX pool found for this mint address or symbol.',
        });
        return;
      }
      res.json(report);
    } catch (err) {
      console.error('Solana vitality fetch error:', err);
      res.status(502).json({
        error: 'Failed to inspect Solana token vitality',
      });
    }
  });

  app.post('/api/solana/vitality/explain', aiCostLimiter, async (req, res) => {
    const schema = z.object({
      query: z.string().trim().min(1).max(120),
      language: z.string().trim().max(30).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Token mint address or symbol is required.' });
      return;
    }
    try {
      const report = await buildSolanaVitalityReport(parsed.data.query);
      if (!report) {
        res.status(404).json({ error: 'Token not found on Solana DEX pools.' });
        return;
      }
      const aiAnalysis = await explainSolanaTokenVitality(report, parsed.data.language);
      res.json({ report, aiAnalysis });
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorMessage(err, 'Unable to explain token vitality.'),
      });
    }
  });

  app.get('/api/solana/wallet/:address', rpcHeavyLimiter, async (req, res) => {
    try {
      const address = req.params.address.trim();
      if (!isValidSolanaAddress(address)) {
        res.status(400).json({ error: 'Invalid Solana wallet address.' });
        return;
      }
      const portfolio = await fetchSolanaWalletPortfolio(address);
      res.json(portfolio);
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err, 'Solana RPC request failed') });
    }
  });

  // ---------------------------------------------------------------------------
  // AI Market Intelligence Reports & Automatic Daily Market Intelligence
  // ---------------------------------------------------------------------------
  let dailyReportInFlight: Promise<AiMarketReport | null> | null = null;

  async function ensureDailyMarketIntelligence(
    forceRegenerate: boolean = false,
    language: string = 'English'
  ): Promise<AiMarketReport | null> {
    await ensureDatabaseSchema();
    const todayDate = new Date().toISOString().slice(0, 10);
    const lowerLang = language.trim().toLowerCase();
    const normalizedLang = lowerLang.startsWith('fr')
      ? 'French'
      : lowerLang.startsWith('mg') || lowerLang.includes('malagasy')
      ? 'Malagasy'
      : 'English';
    const reportDateKey =
      normalizedLang === 'English' ? todayDate : `${todayDate}:${normalizedLang.toLowerCase()}`;

    if (!forceRegenerate) {
      const existing = await getDailyMarketReport(reportDateKey);
      if (existing) return existing;
    }

    if (!process.env.GEMINI_API_KEY?.trim()) {
      return null;
    }

    if (dailyReportInFlight) {
      return dailyReportInFlight;
    }

    dailyReportInFlight = (async (): Promise<AiMarketReport | null> => {
      try {
        const [
          globalData,
          topRes,
          solanaRes,
          trendingRes,
          categoriesRes,
          poolsRes,
          narrativesRes,
          survivalPoolsRes,
        ] = await Promise.all([
          getGlobalMarketData(),
          getMarketCoins({ vsCurrency: 'usd', perPage: 50, page: 1 }),
          getMarketCoins({
            vsCurrency: 'usd',
            perPage: 20,
            page: 1,
            category: 'solana-ecosystem',
          }),
          getTrendingCoins(),
          getMarketCategories(),
          getSolanaPools({ mode: 'trending' }),
          getSolanaNarratives().catch(() => null),
          getSolanaSurvivalPools(false).catch(() => ({ pools: [], source: 'unavailable' })),
        ]);

        const survivalSummary =
          survivalPoolsRes.pools.length > 0
            ? await upsertAndSummarizeSolanaSurvival(survivalPoolsRes.pools, survivalPoolsRes.source).catch(
                () => undefined
              )
            : undefined;

        const generated = await generateMarketIntelligenceReport({
          period: '24h',
          focus: 'global',
          language: normalizedLang,
          isDailyAuto: true,
          globalData,
          topCoins: topRes.coins,
          solanaCoins: solanaRes.coins,
          trendingCoins: trendingRes.coins,
          categories: categoriesRes.categories,
          solanaPools: poolsRes.pools,
          narratives: narrativesRes?.narratives,
          survival: survivalSummary,
        });

        const saved = await saveMarketReport({
          userUid: null,
          title: generated.title,
          period: '24h',
          focus: 'global',
          reportDate: reportDateKey,
          marketRegime: generated.marketRegime,
          summary: generated.summary,
          content: JSON.stringify(generated.structured),
          metricsJson: generated.metricsJson,
        });

        return saved;
      } catch (err) {
        console.warn('Automatic daily market intelligence skipped:', err);
        return null;
      } finally {
        dailyReportInFlight = null;
      }
    })();

    return dailyReportInFlight;
  }

  app.get('/api/reports/daily', async (req, res) => {
    try {
      const lang = typeof req.query.language === 'string' ? req.query.language : 'English';
      const [todayReport, recentDaily] = await Promise.all([
        ensureDailyMarketIntelligence(false, lang),
        getRecentDailyReports(7),
      ]);
      const archive = todayReport
        ? [todayReport, ...recentDaily.filter((r) => r.id !== todayReport.id)]
        : recentDaily;
      res.json({
        todayReport,
        recentDaily: archive.slice(0, 7),
        hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to load daily market intelligence.',
      });
    }
  });

  app.post('/api/reports/daily', aiCostLimiter, async (req, res) => {
    try {
      const lang = typeof req.body?.language === 'string' ? req.body.language.slice(0, 30) : 'English';
      if (!process.env.GEMINI_API_KEY?.trim()) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings > Secrets to generate Daily Market Intelligence.',
        });
        return;
      }
      const report = await ensureDailyMarketIntelligence(true, lang);
      if (!report) {
        res.status(502).json({ error: 'Unable to synthesize daily market intelligence right now.' });
        return;
      }
      const recentDaily = await getRecentDailyReports(7);
      res.status(201).json({
        todayReport: report,
        recentDaily: [report, ...recentDaily.filter((r) => r.id !== report.id)].slice(0, 7),
      });
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorMessage(err, 'Failed to refresh daily report.'),
      });
    }
  });

  app.post('/api/reports/generate', aiCostLimiter, async (req, res) => {
    const schema = z.object({
      period: z.enum(['24h', '7d', '30d']).default('24h'),
      focus: z.enum(['global', 'solana', 'trending', 'watchlist']).default('global'),
      language: z.string().trim().max(30).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report parameters.' });
      return;
    }

    let userUid: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const decoded = await verifyFirebaseBearerToken(authHeader.slice(7).trim());
      if (decoded) {
        userUid = decoded.uid;
        await getOrCreateUser({
          uid: decoded.uid,
          email: decoded.email || `${decoded.uid}@users.cryptopulse.app`,
          displayName: decoded.name,
          photoURL: decoded.picture,
        });
      }
    }

    try {
      const [globalData, topRes, solanaRes, trendingRes, categoriesRes, poolsRes, watchlistIds] =
        await Promise.all([
          getGlobalMarketData(),
          getMarketCoins({ vsCurrency: 'usd', perPage: 40, page: 1 }),
          getMarketCoins({
            vsCurrency: 'usd',
            perPage: 15,
            page: 1,
            category: 'solana-ecosystem',
          }),
          getTrendingCoins(),
          getMarketCategories(),
          getSolanaPools({ mode: 'trending' }),
          userUid ? getUserWatchlist(userUid).catch(() => []) : Promise.resolve<string[]>([]),
        ]);

      let watchlistCoins = [] as typeof topRes.coins;
      if (watchlistIds.length > 0) {
        const wlSet = new Set(watchlistIds);
        const fromTop = topRes.coins.filter((c) => wlSet.has(c.id));
        if (fromTop.length === watchlistIds.length) {
          watchlistCoins = fromTop;
        } else {
          const extra = await getMarketCoins({
            vsCurrency: 'usd',
            perPage: 30,
            page: 1,
            ids: watchlistIds.slice(0, 30).join(','),
          }).catch(() => ({ coins: [] }));
          watchlistCoins = extra.coins;
        }
      }

      const generated = await generateMarketIntelligenceReport({
        period: parsed.data.period,
        focus: parsed.data.focus,
        language: parsed.data.language,
        globalData,
        topCoins: topRes.coins,
        solanaCoins: solanaRes.coins,
        trendingCoins: trendingRes.coins,
        categories: categoriesRes.categories,
        solanaPools: poolsRes.pools,
        watchlistCoins,
      });

      const contentJson = JSON.stringify(generated.structured);
      if (userUid) {
        const savedReport = await saveMarketReport({
          userUid,
          title: generated.title,
          period: parsed.data.period,
          focus: parsed.data.focus,
          marketRegime: generated.marketRegime,
          summary: generated.summary,
          content: contentJson,
          metricsJson: generated.metricsJson,
        });
        res.status(201).json({
          report: savedReport,
          structured: generated.structured,
          saved: true,
        });
        return;
      }

      const ephemeralReport: AiMarketReport = {
        id: `preview-${crypto.randomUUID()}`,
        userUid: null,
        title: generated.title,
        period: parsed.data.period,
        focus: parsed.data.focus,
        marketRegime: generated.marketRegime,
        summary: generated.summary,
        content: contentJson,
        metricsJson: generated.metricsJson,
        createdAt: new Date().toISOString(),
      };
      res.status(201).json({
        report: ephemeralReport,
        structured: generated.structured,
        saved: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate AI market report.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/reports', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reports = await getMarketReportsForUser(req.user!.uid);
      res.json({ reports });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch saved reports.',
      });
    }
  });

  app.delete('/api/reports/:id', requireAuth, async (req: AuthRequest, res) => {
    if (!RECORD_ID_REGEX.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid report identifier.' });
      return;
    }
    try {
      const reports = await deleteMarketReport(req.user!.uid, req.params.id);
      res.json({ reports });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete report.',
      });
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
    firstName: z.string().trim().min(1).max(50).optional(),
    lastName: z.string().trim().max(50).optional(),
    phone: z.string().trim().max(40).optional(),
    defaultCurrency: z.enum(['usd', 'eur', 'btc']).optional(),
    defaultLanguage: z.string().trim().max(30).optional(),
    xHandle: z.string().trim().max(100).optional(),
    githubUrl: z
      .string()
      .trim()
      .max(200)
      .refine(isValidHttpsUrlOrEmpty, 'GitHub URL must start with https://')
      .optional(),
    superteamUrl: z
      .string()
      .trim()
      .max(200)
      .refine(isValidHttpsUrlOrEmpty, 'Superteam URL must start with https://')
      .optional(),
    bio: z.string().trim().max(400).optional(),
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
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields.' });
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
    const schema = z.object({
      coinId: z
        .string()
        .trim()
        .toLowerCase()
        .regex(COIN_ID_REGEX, 'Invalid coinId format'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid coinId is required' });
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
    const coinId = req.params.coinId.trim().toLowerCase();
    if (!COIN_ID_REGEX.test(coinId)) {
      res.status(400).json({ error: 'Invalid coin identifier.' });
      return;
    }
    try {
      const watchlist = await removeUserWatchlistCoin(req.user!.uid, coinId);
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
      coinId: z.string().trim().toLowerCase().regex(COIN_ID_REGEX),
      symbol: z.string().trim().min(1).max(20),
      name: z.string().trim().min(1).max(80),
      targetPrice: z.number().finite().positive().max(1e15),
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
    if (!RECORD_ID_REGEX.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid alert identifier.' });
      return;
    }
    const schema = z.object({
      isActive: z.boolean().optional(),
      targetPrice: z.number().finite().positive().max(1e15).optional(),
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
    if (!RECORD_ID_REGEX.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid alert identifier.' });
      return;
    }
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
    if (!RECORD_ID_REGEX.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid notification identifier.' });
      return;
    }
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
      console.error('Portfolio history fetch error:', err);
      res.status(502).json({ error: 'Failed to compute portfolio history' });
    }
  });

  app.post('/api/portfolio/assets', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      coinId: z.string().trim().toLowerCase().regex(COIN_ID_REGEX),
      symbol: z.string().trim().min(1).max(20),
      name: z.string().trim().min(1).max(80),
      quantity: z.number().finite().positive().max(1e15),
      averageBuyPrice: z.number().finite().nonnegative().max(1e15),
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
      coinId: z.string().trim().toLowerCase().regex(COIN_ID_REGEX),
      quantity: z.number().finite().positive().max(1e15),
      sellPriceUsd: z.number().finite().nonnegative().max(1e15),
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
    if (!RECORD_ID_REGEX.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid asset identifier.' });
      return;
    }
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
    if (!RECORD_ID_REGEX.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid wallet identifier.' });
      return;
    }
    const schema = z.object({ label: z.string().trim().min(1).max(40) });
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
    if (!RECORD_ID_REGEX.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid wallet identifier.' });
      return;
    }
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
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 16 * 1024,
    verifyClient: (info, done) => {
      const origin = typeof info.req.headers.origin === 'string' ? info.req.headers.origin : undefined;
      const host =
        (typeof info.req.headers['x-forwarded-host'] === 'string' &&
          info.req.headers['x-forwarded-host']) ||
        info.req.headers.host;
      if (origin && !isSameRequestOrigin(origin, host)) {
        done(false, 403, 'Cross-origin WebSocket connection rejected');
        return;
      }
      done(true);
    },
  });
  const wsClients = new Map<WebSocket, { clientId: string; userId: string | null }>();
  let lastPriceBroadcastAt: string | null = null;

  app.get('/api/admin/status', async (req, res) => {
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

  app.post('/api/admin/claim', adminAuthLimiter, async (req, res) => {
    const schema = z.object({
      passcode: z
        .string()
        .min(8, 'Admin passcode must be at least 8 characters')
        .max(128)
        .refine((val) => val.trim().length >= 8, 'Admin passcode cannot be whitespace only'),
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
      const saved = await saveAdminCredential(hash, salt);
      if (!saved) {
        res.status(409).json({ error: 'Admin passcode is already configured.' });
        return;
      }
      res.status(201).json({ adminToken: createAdminToken() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to claim admin passcode.',
      });
    }
  });

  app.post('/api/admin/login', adminAuthLimiter, async (req, res) => {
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

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const dbStart = Date.now();
      const [usersSummary, counts, totalReports, apiLogs, recentReports, solanaSlot, dbCheck] =
        await Promise.all([
          getAdminUsersSummaryPg(),
          countAdminAlertsAndWallets(),
          countMarketReports(),
          getRecentApiLogs(50),
          getRecentReportsAdmin(),
          fetchLiveSolanaSlot().catch(() => null),
          db
            .execute(sql`SELECT 1`)
            .then(() => ({ ok: true, latencyMs: Date.now() - dbStart }))
            .catch(() => ({ ok: false, latencyMs: null })),
        ]);
      const cacheStats = getCoinGeckoCacheStats();
      const latestByService = new Map<string, (typeof apiLogs)[number]>();
      for (const log of apiLogs) {
        if (!latestByService.has(log.service)) {
          latestByService.set(log.service, log);
        }
      }

      const cgLog = latestByService.get('coingecko');
      const gtLog = latestByService.get('geckoterminal');
      const dexLog = latestByService.get('dexscreener');
      const solLog = latestByService.get('solana-rpc');
      const aiLog = latestByService.get('gemini-ai');

      const dexHealthy = dexLog?.status === 'ok';
      const gtHealthy = gtLog?.status !== 'error';
      const dexPoolStatus: ServiceHealthStatus['status'] =
        gtHealthy || dexHealthy ? 'operational' : 'degraded';
      const dexPoolLatency =
        gtLog?.status === 'error' && dexHealthy
          ? (dexLog?.latencyMs ?? null)
          : (gtLog?.latencyMs ?? dexLog?.latencyMs ?? null);
      const dexPoolDetail =
        gtLog?.status === 'error' && dexHealthy
          ? 'DexScreener Solana live feed active (GeckoTerminal rate-limited)'
          : dexHealthy
            ? 'GeckoTerminal v2 + DexScreener Solana live feeds'
            : 'GeckoTerminal Solana v2 live pool & OHLCV feed';

      const services: ServiceHealthStatus[] = [
        {
          name: 'CoinGecko Market API',
          status: cgLog?.status === 'error' ? 'degraded' : 'operational',
          latencyMs: cgLog?.latencyMs ?? null,
          detail: cacheStats.hasApiKey
            ? `Key active (${cacheStats.tier} tier)`
            : 'Public API + smart TTL cache',
        },
        {
          name: 'Solana On-Chain DEX Pools',
          status: dexPoolStatus,
          latencyMs: dexPoolLatency,
          detail: dexPoolDetail,
        },
        {
          name: 'Solana Mainnet RPC',
          status: solanaSlot ? 'operational' : 'degraded',
          latencyMs: solLog?.latencyMs ?? null,
          detail: solanaSlot
            ? `Live slot #${solanaSlot.toLocaleString()}`
            : 'RPC check degraded or unreachable',
        },
        {
          name: 'Workspace Data Store',
          status: dbCheck.ok ? 'operational' : 'degraded',
          latencyMs: dbCheck.latencyMs,
          detail: `${usersSummary.length} users · ${totalReports} AI reports`,
        },
        {
          name: 'Gemini AI Engine',
          status: !process.env.GEMINI_API_KEY?.trim()
            ? 'unconfigured'
            : aiLog?.status === 'error'
              ? 'degraded'
              : 'operational',
          latencyMs: aiLog?.latencyMs ?? null,
          detail: process.env.GEMINI_API_KEY?.trim()
            ? 'gemini-4-hydrogen (fallback: gemini-3.1-flash-lite)'
            : 'Missing GEMINI_API_KEY secret',
        },
      ];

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
          totalReports,
          hasSolanaRpcOverride: Boolean(process.env.SOLANA_RPC_URL),
        },
        services,
        apiLogs,
        recentReports,
        users: usersSummary,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load admin overview.',
      });
    }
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

  app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
    if (!RECORD_ID_REGEX.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const decoded = await verifyFirebaseBearerToken(authHeader.slice(7).trim());
      if (decoded && req.params.id === decoded.uid) {
        res.status(400).json({ error: 'Cannot delete the currently signed-in account.' });
        return;
      }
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

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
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

  wss.on('connection', (socket) => {
    const clientId = crypto.randomUUID();
    wsClients.set(socket, { clientId, userId: null });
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
        if (msg.type === 'auth' && typeof msg.token === 'string') {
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

  // Schedule automatic Daily Market Intelligence synthesis
  setTimeout(() => {
    void ensureDailyMarketIntelligence(false);
  }, 6_000);
  setInterval(() => {
    void ensureDailyMarketIntelligence(false);
  }, 6 * 3_600_000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CryptoPulse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
