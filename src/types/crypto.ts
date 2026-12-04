export type AppTab =
  | 'dashboard'
  | 'markets'
  | 'analytics'
  | 'trending'
  | 'insights'
  | 'portfolio'
  | 'watchlist'
  | 'solana'
  | 'reports'
  | 'settings';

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
  source: 'coingecko-live' | 'coingecko-cached' | 'coinpaprika-live' | 'snapshot-fallback';
}

export interface CoinHistoryPoint {
  timestamp: number;
  dateLabel: string;
  price: number;
  volume: number;
  marketCap?: number;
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
    totalReports: number;
    hasSolanaRpcOverride: boolean;
  };
  services: ServiceHealthStatus[];
  apiLogs: ApiLogRecord[];
  recentReports: AiMarketReport[];
  users: AdminUserSummary[];
}

export interface MarketCategory {
  id: string;
  name: string;
  marketCap: number;
  marketCapChange24h: number;
  volume24h: number;
  topCoins: string[];
  updatedAt: string;
}

export interface SolanaPool {
  address: string;
  name: string;
  dex: string;
  baseTokenSymbol: string;
  baseTokenName: string;
  baseTokenMint: string;
  quoteTokenSymbol: string;
  priceUsd: number;
  priceChange5mPct: number;
  priceChange1hPct: number;
  priceChange6hPct: number;
  priceChange24hPct: number;
  volume24hUsd: number;
  liquidityUsd: number;
  fdvUsd: number | null;
  txns24h: {
    buys: number;
    sells: number;
  };
  poolCreatedAt: string | null;
}

export interface PoolOhlcvPoint {
  timestamp: number;
  dateLabel: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface AiReportTrendItem {
  heading: string;
  detail: string;
  bias: 'Bullish' | 'Bearish' | 'Neutral' | string;
}

export interface AiReportStructuredContent {
  executiveAnalysis: string;
  solanaAnalysis: string;
  keyTrends: AiReportTrendItem[];
  riskFactors: string[];
  outlook: string;
}

export interface AiMarketReport {
  id: string;
  userUid: string | null;
  title: string;
  period: '24h' | '7d' | '30d';
  focus: 'global' | 'solana' | 'trending' | 'watchlist';
  reportDate?: string | null;
  marketRegime: string;
  summary: string;
  content: string;
  metricsJson: string;
  createdAt: string;
}

export interface ApiLogRecord {
  id: number;
  service: string;
  endpoint: string;
  status: 'ok' | 'cached' | 'error';
  statusCode: number | null;
  latencyMs: number;
  errorMessage: string | null;
  createdAt: string;
}

export interface ServiceHealthStatus {
  name: string;
  status: 'operational' | 'degraded' | 'unconfigured';
  latencyMs: number | null;
  detail: string;
}

export interface TokenSurvivalItem {
  poolAddress: string;
  name: string;
  dex: string;
  baseTokenSymbol: string;
  baseTokenMint: string;
  priceUsd: number;
  initialLiquidityUsd: number;
  latestLiquidityUsd: number;
  liquidityRetentionPct: number | null;
  latestVolume24hUsd: number;
  buys24h: number;
  sells24h: number;
  fdvUsd: number | null;
  ageDays: number;
  cohort: 'new_launch' | 'day_7_cohort' | 'day_30_plus';
  survivalStatus: 'healthy_liquidity' | 'thin_liquidity' | 'illiquid';
  poolCreatedAt: string;
  firstSeenAt: string;
  lastCheckedAt: string;
}

export interface TokenSurvivalSummary {
  totalTracked: number;
  newLaunchCount: number;
  day7CohortTotal: number;
  day7Survivors: number;
  day7SurvivalRatePct: number;
  day30CohortTotal: number;
  day30Survivors: number;
  day30SurvivalRatePct: number;
  liquidityThresholdUsd: number;
  volumeThresholdUsd: number;
  tokens: TokenSurvivalItem[];
  source: string;
  updatedAt: string;
}

export interface SolanaNarrativeItem {
  id: string;
  name: string;
  description: string;
  tokenCount: number;
  marketCapUsd: number;
  volume24hUsd: number;
  sharePct: number;
  weeklyReturnPct: number;
  dailyReturnPct: number;
  weeklyShareDeltaBps: number;
  turnoverPct: number;
  rotationSignal: 'Gaining Share' | 'Losing Share' | 'Stable';
  topTokens: Array<{
    id: string;
    symbol: string;
    name: string;
    image: string;
    priceUsd: number;
    change7dPct: number;
    marketCap: number;
  }>;
}

export interface SolanaNarrativesResponse {
  totalSolanaEcosystemCapUsd: number;
  totalSolanaVolume24hUsd: number;
  leaderNarrative: string;
  laggardNarrative: string;
  narratives: SolanaNarrativeItem[];
  source: string;
  updatedAt: string;
}

export interface SolanaVitalityCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  metric: string;
  detail: string;
}

export interface SolanaTokenVitalityReport {
  mint: string;
  symbol: string;
  name: string;
  primaryPoolAddress: string;
  primaryDex: string;
  priceUsd: number;
  priceChange1hPct: number;
  priceChange24hPct: number;
  vitalityStatus: 'Alive & Active' | 'Thinning / Watch' | 'Dormant / Illiquid';
  lifecycleStage: 'Newborn (<24h)' | 'Discovery (1–7d)' | 'Survival Window (7–30d)' | 'Established (30d+)';
  ageDays: number;
  poolCreatedAt: string | null;
  totalLiquidityUsd: number;
  initialLiquidityUsd: number | null;
  liquidityRetentionPct: number | null;
  totalVolume24hUsd: number;
  turnoverRatio: number;
  fdvUsd: number | null;
  liquidityToFdvPct: number | null;
  poolCount: number;
  buys24h: number;
  sells24h: number;
  buyPressurePct: number | null;
  onChain: {
    verifiedMint: boolean;
    decimals: number | null;
    totalSupply: number | null;
    mintAuthorityActive: boolean | null;
    freezeAuthorityActive: boolean | null;
    top10ConcentrationPct: number | null;
    top1HolderPct: number | null;
    lastTxAt: string | null;
    minutesSinceLastTx: number | null;
    recentTxSampleCount: number;
    rpcSource: string;
  };
  pools: SolanaPool[];
  checks: SolanaVitalityCheck[];
  checkedAt: string;
}
