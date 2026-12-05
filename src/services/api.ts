import { auth } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import {
  AdminAuthStatus,
  AdminOverview,
  AdminUserSummary,
  AiMarketReport,
  AiReportStructuredContent,
  AlertCondition,
  AlertFrequency,
  CoinDetail,
  CoinHistoryPoint,
  CurrencyCode,
  GlobalMarketData,
  MarketCategory,
  MarketCoin,
  PoolOhlcvPoint,
  PortfolioActivity,
  PortfolioAsset,
  PortfolioHistoryPoint,
  PriceAlert,
  SolanaNarrativesResponse,
  SolanaPool,
  SolanaWalletPortfolio,
  SolanaWalletRecord,
  TokenSurvivalSummary,
  TrendingCoin,
  TriggeredNotification,
  UserProfile,
} from '../types/crypto';

let inMemoryAuthToken: string | null = null;
let inMemoryAdminToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setAdminToken(token: string | null): void {
  inMemoryAdminToken = token;
}

export function getAdminToken(): string | null {
  return inMemoryAdminToken;
}

async function resolveBearerToken(): Promise<string | null> {
  if (auth.currentUser) {
    try {
      const freshToken = await auth.currentUser.getIdToken();
      inMemoryAuthToken = freshToken;
      return freshToken;
    } catch {
      return inMemoryAuthToken;
    }
  }
  return inMemoryAuthToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  let bearer = await resolveBearerToken();

  const makeCall = async (token: string | null) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (inMemoryAdminToken) {
      headers['X-Admin-Token'] = inMemoryAdminToken;
    }

    const res = await fetch(url, { ...options, headers });
    const rawText = await res.text();
    let parsed: (T & { error?: string }) | null = null;
    if (rawText.trim()) {
      try {
        parsed = JSON.parse(rawText) as T & { error?: string };
      } catch {
        parsed = null;
      }
    }
    if (!res.ok) {
      const err = new Error(
        parsed?.error || `Request failed (${res.status})`
      ) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    if (parsed === null || typeof parsed !== 'object') {
      throw new Error('Invalid JSON response received from server.');
    }
    return parsed;
  };

  try {
    return await makeCall(bearer);
  } catch (err: any) {
    if (err?.status === 401 && auth.currentUser) {
      try {
        const forcedToken = await auth.currentUser.getIdToken(true);
        inMemoryAuthToken = forcedToken;
        return await makeCall(forcedToken);
      } catch {
        try {
          await signOut(auth);
          setAuthToken(null);
        } catch {}
        throw err;
      }
    }
    throw err;
  }
}

