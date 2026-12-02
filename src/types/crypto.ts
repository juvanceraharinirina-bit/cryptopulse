export type AppTab =
  | 'dashboard'
  | 'markets'
  | 'analytics'
  | 'portfolio'
  | 'watchlist'
  | 'solana'
  | 'settings'
  | 'admin';

export type CurrencyCode = 'usd' | 'eur' | 'btc';

export interface MarketCoin {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number;
  market_cap_rank: number;
  fully_diluted_valuation: number | null;
  total_volume: number;
  high_24h: number | null;
  low_24h: number | null;
  price_change_24h: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  circulating_supply: number;
  total_supply: number | null;
  max_supply: number | null;
  ath: number | null;
  atl: number | null;
  sparkline_in_7d?: {
    price: number[];
  };
  last_updated?: string;
}

export interface TrendingCoin {
  id: string;
  coin_id: number;
  name: string;
  symbol: string;
  market_cap_rank: number;
  thumb: string;
  small: string;
  large: string;
  price_btc: number;
  price_usd: number;
  price_change_24h_usd: number;
  market_cap_str: string;
  volume_str: string;
  sparkline_svg?: string;
  sparkline_prices?: number[];
}

export interface GlobalMarketData {
  active_cryptocurrencies: number;
  markets: number;
  total_market_cap_usd: number;
  total_volume_usd: number;
  total_market_cap?: Record<CurrencyCode, number>;
  total_volume?: Record<CurrencyCode, number>;
  market_cap_change_percentage_24h_usd: number;
  btc_dominance: number;
  eth_dominance: number;
  sol_dominance: number;
  fear_greed_index: number;
  fear_greed_label: string;
  alt_season_index: number;
  updated_at: number;
  source: 'coingecko-live' | 'coingecko-cached' | 'snapshot-fallback';
}

export interface CoinHistoryPoint {
  timestamp: number;
  dateLabel: string;
  price: number;
  volume: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
}

export interface CoinDetail {
  id: string;
  symbol: string;
  name: string;
  image: string;
  description: string;
  homepage: string;
  categories: string[];
  market_cap_rank: number;
  display_currency: CurrencyCode;
  current_price: number;
  current_price_usd: number;
  price_change_24h_pct: number;
  price_change_7d_pct: number;
  price_change_30d_pct: number;
  market_cap: number;
  market_cap_usd: number;
  fdv: number | null;
  fdv_usd: number | null;
  total_volume: number;
  total_volume_usd: number;
  high_24h: number;
  high_24h_usd: number;
  low_24h: number;
  low_24h_usd: number;
  circulating_supply: number;
  total_supply: number | null;
  max_supply: number | null;
  ath: number;
  ath_usd: number;
  atl: number;
  atl_usd: number;
  watchlist_users: number;
}

export type AlertCondition = 'ABOVE' | 'BELOW';
export type AlertFrequency = 'ONE_TIME' | 'REPEAT';

export interface PriceAlert {
  id: string;
  coinId: string;
  symbol: string;
  name: string;
  targetPrice: number;
  currency?: CurrencyCode;
  condition: AlertCondition;
  frequency: AlertFrequency;
  isActive: boolean;
  triggeredCount: number;
  lastTriggeredAt?: string;
  createdAt: string;
}

export interface TriggeredNotification {
  id: string;
  alertId: string;
  coinId: string;
  symbol: string;
  message: string;
  priceAtTrigger: number;
  targetPrice: number;
  currency?: CurrencyCode;
  condition: AlertCondition;
  isRead: boolean;
  createdAt: string;
}

export interface PortfolioHistoryPoint {
  timestamp: number;
  label: string;
  value: number;
}

export interface PortfolioAsset {
  id: string;
  coinId: string;
  symbol: string;
  name: string;
  quantity: number;
  averageBuyPrice: number;
  addedAt: string;
}

export interface PortfolioActivity {
  id: string;
  type: 'BUY' | 'RECEIVE' | 'SELL' | 'ALERT';
  coinId: string;
  symbol: string;
  amount: number;
  priceUsd: number;
  timestamp: string;
}

export interface SolanaWalletRecord {
  id: string;
  label: string;
  address: string;
  provider: 'Phantom' | 'Solflare' | 'Backpack' | 'WatchOnly';
  network: 'mainnet-beta';
  connectedAt: string;
}

export interface SolanaTokenHolding {
  mint: string;
  coinId?: string;
  symbol: string;
  name: string;
  image?: string;
  amount: number;
  decimals: number;
  priceUsd: number;
  priceEur?: number;
  priceBtc?: number;
  valueUsd: number;
  valueEur?: number;
  valueBtc?: number;
  change1h: number | null;
  change24h: number | null;
  isNativeSol?: boolean;
}

export interface SolanaTxRecord {
  signature: string;
  slot: number;
  blockTime: number | null;
  status: 'confirmed' | 'failed';
  memo?: string | null;
}

export interface SolanaWalletPortfolio {
  address: string;
  network: 'mainnet-beta';
  solBalance: number;
  totalValueUsd: number;
  totalValueEur?: number;
  totalValueBtc?: number;
  holdings: SolanaTokenHolding[];
  recentTransactions?: SolanaTxRecord[];
  slot: number;
  fetchedAt: string;
  rpcSource: string;
}

export interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  defaultCurrency: CurrencyCode;
  defaultLanguage: string;
  xHandle: string;
  githubUrl: string;
  superteamUrl: string;
  bio: string;
  avatarUrl: string;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  isAuthenticated: boolean;
  createdAt: string;
}

export interface LivePriceTick {
  coinId: string;
  symbol: string;
  priceUsd: number;
  priceEur?: number;
  priceBtc?: number;
  change24hPct: number;
  updatedAt: number;
}

export type WsServerEvent =
  | {
      type: 'connected';
      clientId: string;
      serverTime: number;
    }
  | {
      type: 'market:ticks';
      ticks: Record<string, LivePriceTick>;
      source: string;
      timestamp: number;
      solanaSlot?: number;
    }
  | {
      type: 'alert:triggered';
      notification: TriggeredNotification;
      alert: PriceAlert;
    };

export interface AdminAuthStatus {
  configuredViaEnv: boolean;
  claimed: boolean;
  authenticated: boolean;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  fullName: string;
  isDemo: boolean;
  watchlistCount: number;
  alertsCount: number;
  walletsCount: number;
  portfolioCount: number;
  createdAt: string;
}

export interface AdminOverview {
  cache: {
    entryCount: number;
    activeEntries: number;
    tier: string;
    hasApiKey: boolean;
  };
  websocket: {
    connectedClients: number;
    lastBroadcastAt: string | null;
  };
  stats: {
    totalUsers: number;
    totalAlerts: number;
    totalWallets: number;
    hasSolanaRpcOverride: boolean;
  };
  users: AdminUserSummary[];
}

