import type {
  CurrencyCode,
  MarketCoin,
  PortfolioActivity,
  PortfolioAsset,
  PriceAlert,
  SolanaWalletRecord,
  TriggeredNotification,
  UserProfile,
} from '../types/crypto';
import { formatCurrency } from './formatters';

export interface GuestPreferences {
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
}

export interface GuestWorkspaceState {
  watchlist: string[];
  alerts: PriceAlert[];
  notifications: TriggeredNotification[];
  portfolioAssets: PortfolioAsset[];
  portfolioActivity: PortfolioActivity[];
  wallets: SolanaWalletRecord[];
  preferences: GuestPreferences;
}

const STORAGE_KEY = 'cryptopulse_guest_workspace_v1';

export const DEFAULT_GUEST_PREFERENCES: GuestPreferences = {
  firstName: 'Session',
  lastName: 'Analyst',
  phone: '',
  defaultCurrency: 'usd',
  defaultLanguage: 'English',
  xHandle: '',
  githubUrl: '',
  superteamUrl: '',
  bio: '',
  notificationsEnabled: true,
  soundEnabled: false,
};

export function createEmptyGuestWorkspace(): GuestWorkspaceState {
  return {
    watchlist: ['solana', 'bitcoin', 'ethereum'],
    alerts: [],
    notifications: [],
    portfolioAssets: [],
    portfolioActivity: [],
    wallets: [],
    preferences: { ...DEFAULT_GUEST_PREFERENCES },
  };
}

export function loadGuestWorkspace(): GuestWorkspaceState {
  const fallback = createEmptyGuestWorkspace();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GuestWorkspaceState>;
    return {
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : fallback.watchlist,
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      portfolioAssets: Array.isArray(parsed.portfolioAssets) ? parsed.portfolioAssets : [],
      portfolioActivity: Array.isArray(parsed.portfolioActivity) ? parsed.portfolioActivity : [],
      wallets: Array.isArray(parsed.wallets) ? parsed.wallets : [],
      preferences: {
        ...DEFAULT_GUEST_PREFERENCES,
        ...(parsed.preferences ?? {}),
      },
    };
  } catch {
    return fallback;
  }
}

export function saveGuestWorkspace(state: GuestWorkspaceState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildGuestProfile(prefs: GuestPreferences): UserProfile {
  return {
    id: 'guest',
    email: '',
    firstName: prefs.firstName || 'Session',
    lastName: prefs.lastName || 'Analyst',
    phone: prefs.phone || '',
    defaultCurrency: prefs.defaultCurrency || 'usd',
    defaultLanguage: prefs.defaultLanguage || 'English',
    xHandle: prefs.xHandle || '',
    githubUrl: prefs.githubUrl || '',
    superteamUrl: prefs.superteamUrl || '',
    bio: prefs.bio || '',
    avatarUrl: '',
    notificationsEnabled: prefs.notificationsEnabled,
    soundEnabled: prefs.soundEnabled,
    isAuthenticated: false,
    createdAt: new Date().toISOString(),
  };
}

function resolveAlertPriceInCurrency(
  coinId: string,
  targetCurrency: CurrencyCode,
  coins: MarketCoin[],
  usdPrices: Record<string, number>,
  displayCurrency: CurrencyCode
): number | null {
  const coin = coins.find((c) => c.id === coinId);
  if (displayCurrency === targetCurrency && coin && coin.current_price > 0) {
    return coin.current_price;
  }
  const usdPrice = usdPrices[coinId];
  if (targetCurrency === 'usd') {
    if (typeof usdPrice === 'number' && usdPrice > 0) return usdPrice;
    if (displayCurrency === 'usd' && coin && coin.current_price > 0) return coin.current_price;
    return null;
  }
  if (targetCurrency === 'btc') {
    const btcUsd = usdPrices.bitcoin || coins.find((c) => c.id === 'bitcoin')?.current_price;
    if (typeof usdPrice === 'number' && usdPrice > 0 && btcUsd && btcUsd > 0) {
      return usdPrice / btcUsd;
    }
    return null;
  }
  // EUR conversion inferred if current display currency is eur and coin exists, else usd * ~0.92 fallback ratio from tether
  if (targetCurrency === 'eur') {
    if (displayCurrency === 'eur' && coin && coin.current_price > 0) return coin.current_price;
    const usdtCoin = coins.find((c) => c.id === 'tether');
    const usdToEur =
      displayCurrency === 'eur' && usdtCoin && usdtCoin.current_price > 0
        ? usdtCoin.current_price
        : 0.92;
    if (typeof usdPrice === 'number' && usdPrice > 0) return usdPrice * usdToEur;
  }
  return null;
}

export function evaluateGuestAlerts(params: {
  alerts: PriceAlert[];
  coins: MarketCoin[];
  usdPrices: Record<string, number>;
  displayCurrency: CurrencyCode;
  manualCheck?: boolean;
}): {
  alerts: PriceAlert[];
  newlyTriggered: TriggeredNotification[];
} {
  const now = new Date();
  const nowMs = now.getTime();
  const newlyTriggered: TriggeredNotification[] = [];

  const nextAlerts = params.alerts.map((alert) => {
    if (!alert.isActive) return alert;

    // Prevent repeat spam on streaming ticks within 30s unless manually triggered
    if (!params.manualCheck && alert.frequency === 'REPEAT' && alert.lastTriggeredAt) {
      const elapsed = nowMs - new Date(alert.lastTriggeredAt).getTime();
      if (elapsed < 30_000) return alert;
    }

    const alertCurrency: CurrencyCode = alert.currency ?? params.displayCurrency;
    const livePrice = resolveAlertPriceInCurrency(
      alert.coinId,
      alertCurrency,
      params.coins,
      params.usdPrices,
      params.displayCurrency
    );
    if (livePrice === null || !Number.isFinite(livePrice) || livePrice <= 0) {
      return alert;
    }

    const hit =
      (alert.condition === 'ABOVE' && livePrice >= alert.targetPrice) ||
      (alert.condition === 'BELOW' && livePrice <= alert.targetPrice);

    if (!hit) return alert;

    const notif: TriggeredNotification = {
      id: `gnotif-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      alertId: alert.id,
      coinId: alert.coinId,
      symbol: alert.symbol,
      message: `${alert.symbol} ${alert.condition === 'ABOVE' ? 'rose above' : 'dropped below'} ${formatCurrency(
        alert.targetPrice,
        alertCurrency
      )} (Live: ${formatCurrency(livePrice, alertCurrency)})`,
      priceAtTrigger: livePrice,
      targetPrice: alert.targetPrice,
      currency: alertCurrency,
      condition: alert.condition,
      isRead: false,
      createdAt: now.toISOString(),
    };
    newlyTriggered.push(notif);

    return {
      ...alert,
      isActive: alert.frequency === 'REPEAT',
      triggeredCount: alert.triggeredCount + 1,
      lastTriggeredAt: now.toISOString(),
    };
  });

  return { alerts: nextAlerts, newlyTriggered };
}