export const api = {
  getMarkets: (params: {
    vsCurrency?: CurrencyCode;
    perPage?: number;
    page?: number;
    category?: string;
    ids?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.vsCurrency) qs.set('vs_currency', params.vsCurrency);
    if (params.perPage) qs.set('per_page', String(params.perPage));
    if (params.page) qs.set('page', String(params.page));
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.ids) qs.set('ids', params.ids);
    return apiFetch<{ coins: MarketCoin[]; source: string }>(`/api/coins/markets?${qs.toString()}`);
  },

  getTrending: () => apiFetch<{ coins: TrendingCoin[]; source: string }>('/api/coins/trending'),

  getGlobal: () => apiFetch<GlobalMarketData>('/api/market/global'),

  getMarketCategories: () =>
    apiFetch<{ categories: MarketCategory[]; source: string }>('/api/market/categories'),

  getCoinDetail: (coinId: string, vsCurrency: CurrencyCode = 'usd') =>
    apiFetch<CoinDetail>(
      `/api/coins/${encodeURIComponent(coinId)}?vs_currency=${vsCurrency}`
    ),

  getCoinHistory: (coinId: string, days: string, vsCurrency: CurrencyCode = 'usd') =>
    apiFetch<{ coinId: string; days: string; points: CoinHistoryPoint[] }>(
      `/api/coins/${encodeURIComponent(coinId)}/history?days=${encodeURIComponent(days)}&vs_currency=${vsCurrency}`
    ),

  compareCoins: (ids: string[], days: string, vsCurrency: CurrencyCode = 'usd') =>
    apiFetch<{ days: string; series: Array<{ id: string; history: CoinHistoryPoint[] }> }>(
      `/api/compare?ids=${encodeURIComponent(ids.join(','))}&days=${encodeURIComponent(days)}&vs_currency=${vsCurrency}`
    ),

  searchCoins: (query: string) =>
    apiFetch<{
      coins: Array<{
        id: string;
        name: string;
        symbol: string;
        market_cap_rank: number | null;
        thumb: string;
        large: string;
      }>;
      source: string;
    }>(`/api/coins/search?q=${encodeURIComponent(query)}`),

  getSimplePrices: (ids: string[]) =>
    apiFetch<{ prices: Record<string, import('../types/crypto').LivePriceTick>; source: string }>(
      `/api/coins/prices?ids=${encodeURIComponent(ids.join(','))}`
    ),

  getSolanaPools: (mode: 'trending' | 'top' = 'trending', query?: string) => {
    const qs = new URLSearchParams({ mode });
    if (query?.trim()) qs.set('query', query.trim());
    return apiFetch<{ pools: SolanaPool[]; source: string }>(`/api/solana/pools?${qs.toString()}`);
  },

  getSolanaPoolOhlcv: (address: string, timeframe: 'minute' | 'hour' | 'day' = 'hour') =>
    apiFetch<{ points: PoolOhlcvPoint[]; source: string }>(
      `/api/solana/pools/${encodeURIComponent(address)}/ohlcv?timeframe=${encodeURIComponent(timeframe)}`
    ),

  getSolanaWalletPortfolio: (address: string) =>
    apiFetch<SolanaWalletPortfolio>(`/api/solana/wallet/${encodeURIComponent(address)}`),

  getSolanaSurvival: (refresh: boolean = false) =>
    apiFetch<TokenSurvivalSummary>(
      `/api/solana/survival${refresh ? '?refresh=1' : ''}`
    ),

  getSolanaNarratives: () =>
    apiFetch<SolanaNarrativesResponse>('/api/solana/narratives'),

  getSolanaTokenVitality: (query: string) =>
    apiFetch<import('../types/crypto').SolanaTokenVitalityReport>(
      `/api/solana/vitality?query=${encodeURIComponent(query.trim())}`
    ),

  explainSolanaTokenVitality: (query: string, language: string = 'English') =>
    apiFetch<{
      report: import('../types/crypto').SolanaTokenVitalityReport;
      aiAnalysis: {
        verdictHeadline: string;
        explanation: string;
        livenessSignals: string[];
        riskWatchouts: string[];
      };
    }>('/api/solana/vitality/explain', {
      method: 'POST',
      body: JSON.stringify({ query: query.trim(), language }),
    }),

  // AI Market Reports & Daily Market Intelligence
  getDailyIntelligence: (language: string = 'English') =>
    apiFetch<{
      todayReport: AiMarketReport | null;
      recentDaily: AiMarketReport[];
      hasGeminiKey: boolean;
    }>(`/api/reports/daily?language=${encodeURIComponent(language)}`),

  refreshDailyIntelligence: (language: string = 'English') =>
    apiFetch<{
      todayReport: AiMarketReport | null;
      recentDaily: AiMarketReport[];
    }>('/api/reports/daily', {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),

  generateReport: (payload: {
    period: '24h' | '7d' | '30d';
    focus: 'global' | 'solana' | 'trending' | 'watchlist';
    language?: string;
  }) =>
    apiFetch<{
      report: AiMarketReport;
      structured: AiReportStructuredContent;
      saved: boolean;
    }>('/api/reports/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReports: () => apiFetch<{ reports: AiMarketReport[] }>('/api/reports'),

  deleteReport: (id: string) =>
    apiFetch<{ reports: AiMarketReport[] }>(`/api/reports/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Auth & Profile
  getMe: () => apiFetch<{ user: UserProfile }>('/api/auth/me'),

  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  updateProfile: (payload: Partial<UserProfile>) =>
    apiFetch<{ profile: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Watchlist
  getWatchlist: () => apiFetch<{ watchlist: string[] }>('/api/watchlist'),

  addWatchlist: (coinId: string) =>
    apiFetch<{ watchlist: string[] }>('/api/watchlist', {
      method: 'POST',
      body: JSON.stringify({ coinId }),
    }),

  removeWatchlist: (coinId: string) =>
    apiFetch<{ watchlist: string[] }>(`/api/watchlist/${encodeURIComponent(coinId)}`, {
      method: 'DELETE',
    }),

  // Alerts & Notifications
  getAlerts: () => apiFetch<{ alerts: PriceAlert[] }>('/api/alerts'),

  createAlert: (payload: {
    coinId: string;
    symbol: string;
    name: string;
    targetPrice: number;
    currency?: CurrencyCode;
    condition: AlertCondition;
    frequency: AlertFrequency;
  }) =>
    apiFetch<{
      alert: PriceAlert;
      alerts: PriceAlert[];
      triggeredNotification?: TriggeredNotification;
    }>('/api/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  evaluateAlertsNow: () =>
    apiFetch<{
      alerts: PriceAlert[];
      notifications: TriggeredNotification[];
      newlyTriggered: TriggeredNotification[];
      checkedAt: number;
    }>('/api/alerts/evaluate', { method: 'POST' }),

  toggleAlert: (id: string, isActive: boolean) =>
    apiFetch<{
      alert: PriceAlert;
      alerts: PriceAlert[];
      triggeredNotification?: TriggeredNotification;
    }>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),

  updateAlert: (
    id: string,
    payload: { isActive?: boolean; targetPrice?: number; currency?: CurrencyCode }
  ) =>
    apiFetch<{
      alert: PriceAlert;
      alerts: PriceAlert[];
      triggeredNotification?: TriggeredNotification;
    }>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteAlert: (id: string) =>
    apiFetch<{ alerts: PriceAlert[] }>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getNotifications: () => apiFetch<{ notifications: TriggeredNotification[] }>('/api/notifications'),

  markNotificationsRead: () =>
    apiFetch<{ notifications: TriggeredNotification[] }>('/api/notifications/read', {
      method: 'POST',
    }),

  deleteNotification: (id: string) =>
    apiFetch<{ notifications: TriggeredNotification[] }>(
      `/api/notifications/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  clearNotifications: () =>
    apiFetch<{ notifications: TriggeredNotification[] }>('/api/notifications', {
      method: 'DELETE',
    }),

  // Portfolio
  getPortfolio: () =>
    apiFetch<{ assets: PortfolioAsset[]; activity: PortfolioActivity[] }>('/api/portfolio'),

  getPortfolioHistory: (range: '24H' | '1W' | '1M' | '1Y' | 'ALL', vsCurrency: CurrencyCode = 'usd') =>
    apiFetch<{ range: string; currency: CurrencyCode; points: PortfolioHistoryPoint[] }>(
      `/api/portfolio/history?range=${encodeURIComponent(range)}&vs_currency=${encodeURIComponent(vsCurrency)}`
    ),

  addPortfolioAsset: (payload: {
    coinId: string;
    symbol: string;
    name: string;
    quantity: number;
    averageBuyPrice: number;
  }) =>
    apiFetch<{ assets: PortfolioAsset[]; activity: PortfolioActivity[] }>(
      '/api/portfolio/assets',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  sellPortfolioAsset: (payload: {
    coinId: string;
    quantity: number;
    sellPriceUsd: number;
  }) =>
    apiFetch<{ assets: PortfolioAsset[]; activity: PortfolioActivity[] }>(
      '/api/portfolio/sell',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  deletePortfolioAsset: (id: string) =>
    apiFetch<{ assets: PortfolioAsset[]; activity: PortfolioActivity[] }>(
      `/api/portfolio/assets/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  // Wallets
  getWallets: () => apiFetch<{ wallets: SolanaWalletRecord[] }>('/api/wallet'),

  connectWallet: (payload: {
    address: string;
    label: string;
    provider: 'Phantom' | 'Solflare' | 'Backpack' | 'WatchOnly';
  }) =>
    apiFetch<{ wallets: SolanaWalletRecord[] }>('/api/wallet/connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  renameWallet: (id: string, label: string) =>
    apiFetch<{ wallets: SolanaWalletRecord[] }>(`/api/wallet/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ label }),
    }),

  removeWallet: (id: string) =>
    apiFetch<{ wallets: SolanaWalletRecord[] }>(`/api/wallet/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // F12 Administration
  getAdminStatus: () => apiFetch<AdminAuthStatus>('/api/admin/status'),

  claimAdminPasscode: (passcode: string) =>
    apiFetch<{ adminToken: string }>('/api/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  loginAdmin: (passcode: string) =>
    apiFetch<{ adminToken: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  getAdminOverview: () => apiFetch<AdminOverview>('/api/admin/overview'),

  clearAdminCache: () =>
    apiFetch<{ cleared: number; cache: AdminOverview['cache'] }>('/api/admin/cache/clear', {
      method: 'POST',
    }),

  refreshAdminWs: () =>
    apiFetch<{ ok: boolean; lastBroadcastAt: string | null; clients: number }>(
      '/api/admin/ws/refresh',
      { method: 'POST' }
    ),

  deleteAdminUser: (id: string) =>
    apiFetch<{ users: AdminUserSummary[] }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};
