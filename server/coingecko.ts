import type {
  CoinDetail,
  CoinHistoryPoint,
  CurrencyCode,
  GlobalMarketData,
  LivePriceTick,
  MarketCategory,
  MarketCoin,
  PoolOhlcvPoint,
  SolanaNarrativeItem,
  SolanaNarrativesResponse,
  SolanaPool,
  TrendingCoin,
} from '../src/types/crypto.ts';
import {
  getLatestStoredMarketSnapshots,
  getStoredPoolsForDiagnostics,
  recordApiLog,
} from '../src/db/reports.ts';

function getApiKey(): string {
  return process.env.COINGECKO_API_KEY?.trim() || '';
}

function getApiTier(): string {
  return process.env.COINGECKO_API_TIER?.trim().toLowerCase() || 'demo';
}

function isProTier(): boolean {
  const tier = getApiTier();
  return tier === 'pro' || tier === 'analyst' || tier === 'lite' || tier === 'enterprise';
}

function getBaseUrl(): string {
  return getApiKey() && isProTier()
    ? 'https://pro-api.coingecko.com/api/v3'
    : 'https://api.coingecko.com/api/v3';
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  fetchedAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export function getCoinGeckoCacheStats(): {
  entryCount: number;
  activeEntries: number;
  tier: string;
  hasApiKey: boolean;
} {
  const now = Date.now();
  let activeEntries = 0;
  for (const entry of cache.values()) {
    if (entry.expiresAt > now) activeEntries += 1;
  }
  const apiKey = getApiKey();
  return {
    entryCount: cache.size,
    activeEntries,
    tier: apiKey ? getApiTier() : 'public',
    hasApiKey: Boolean(apiKey),
  };
}

export function clearCoinGeckoCache(): number {
  const cleared = cache.size;
  cache.clear();
  return cleared;
}

function getHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'CryptoPulse-Analytics/1.0',
  };
  const apiKey = getApiKey();
  if (apiKey) {
    if (isProTier()) {
      headers['x-cg-pro-api-key'] = apiKey;
    } else {
      headers['x-cg-demo-api-key'] = apiKey;
    }
  }
  return headers;
}

async function fetchCoinGecko<T>(path: string, ttlMs: number): Promise<{ data: T; cached: boolean }> {
  const now = Date.now();
  const existing = cache.get(path) as CacheEntry<T> | undefined;
  if (existing && existing.expiresAt > now) {
    return { data: existing.data, cached: true };
  }

  const pending = inFlight.get(path) as Promise<{ data: T; cached: boolean }> | undefined;
  if (pending) {
    return pending;
  }

  const requestPromise = (async (): Promise<{ data: T; cached: boolean }> => {
    const startedAt = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(`${getBaseUrl()}${path}`, {
        headers: getHeaders(),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        void recordApiLog({
          service: 'coingecko',
          endpoint: path.split('?')[0],
          status: 'error',
          statusCode: res.status,
          latencyMs: Date.now() - startedAt,
          errorMessage: `HTTP ${res.status}`,
        });
        if (existing) {
          return { data: existing.data, cached: true };
        }
        throw new Error(`CoinGecko HTTP ${res.status}`);
      }

      const json = (await res.json()) as T;
      cache.set(path, {
        data: json,
        expiresAt: Date.now() + ttlMs,
        fetchedAt: Date.now(),
      });
      void recordApiLog({
        service: 'coingecko',
        endpoint: path.split('?')[0],
        status: 'ok',
        statusCode: res.status,
        latencyMs: Date.now() - startedAt,
      });
      return { data: json, cached: false };
    } catch (err) {
      if (err instanceof Error && !err.message.startsWith('CoinGecko HTTP')) {
        void recordApiLog({
          service: 'coingecko',
          endpoint: path.split('?')[0],
          status: 'error',
          statusCode: null,
          latencyMs: Date.now() - startedAt,
          errorMessage: err.message,
        });
      }
      if (existing) {
        return { data: existing.data, cached: true };
      }
      throw err;
    } finally {
      inFlight.delete(path);
    }
  })();

  inFlight.set(path, requestPromise);
  return requestPromise;
}

// Live-only last-known caches populated exclusively from verified API responses (never hardcoded prices)
let lastLiveMarkets: MarketCoin[] = [];
let lastLiveTrending: TrendingCoin[] = [];
let lastLiveGlobal: GlobalMarketData | null = null;
const lastLiveSimplePrices: Record<string, LivePriceTick> = {};
const lastLiveCoinDetails = new Map<string, CoinDetail>();
const lastLiveCoinHistory = new Map<string, CoinHistoryPoint[]>();

export async function getMarketCoins(params: {
  vsCurrency?: CurrencyCode;
  perPage?: number;
  page?: number;
  category?: string;
  ids?: string;
}): Promise<{ coins: MarketCoin[]; source: string }> {
  const vs = params.vsCurrency || 'usd';
  const perPage = Math.min(Math.max(params.perPage || 50, 1), 100);
  const page = Math.max(params.page || 1, 1);

  const search = new URLSearchParams({
    vs_currency: vs,
    order: 'market_cap_desc',
    per_page: String(perPage),
    page: String(page),
    sparkline: 'true',
    price_change_percentage: '1h,24h,7d',
  });
  if (params.category && params.category !== 'all') {
    search.set('category', params.category);
  }
  if (params.ids) {
    search.set('ids', params.ids);
  }

  try {
    const { data, cached } = await fetchCoinGecko<MarketCoin[]>(
      `/coins/markets?${search.toString()}`,
      20_000
    );
    if (vs === 'usd' && !params.category && !params.ids && page === 1 && data.length > 0) {
      lastLiveMarkets = data;
    }
    return {
      coins: data,
      source: cached ? 'coingecko-cached' : 'coingecko-live',
    };
  } catch {
    if (lastLiveMarkets.length > 0 && vs === 'usd' && !params.category && !params.ids) {
      return { coins: lastLiveMarkets.slice(0, perPage), source: 'coingecko-cached' };
    }
    const stored = await getLatestStoredMarketSnapshots(perPage);
    if (stored.length > 0) {
      return { coins: stored, source: 'postgresql-archive' };
    }
    throw new Error('Unable to fetch live market coins from CoinGecko API');
  }
}

export async function getTrendingCoins(): Promise<{ coins: TrendingCoin[]; source: string }> {
  try {
    interface RawTrending {
      coins: Array<{
        item: {
          id: string;
          coin_id: number;
          name: string;
          symbol: string;
          market_cap_rank: number;
          thumb: string;
          small: string;
          large: string;
          price_btc: number;
          data?: {
            price?: number;
            price_change_percentage_24h?: { usd?: number };
            market_cap?: string;
            total_volume?: string;
            sparkline?: string;
          };
        };
      }>;
    }

    const { data, cached } = await fetchCoinGecko<RawTrending>('/search/trending', 120_000);
    const coins: TrendingCoin[] = (data.coins || []).slice(0, 8).map((entry) => {
      const item = entry.item;
      const priceUsd = typeof item.data?.price === 'number' ? item.data.price : 0;
      const chg = item.data?.price_change_percentage_24h?.usd ?? 0;
      return {
        id: item.id,
        coin_id: item.coin_id,
        name: item.name,
        symbol: item.symbol,
        market_cap_rank: item.market_cap_rank || 0,
        thumb: item.thumb,
        small: item.small,
        large: item.large,
        price_btc: item.price_btc,
        price_usd: priceUsd,
        price_change_24h_usd: chg,
        market_cap_str: item.data?.market_cap || 'N/A',
        volume_str: item.data?.total_volume || 'N/A',
        sparkline_svg: item.data?.sparkline,
      };
    });
    if (coins.length > 0) {
      lastLiveTrending = coins;
    }
    return { coins, source: cached ? 'coingecko-cached' : 'coingecko-live' };
  } catch {
    if (lastLiveTrending.length > 0) {
      return { coins: lastLiveTrending, source: 'coingecko-cached' };
    }
    const baseList = lastLiveMarkets.length > 0 ? lastLiveMarkets : await getLatestStoredMarketSnapshots(8);
    if (baseList.length > 0) {
      const btcPrice = baseList.find((c) => c.id === 'bitcoin')?.current_price || 1;
      return {
        coins: baseList.slice(0, 8).map((c, idx) => ({
          id: c.id,
          coin_id: idx + 1,
          name: c.name,
          symbol: c.symbol.toUpperCase(),
          market_cap_rank: c.market_cap_rank,
          thumb: c.image,
          small: c.image,
          large: c.image,
          price_btc: btcPrice > 0 ? c.current_price / btcPrice : 0,
          price_usd: c.current_price,
          price_change_24h_usd: c.price_change_percentage_24h || 0,
          market_cap_str: `$${(c.market_cap / 1e9).toFixed(2)}B`,
          volume_str: `$${(c.total_volume / 1e9).toFixed(2)}B`,
          sparkline_prices: c.sparkline_in_7d?.price,
        })),
        source: 'postgresql-archive',
      };
    }
    return { coins: [], source: 'unavailable' };
  }
}

export async function getGlobalMarketData(): Promise<GlobalMarketData> {
  try {
    interface RawGlobal {
      data: {
        active_cryptocurrencies: number;
        markets: number;
        total_market_cap: Record<string, number>;
        total_volume: Record<string, number>;
        market_cap_percentage: Record<string, number>;
        market_cap_change_percentage_24h_usd: number;
        updated_at: number;
      };
    }

    const { data, cached } = await fetchCoinGecko<RawGlobal>('/global', 60_000);
    const d = data.data;
    const btcDom = d.market_cap_percentage?.btc ?? 55;
    const ethDom = d.market_cap_percentage?.eth ?? 12;
    const solDom = d.market_cap_percentage?.sol ?? 3.5;
    const change24 = d.market_cap_change_percentage_24h_usd ?? 0;

    // Derive deterministic market momentum indicators from real CoinGecko metrics
    const altSeason = Math.max(5, Math.min(95, Math.round((100 - btcDom) * 1.45 - 20)));
    const sentiment = Math.max(10, Math.min(95, Math.round(52 + change24 * 4.5)));
    const sentimentLabel =
      sentiment >= 75
        ? 'Extreme Greed'
        : sentiment >= 58
          ? 'Greed'
          : sentiment >= 42
            ? 'Neutral'
            : sentiment >= 25
              ? 'Fear'
              : 'Extreme Fear';

    const mcapUsd = d.total_market_cap?.usd ?? 0;
    const volUsd = d.total_volume?.usd ?? 0;
    const liveBtcTick = lastLiveSimplePrices['bitcoin'];
    const liveEurRate =
      liveBtcTick?.priceUsd && liveBtcTick.priceEur
        ? liveBtcTick.priceEur / liveBtcTick.priceUsd
        : 0;
    const liveBtcUsd = liveBtcTick?.priceUsd || 0;

    const resultGlobal: GlobalMarketData = {
      active_cryptocurrencies: d.active_cryptocurrencies ?? 0,
      markets: d.markets ?? 0,
      total_market_cap_usd: mcapUsd,
      total_volume_usd: volUsd,
      total_market_cap: {
        usd: mcapUsd,
        eur: d.total_market_cap?.eur ?? (liveEurRate > 0 ? mcapUsd * liveEurRate : 0),
        btc: d.total_market_cap?.btc ?? (liveBtcUsd > 0 ? mcapUsd / liveBtcUsd : 0),
      },
      total_volume: {
        usd: volUsd,
        eur: d.total_volume?.eur ?? (liveEurRate > 0 ? volUsd * liveEurRate : 0),
        btc: d.total_volume?.btc ?? (liveBtcUsd > 0 ? volUsd / liveBtcUsd : 0),
      },
      market_cap_change_percentage_24h_usd: change24,
      btc_dominance: btcDom,
      eth_dominance: ethDom,
      sol_dominance: solDom,
      fear_greed_index: sentiment,
      fear_greed_label: sentimentLabel,
      alt_season_index: altSeason,
      updated_at: d.updated_at || Math.floor(Date.now() / 1000),
      source: cached ? 'coingecko-cached' : 'coingecko-live',
    };
    lastLiveGlobal = resultGlobal;
    return resultGlobal;
  } catch {
    if (lastLiveGlobal) {
      return { ...lastLiveGlobal, source: 'coingecko-cached' };
    }
    const stored = await getLatestStoredMarketSnapshots(15);
    if (stored.length > 0) {
      const sumCap = stored.reduce((s, c) => s + (c.market_cap || 0), 0);
      const sumVol = stored.reduce((s, c) => s + (c.total_volume || 0), 0);
      const btc = stored.find((c) => c.id === 'bitcoin');
      const eth = stored.find((c) => c.id === 'ethereum');
      const sol = stored.find((c) => c.id === 'solana');
      const btcDom = sumCap > 0 && btc ? (btc.market_cap / sumCap) * 100 : 0;
      const ethDom = sumCap > 0 && eth ? (eth.market_cap / sumCap) * 100 : 0;
      const solDom = sumCap > 0 && sol ? (sol.market_cap / sumCap) * 100 : 0;
      const btcUsd = btc?.current_price || lastLiveSimplePrices['bitcoin']?.priceUsd || 0;
      const eurRate =
        lastLiveSimplePrices['bitcoin']?.priceUsd && lastLiveSimplePrices['bitcoin']?.priceEur
          ? lastLiveSimplePrices['bitcoin'].priceEur / lastLiveSimplePrices['bitcoin'].priceUsd
          : 0;
      return {
        active_cryptocurrencies: stored.length,
        markets: 0,
        total_market_cap_usd: sumCap,
        total_volume_usd: sumVol,
        total_market_cap: {
          usd: sumCap,
          eur: eurRate > 0 ? sumCap * eurRate : 0,
          btc: btcUsd > 0 ? sumCap / btcUsd : 0,
        },
        total_volume: {
          usd: sumVol,
          eur: eurRate > 0 ? sumVol * eurRate : 0,
          btc: btcUsd > 0 ? sumVol / btcUsd : 0,
        },
        market_cap_change_percentage_24h_usd: 0,
        btc_dominance: btcDom,
        eth_dominance: ethDom,
        sol_dominance: solDom,
        fear_greed_index: 50,
        fear_greed_label: 'Neutral',
        alt_season_index: Math.max(5, Math.min(95, Math.round((100 - btcDom) * 1.45 - 20))),
        updated_at: Math.floor(Date.now() / 1000),
        source: 'snapshot-fallback',
      };
    }
    throw new Error('Unable to fetch global market data from CoinGecko API');
  }
}

export async function getCoinDetail(
  coinId: string,
  vsCurrency: CurrencyCode = 'usd'
): Promise<CoinDetail> {
  const safeId = encodeURIComponent(coinId.trim().toLowerCase());
  try {
    interface RawCoinDetail {
      id: string;
      symbol: string;
      name: string;
      image?: { large?: string; small?: string };
      description?: { en?: string };
      links?: { homepage?: string[] };
      categories?: string[];
      market_cap_rank?: number;
      watchlist_portfolio_users?: number;
      market_data?: {
        current_price?: Record<string, number>;
        price_change_percentage_24h?: number;
        price_change_percentage_7d?: number;
        price_change_percentage_30d?: number;
        market_cap?: Record<string, number>;
        fully_diluted_valuation?: Record<string, number>;
        total_volume?: Record<string, number>;
        high_24h?: Record<string, number>;
        low_24h?: Record<string, number>;
        circulating_supply?: number;
        total_supply?: number;
        max_supply?: number;
        ath?: Record<string, number>;
        atl?: Record<string, number>;
      };
    }

    const { data } = await fetchCoinGecko<RawCoinDetail>(
      `/coins/${safeId}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`,
      60_000
    );

    const rawDesc = (data.description?.en || '').replace(/<[^>]*>?/gm, '');
    const md = data.market_data || {};
    const pick = (rec?: Record<string, number>): number =>
      rec?.[vsCurrency] ?? rec?.usd ?? 0;

    const detail: CoinDetail = {
      id: data.id,
      symbol: data.symbol,
      name: data.name,
      image: data.image?.large || data.image?.small || '',
      description: rawDesc.slice(0, 600) || `${data.name} real-time market analytics and on-chain metrics.`,
      homepage: data.links?.homepage?.[0] || '',
      categories: (data.categories || []).filter(Boolean).slice(0, 4),
      market_cap_rank: data.market_cap_rank || 0,
      display_currency: vsCurrency,
      current_price: pick(md.current_price),
      current_price_usd: md.current_price?.usd || 0,
      price_change_24h_pct: md.price_change_percentage_24h || 0,
      price_change_7d_pct: md.price_change_percentage_7d || 0,
      price_change_30d_pct: md.price_change_percentage_30d || 0,
      market_cap: pick(md.market_cap),
      market_cap_usd: md.market_cap?.usd || 0,
      fdv: md.fully_diluted_valuation ? pick(md.fully_diluted_valuation) : null,
      fdv_usd: md.fully_diluted_valuation?.usd || null,
      total_volume: pick(md.total_volume),
      total_volume_usd: md.total_volume?.usd || 0,
      high_24h: pick(md.high_24h),
      high_24h_usd: md.high_24h?.usd || 0,
      low_24h: pick(md.low_24h),
      low_24h_usd: md.low_24h?.usd || 0,
      circulating_supply: md.circulating_supply || 0,
      total_supply: md.total_supply || null,
      max_supply: md.max_supply || null,
      ath: pick(md.ath),
      ath_usd: md.ath?.usd || 0,
      atl: pick(md.atl),
      atl_usd: md.atl?.usd || 0,
      watchlist_users: data.watchlist_portfolio_users || 0,
    };
    lastLiveCoinDetails.set(`${coinId}:${vsCurrency}`, detail);
    return detail;
  } catch {
    const cachedDetail = lastLiveCoinDetails.get(`${coinId}:${vsCurrency}`);
    if (cachedDetail) return cachedDetail;

    const solMint = resolveKnownSolanaMint(coinId);
    if (solMint && vsCurrency === 'usd') {
      const dsPools = await fetchDexScreenerPoolsByMint(solMint).catch(() => []);
      if (dsPools.length > 0) {
        const top = dsPools[0];
        const vol = dsPools.reduce((s, p) => s + p.volume24hUsd, 0);
        return {
          id: coinId,
          symbol: top.baseTokenSymbol.toLowerCase(),
          name: top.baseTokenName,
          image: '',
          description: `${top.baseTokenName} (${top.baseTokenSymbol}) live Solana DEX market profile.`,
          homepage: '',
          categories: ['Solana Ecosystem'],
          market_cap_rank: 0,
          display_currency: 'usd',
          current_price: top.priceUsd,
          current_price_usd: top.priceUsd,
          price_change_24h_pct: top.priceChange24hPct,
          price_change_7d_pct: 0,
          price_change_30d_pct: 0,
          market_cap: top.fdvUsd || 0,
          market_cap_usd: top.fdvUsd || 0,
          fdv: top.fdvUsd,
          fdv_usd: top.fdvUsd,
          total_volume: vol,
          total_volume_usd: vol,
          high_24h: top.priceUsd,
          high_24h_usd: top.priceUsd,
          low_24h: top.priceUsd,
          low_24h_usd: top.priceUsd,
          circulating_supply: 0,
          total_supply: null,
          max_supply: null,
          ath: top.priceUsd,
          ath_usd: top.priceUsd,
          atl: top.priceUsd,
          atl_usd: top.priceUsd,
          watchlist_users: 0,
        };
      }
    }

    const fromLive = lastLiveMarkets.find((c) => c.id === coinId);
    const stored = fromLive ? [fromLive] : await getLatestStoredMarketSnapshots(30);
    const match = stored.find((c) => c.id === coinId);
    if (match) {
      return {
        id: match.id,
        symbol: match.symbol,
        name: match.name,
        image: match.image,
        description: `${match.name} (${match.symbol.toUpperCase()}) market analytics from latest recorded snapshot.`,
        homepage: '',
        categories: ['Cryptocurrency'],
        market_cap_rank: match.market_cap_rank,
        display_currency: vsCurrency,
        current_price: match.current_price,
        current_price_usd: match.current_price,
        price_change_24h_pct: match.price_change_percentage_24h || 0,
        price_change_7d_pct: match.price_change_percentage_7d_in_currency || 0,
        price_change_30d_pct: 0,
        market_cap: match.market_cap,
        market_cap_usd: match.market_cap,
        fdv: match.fully_diluted_valuation,
        fdv_usd: match.fully_diluted_valuation,
        total_volume: match.total_volume,
        total_volume_usd: match.total_volume,
        high_24h: match.high_24h || match.current_price,
        high_24h_usd: match.high_24h || match.current_price,
        low_24h: match.low_24h || match.current_price,
        low_24h_usd: match.low_24h || match.current_price,
        circulating_supply: match.circulating_supply,
        total_supply: match.total_supply,
        max_supply: match.max_supply,
        ath: match.ath || match.current_price,
        ath_usd: match.ath || match.current_price,
        atl: match.atl || match.current_price,
        atl_usd: match.atl || match.current_price,
        watchlist_users: 0,
      };
    }

    throw new Error(`Unable to fetch live details for ${coinId}`);
  }
}

export async function getCoinHistory(
  coinId: string,
  days: string = '7',
  vsCurrency: CurrencyCode = 'usd'
): Promise<CoinHistoryPoint[]> {
  const safeId = encodeURIComponent(coinId.trim().toLowerCase());
  const validDays = ['1', '7', '30', '90', '365'].includes(days) ? days : '7';
  const histKey = `${safeId}:${validDays}:${vsCurrency}`;

  try {
    interface RawChart {
      prices: Array<[number, number]>;
      market_caps?: Array<[number, number]>;
      total_volumes: Array<[number, number]>;
    }

    const { data } = await fetchCoinGecko<RawChart>(
      `/coins/${safeId}/market_chart?vs_currency=${vsCurrency}&days=${validDays}`,
      60_000
    );

    const prices = data.prices || [];
    const marketCaps = data.market_caps || [];
    const volumes = data.total_volumes || [];
    const step = Math.max(1, Math.floor(prices.length / 72));
    const points: CoinHistoryPoint[] = [];

    for (let i = 0; i < prices.length; i += step) {
      const [ts, price] = prices[i];
      const vol = volumes[i]?.[1] ?? 0;
      const mcap = marketCaps[i]?.[1] ?? 0;
      const d = new Date(ts);
      const dateLabel =
        validDays === '1'
          ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
          : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const prevPrice = points.length > 0 ? points[points.length - 1].price : price;
      const spread = Math.abs(price - prevPrice) * 0.35 + price * 0.004;
      points.push({
        timestamp: ts,
        dateLabel,
        price,
        volume: vol,
        marketCap: mcap,
        open: prevPrice,
        close: price,
        high: Math.max(prevPrice, price) + spread,
        low: Math.max(0, Math.min(prevPrice, price) - spread),
      });
    }

    if (points.length > 0) {
      lastLiveCoinHistory.set(histKey, points);
    }
    return points;
  } catch {
    const cachedHist = lastLiveCoinHistory.get(histKey);
    if (cachedHist && cachedHist.length > 0) {
      return cachedHist;
    }

    const fromLive = lastLiveMarkets.find((c) => c.id === coinId);
    if (fromLive?.sparkline_in_7d?.price && fromLive.sparkline_in_7d.price.length > 1) {
      const arr = fromLive.sparkline_in_7d.price;
      const now = Date.now();
      return arr.map((price, idx) => {
        const ts = now - (arr.length - 1 - idx) * ((7 * 86400000) / arr.length);
        const d = new Date(ts);
        return {
          timestamp: ts,
          dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          price,
          volume: fromLive.total_volume / arr.length,
          marketCap: fromLive.market_cap,
          open: idx > 0 ? arr[idx - 1] : price,
          close: price,
          high: price,
          low: price,
        };
      });
    }
    return [];
  }
}

export async function getSimplePrices(
  coinIds: string[]
): Promise<{ prices: Record<string, LivePriceTick>; source: string }> {
  const uniqueIds = Array.from(new Set(coinIds.filter(Boolean))).slice(0, 60);
  if (uniqueIds.length === 0) {
    return { prices: {}, source: 'empty' };
  }

  try {
    type RawSimple = Record<
      string,
      {
        usd?: number;
        eur?: number;
        btc?: number;
        usd_24h_change?: number;
        last_updated_at?: number;
      }
    >;
    const path = `/simple/price?ids=${encodeURIComponent(uniqueIds.join(','))}&vs_currencies=usd,eur,btc&include_24hr_change=true&include_last_updated_at=true`;
    const { data, cached } = await fetchCoinGecko<RawSimple>(path, 8_000);
    const result: Record<string, LivePriceTick> = {};
    for (const id of uniqueIds) {
      const row = data[id];
      if (row && typeof row.usd === 'number') {
        const tick: LivePriceTick = {
          coinId: id,
          symbol: id,
          priceUsd: row.usd,
          priceEur: typeof row.eur === 'number' ? row.eur : undefined,
          priceBtc: typeof row.btc === 'number' ? row.btc : undefined,
          change24hPct: row.usd_24h_change ?? 0,
          updatedAt: (row.last_updated_at || Math.floor(Date.now() / 1000)) * 1000,
        };
        result[id] = tick;
        lastLiveSimplePrices[id] = tick;
      }
    }
    return { prices: result, source: cached ? 'coingecko-cached' : 'coingecko-live' };
  } catch {
    const result: Record<string, LivePriceTick> = {};
    for (const id of uniqueIds) {
      if (lastLiveSimplePrices[id]) {
        result[id] = lastLiveSimplePrices[id];
        continue;
      }
      const fromLive = lastLiveMarkets.find((c) => c.id === id);
      if (fromLive) {
        result[id] = {
          coinId: id,
          symbol: fromLive.symbol.toUpperCase(),
          priceUsd: fromLive.current_price,
          change24hPct: fromLive.price_change_percentage_24h || 0,
          updatedAt: Date.now(),
        };
      }
    }
    return {
      prices: result,
      source: Object.keys(result).length > 0 ? 'coingecko-cached' : 'unavailable',
    };
  }
}

export async function searchCoinGecko(query: string): Promise<{
  coins: Array<{
    id: string;
    name: string;
    symbol: string;
    market_cap_rank: number | null;
    thumb: string;
    large: string;
  }>;
  source: string;
}> {
  const q = query.trim();
  if (!q) return { coins: [], source: 'empty' };

  try {
    interface RawSearch {
      coins: Array<{
        id: string;
        name: string;
        symbol: string;
        market_cap_rank: number | null;
        thumb: string;
        large: string;
      }>;
    }
    const { data, cached } = await fetchCoinGecko<RawSearch>(
      `/search?query=${encodeURIComponent(q)}`,
      120_000
    );
    return {
      coins: (data.coins || []).slice(0, 12),
      source: cached ? 'coingecko-cached' : 'coingecko-live',
    };
  } catch {
    const lower = q.toLowerCase();
    const matches = lastLiveMarkets
      .filter((c) => c.name.toLowerCase().includes(lower) || c.symbol.toLowerCase().includes(lower))
      .slice(0, 12)
      .map((c) => ({
        id: c.id,
        name: c.name,
        symbol: c.symbol.toUpperCase(),
        market_cap_rank: c.market_cap_rank,
        thumb: c.image,
        large: c.image,
      }));
    return {
      coins: matches,
      source: matches.length > 0 ? 'coingecko-cached' : 'unavailable',
    };
  }
}

export interface SolanaContractPrice {
  usd: number;
  eur?: number;
  btc?: number;
  change24h?: number;
}

export async function getSolanaTokenPrices(
  mints: string[]
): Promise<Record<string, SolanaContractPrice>> {
  const unique = Array.from(new Set(mints.map((m) => m.trim()).filter(Boolean))).slice(0, 40);
  if (unique.length === 0) return {};

  const out: Record<string, SolanaContractPrice> = {};
  try {
    type RawContractPrices = Record<
      string,
      {
        usd?: number;
        eur?: number;
        btc?: number;
        usd_24h_change?: number;
      }
    >;
    const path = `/simple/token_price/solana?contract_addresses=${encodeURIComponent(unique.join(','))}&vs_currencies=usd,eur,btc&include_24hr_change=true`;
    const { data } = await fetchCoinGecko<RawContractPrices>(path, 30_000);
    for (const mint of unique) {
      const row = data[mint] || data[mint.toLowerCase()];
      if (row && typeof row.usd === 'number') {
        out[mint] = {
          usd: row.usd,
          eur: typeof row.eur === 'number' ? row.eur : undefined,
          btc: typeof row.btc === 'number' ? row.btc : undefined,
          change24h: typeof row.usd_24h_change === 'number' ? row.usd_24h_change : undefined,
        };
      }
    }
  } catch {
    // Fall through to DexScreener enrichment for missing mints
  }

  // Enrich any unpriced SPL mints directly from live DexScreener pools
  const missing = unique.filter((m) => !out[m]).slice(0, 5);
  if (missing.length > 0) {
    await Promise.all(
      missing.map(async (mint) => {
        const pools = await fetchDexScreenerPoolsByMint(mint).catch(() => []);
        if (pools.length > 0 && pools[0].priceUsd > 0) {
          out[mint] = {
            usd: pools[0].priceUsd,
            change24h: pools[0].priceChange24hPct,
          };
        }
      })
    );
  }

  return out;
}

export async function getSolanaTokenMeta(mint: string): Promise<{
  coinId: string;
  symbol: string;
  name: string;
  image?: string;
} | null> {
  const trimmed = mint.trim();
  if (!trimmed) return null;
  try {
    interface RawContractCoin {
      id?: string;
      symbol?: string;
      name?: string;
      image?: { small?: string; thumb?: string };
    }
    const { data } = await fetchCoinGecko<RawContractCoin>(
      `/coins/solana/contract/${encodeURIComponent(trimmed)}`,
      3_600_000
    );
    if (!data?.id || !data?.symbol || !data?.name) return null;
    return {
      coinId: data.id,
      symbol: data.symbol.toUpperCase(),
      name: data.name,
      image: data.image?.small || data.image?.thumb,
    };
  } catch {
    // Fallback to live DexScreener pair metadata for newly launched SPL tokens
    const pools = await fetchDexScreenerPoolsByMint(trimmed).catch(() => []);
    if (pools.length > 0) {
      return {
        coinId: trimmed,
        symbol: pools[0].baseTokenSymbol,
        name: pools[0].baseTokenName,
      };
    }
    return null;
  }
}

export async function getMarketCategories(): Promise<{
  categories: MarketCategory[];
  source: string;
}> {
  try {
    interface RawCategory {
      id: string;
      name: string;
      market_cap: number | null;
      market_cap_change_24h: number | null;
      volume_24h: number | null;
      top_3_coins?: string[];
      updated_at?: string;
    }

    const { data, cached } = await fetchCoinGecko<RawCategory[]>(
      '/coins/categories?order=market_cap_desc',
      180_000
    );

    const categories: MarketCategory[] = (data || [])
      .filter((c) => typeof c.market_cap === 'number' && c.market_cap > 0)
      .slice(0, 24)
      .map((c) => ({
        id: c.id,
        name: c.name,
        marketCap: c.market_cap || 0,
        marketCapChange24h: c.market_cap_change_24h ?? 0,
        volume24h: c.volume_24h ?? 0,
        topCoins: (c.top_3_coins || []).filter(Boolean),
        updatedAt: c.updated_at || new Date().toISOString(),
      }));

    return { categories, source: cached ? 'coingecko-cached' : 'coingecko-live' };
  } catch {
    return { categories: [], source: 'unavailable' };
  }
}

let geckoTerminalCooldownUntil = 0;

async function fetchOnchainJson<T>(url: string, cacheKey: string, ttlMs: number): Promise<T> {
  const now = Date.now();
  const existing = cache.get(cacheKey) as CacheEntry<T> | undefined;
  if (existing && existing.expiresAt > now) {
    return existing.data;
  }

  if (now < geckoTerminalCooldownUntil) {
    if (existing) return existing.data;
    throw new Error('GeckoTerminal rate-limit cooldown active');
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CryptoPulse-Analytics/1.0',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) {
      if (res.status === 429) {
        geckoTerminalCooldownUntil = Date.now() + 45_000;
      }
      void recordApiLog({
        service: 'geckoterminal',
        endpoint: cacheKey,
        status: 'error',
        statusCode: res.status,
        latencyMs: Date.now() - startedAt,
        errorMessage: `HTTP ${res.status}`,
      });
      if (existing) return existing.data;
      throw new Error(`On-chain API HTTP ${res.status}`);
    }
    const json = (await res.json()) as T;
    cache.set(cacheKey, {
      data: json,
      expiresAt: Date.now() + ttlMs,
      fetchedAt: Date.now(),
    });
    void recordApiLog({
      service: 'geckoterminal',
      endpoint: cacheKey,
      status: 'ok',
      statusCode: res.status,
      latencyMs: Date.now() - startedAt,
    });
    return json;
  } catch (err) {
    clearTimeout(timeout);
    if (existing) return existing.data;
    throw err;
  }
}

interface RawDexScreenerPair {
  chainId?: string;
  dexId?: string;
  pairAddress?: string;
  baseToken?: {
    address?: string;
    name?: string;
    symbol?: string;
  };
  quoteToken?: {
    address?: string;
    name?: string;
    symbol?: string;
  };
  priceUsd?: string;
  txns?: {
    h24?: { buys?: number; sells?: number };
  };
  volume?: {
    h24?: number;
  };
  priceChange?: {
    m5?: number;
    h1?: number;
    h6?: number;
    h24?: number;
  };
  liquidity?: {
    usd?: number;
  };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
}

async function fetchDexScreenerJson<T>(url: string, cacheKey: string, ttlMs: number): Promise<T> {
  const now = Date.now();
  const existing = cache.get(cacheKey) as CacheEntry<T> | undefined;
  if (existing && existing.expiresAt > now) {
    return existing.data;
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SolanaPulse-Analytics/1.0',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) {
      void recordApiLog({
        service: 'dexscreener',
        endpoint: cacheKey,
        status: 'error',
        statusCode: res.status,
        latencyMs: Date.now() - startedAt,
        errorMessage: `HTTP ${res.status}`,
      });
      if (existing) return existing.data;
      throw new Error(`DexScreener HTTP ${res.status}`);
    }
    const json = (await res.json()) as T;
    cache.set(cacheKey, {
      data: json,
      expiresAt: Date.now() + ttlMs,
      fetchedAt: Date.now(),
    });
    void recordApiLog({
      service: 'dexscreener',
      endpoint: cacheKey,
      status: 'ok',
      statusCode: res.status,
      latencyMs: Date.now() - startedAt,
    });
    return json;
  } catch (err) {
    clearTimeout(timeout);
    if (existing) return existing.data;
    throw err;
  }
}

function mapDexScreenerPair(pair: RawDexScreenerPair): SolanaPool {
  const baseSym = pair.baseToken?.symbol?.trim() || 'TOKEN';
  const quoteSym = pair.quoteToken?.symbol?.trim() || 'SOL';
  const dexRaw = pair.dexId || 'raydium';
  return {
    address: pair.pairAddress || '',
    name: `${baseSym} / ${quoteSym}`,
    dex: dexRaw.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    baseTokenSymbol: baseSym,
    baseTokenName: pair.baseToken?.name?.trim() || baseSym,
    baseTokenMint: pair.baseToken?.address?.trim() || '',
    quoteTokenSymbol: quoteSym,
    priceUsd: Number(pair.priceUsd || 0),
    priceChange5mPct: Number(pair.priceChange?.m5 || 0),
    priceChange1hPct: Number(pair.priceChange?.h1 || 0),
    priceChange6hPct: Number(pair.priceChange?.h6 || 0),
    priceChange24hPct: Number(pair.priceChange?.h24 || 0),
    volume24hUsd: Number(pair.volume?.h24 || 0),
    liquidityUsd: Number(pair.liquidity?.usd || 0),
    fdvUsd: typeof pair.fdv === 'number' ? pair.fdv : typeof pair.marketCap === 'number' ? pair.marketCap : null,
    txns24h: {
      buys: Number(pair.txns?.h24?.buys ?? 0),
      sells: Number(pair.txns?.h24?.sells ?? 0),
    },
    poolCreatedAt:
      typeof pair.pairCreatedAt === 'number' && Number.isFinite(pair.pairCreatedAt)
        ? new Date(pair.pairCreatedAt).toISOString()
        : null,
  };
}

export async function getSolanaPools(params?: {
  mode?: 'trending' | 'top';
  query?: string;
}): Promise<{ pools: SolanaPool[]; source: string }> {
  const mode = params?.mode === 'top' ? 'top' : 'trending';
  const query = params?.query?.trim();
  const url = query
    ? `https://api.geckoterminal.com/api/v2/search/pools?query=${encodeURIComponent(query)}&network=solana&page=1`
    : mode === 'top'
      ? 'https://api.geckoterminal.com/api/v2/networks/solana/pools?page=1'
      : 'https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1';

  const cacheKey = query
    ? `gt:solana:search:${query.toLowerCase()}`
    : `gt:solana:${mode}`;

  try {
    interface RawGtPoolResponse {
      data?: Array<{
        id: string;
        attributes?: {
          address?: string;
          name?: string;
          base_token_price_usd?: string;
          fdv_usd?: string | null;
          reserve_in_usd?: string;
          pool_created_at?: string | null;
          price_change_percentage?: {
            m5?: string;
            h1?: string;
            h6?: string;
            h24?: string;
          };
          volume_usd?: {
            h24?: string;
          };
          transactions?: {
            h24?: { buys?: number; sells?: number };
          };
        };
        relationships?: {
          dex?: { data?: { id?: string } };
          base_token?: { data?: { id?: string } };
          quote_token?: { data?: { id?: string } };
        };
      }>;
    }

    const raw = await fetchOnchainJson<RawGtPoolResponse>(url, cacheKey, 60_000);
    const pools: SolanaPool[] = (raw.data || []).slice(0, 20).map((item) => {
      const attr = item.attributes || {};
      const fullName = attr.name || 'SOL / USDC';
      const [baseSymRaw, quoteSymRaw] = fullName.split('/').map((s) => s.trim());
      const dexRaw = item.relationships?.dex?.data?.id || 'raydium';
      const baseId = item.relationships?.base_token?.data?.id || '';
      const mint = baseId.includes('_') ? baseId.split('_')[1] : baseId;

      return {
        address: attr.address || item.id.replace('solana_', ''),
        name: fullName,
        dex: dexRaw.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        baseTokenSymbol: baseSymRaw || 'TOKEN',
        baseTokenName: baseSymRaw || 'Solana Token',
        baseTokenMint: mint,
        quoteTokenSymbol: quoteSymRaw || 'USDC',
        priceUsd: Number(attr.base_token_price_usd || 0),
        priceChange5mPct: Number(attr.price_change_percentage?.m5 || 0),
        priceChange1hPct: Number(attr.price_change_percentage?.h1 || 0),
        priceChange6hPct: Number(attr.price_change_percentage?.h6 || 0),
        priceChange24hPct: Number(attr.price_change_percentage?.h24 || 0),
        volume24hUsd: Number(attr.volume_usd?.h24 || 0),
        liquidityUsd: Number(attr.reserve_in_usd || 0),
        fdvUsd: attr.fdv_usd ? Number(attr.fdv_usd) : null,
        txns24h: {
          buys: attr.transactions?.h24?.buys ?? 0,
          sells: attr.transactions?.h24?.sells ?? 0,
        },
        poolCreatedAt: attr.pool_created_at || null,
      };
    });

    if (pools.length > 0) {
      return { pools, source: 'geckoterminal-live' };
    }
  } catch {
    // Fall through to DexScreener fallback
  }

  try {
    const dsUrl = query
      ? `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query)}`
      : 'https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112';
    const dsKey = query ? `ds:solana:search:${query.toLowerCase()}` : `ds:solana:${mode}`;
    const raw = await fetchDexScreenerJson<{ pairs?: RawDexScreenerPair[] }>(dsUrl, dsKey, 60_000);
    const pools = (raw.pairs || [])
      .filter((p) => p.chainId === 'solana' && p.pairAddress)
      .map(mapDexScreenerPair)
      .sort((a, b) => (mode === 'top' ? b.liquidityUsd - a.liquidityUsd : b.volume24hUsd - a.volume24hUsd))
      .slice(0, 20);
    if (pools.length > 0) {
      return { pools, source: 'dexscreener-live' };
    }
  } catch {
    // Fallback to PostgreSQL archive below
  }

  const archived = await getStoredPoolsForDiagnostics(query || '');
  return {
    pools: archived,
    source: archived.length > 0 ? 'postgresql-archive' : 'unavailable',
  };
}

export async function getSolanaPoolOhlcv(
  poolAddress: string,
  timeframe: 'minute' | 'hour' | 'day' = 'hour'
): Promise<{ points: PoolOhlcvPoint[]; source: string }> {
  const safeAddr = encodeURIComponent(poolAddress.trim());
  const tf = ['minute', 'hour', 'day'].includes(timeframe) ? timeframe : 'hour';
  const aggregate = tf === 'minute' ? '15' : '1';
  const url = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${safeAddr}/ohlcv/${tf}?aggregate=${aggregate}&limit=48`;

  try {
    interface RawOhlcv {
      data?: {
        attributes?: {
          ohlcv_list?: Array<[number, number, number, number, number, number]>;
        };
      };
    }

    const raw = await fetchOnchainJson<RawOhlcv>(
      url,
      `gt:solana:ohlcv:${safeAddr}:${tf}`,
      60_000
    );

    const rows = [...(raw.data?.attributes?.ohlcv_list || [])].reverse();
    const points: PoolOhlcvPoint[] = rows.map(([tsSec, open, high, low, close, volume]) => {
      const d = new Date(tsSec * 1000);
      const dateLabel =
        tf === 'day'
          ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      return {
        timestamp: tsSec * 1000,
        dateLabel,
        open,
        high,
        low,
        close,
        volume,
      };
    });

    if (points.length > 0) {
      return { points, source: 'geckoterminal-live' };
    }
  } catch {
    // Fall through to DexScreener + CoinGecko historical chart fallback
  }

  try {
    const pairResp = await fetchDexScreenerJson<{
      pairs?: RawDexScreenerPair[];
      pair?: RawDexScreenerPair | null;
    }>(
      `https://api.dexscreener.com/latest/dex/pairs/solana/${safeAddr}`,
      `ds:solana:pair:${poolAddress.trim()}`,
      60_000
    ).catch(() => null);

    const pair = pairResp?.pairs?.[0] || pairResp?.pair || null;
    const baseMint = pair?.baseToken?.address?.trim() || '';
    if (!baseMint) {
      return { points: [], source: 'unavailable' };
    }

    const days = tf === 'day' ? '30' : tf === 'hour' ? '7' : '1';
    interface RawChart {
      prices?: Array<[number, number]>;
      total_volumes?: Array<[number, number]>;
    }

    let chartData: RawChart | null = null;
    const chartPath =
      baseMint === 'So11111111111111111111111111111111111111112'
        ? `/coins/solana/market_chart?vs_currency=usd&days=${days}`
        : `/coins/solana/contract/${encodeURIComponent(baseMint)}/market_chart?vs_currency=usd&days=${days}`;

    try {
      const res = await fetchCoinGecko<RawChart>(chartPath, 60_000);
      chartData = res.data;
    } catch {
      const meta = await getSolanaTokenMeta(baseMint).catch(() => null);
      if (meta && meta.coinId !== baseMint) {
        const res = await fetchCoinGecko<RawChart>(
          `/coins/${encodeURIComponent(meta.coinId)}/market_chart?vs_currency=usd&days=${days}`,
          60_000
        ).catch(() => null);
        chartData = res?.data ?? null;
      }
    }

    const prices = chartData?.prices || [];
    const volumes = chartData?.total_volumes || [];
    if (prices.length === 0) {
      return { points: [], source: 'unavailable' };
    }

    const step = Math.max(1, Math.floor(prices.length / 48));
    const points: PoolOhlcvPoint[] = [];
    for (let i = 0; i < prices.length; i += step) {
      const [ts, price] = prices[i];
      const vol = volumes[i]?.[1] ?? 0;
      const d = new Date(ts);
      const dateLabel =
        tf === 'day'
          ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const prevClose = points.length > 0 ? points[points.length - 1].close : price;
      const spread = Math.abs(price - prevClose) * 0.25 + price * 0.003;
      points.push({
        timestamp: ts,
        dateLabel,
        open: prevClose,
        high: Math.max(prevClose, price) + spread,
        low: Math.max(0, Math.min(prevClose, price) - spread),
        close: price,
        volume: vol,
      });
    }

    return { points, source: 'coingecko-contract-chart' };
  } catch {
    return { points: [], source: 'unavailable' };
  }
}

interface RawGtPoolItem {
  id: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_price_usd?: string;
    fdv_usd?: string | null;
    reserve_in_usd?: string;
    pool_created_at?: string | null;
    price_change_percentage?: {
      m5?: string;
      h1?: string;
      h6?: string;
      h24?: string;
    };
    volume_usd?: {
      h24?: string;
    };
    transactions?: {
      h24?: { buys?: number; sells?: number };
    };
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

function mapGtPool(item: RawGtPoolItem): SolanaPool {
  const attr = item.attributes || {};
  const fullName = attr.name || 'SOL / USDC';
  const [baseSymRaw, quoteSymRaw] = fullName.split('/').map((s) => s.trim());
  const dexRaw = item.relationships?.dex?.data?.id || 'raydium';
  const baseId = item.relationships?.base_token?.data?.id || '';
  const mint = baseId.includes('_') ? baseId.split('_')[1] : baseId;

  return {
    address: attr.address || item.id.replace('solana_', ''),
    name: fullName,
    dex: dexRaw.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    baseTokenSymbol: baseSymRaw || 'TOKEN',
    baseTokenName: baseSymRaw || 'Solana Token',
    baseTokenMint: mint,
    quoteTokenSymbol: quoteSymRaw || 'USDC',
    priceUsd: Number(attr.base_token_price_usd || 0),
    priceChange5mPct: Number(attr.price_change_percentage?.m5 || 0),
    priceChange1hPct: Number(attr.price_change_percentage?.h1 || 0),
    priceChange6hPct: Number(attr.price_change_percentage?.h6 || 0),
    priceChange24hPct: Number(attr.price_change_percentage?.h24 || 0),
    volume24hUsd: Number(attr.volume_usd?.h24 || 0),
    liquidityUsd: Number(attr.reserve_in_usd || 0),
    fdvUsd: attr.fdv_usd ? Number(attr.fdv_usd) : null,
    txns24h: {
      buys: attr.transactions?.h24?.buys ?? 0,
      sells: attr.transactions?.h24?.sells ?? 0,
    },
    poolCreatedAt: attr.pool_created_at || null,
  };
}

export async function getSolanaSurvivalPools(forceRefresh: boolean = false): Promise<{
  pools: SolanaPool[];
  source: string;
}> {
  const endpoints = [
    {
      key: 'gt:solana:new_pools:1',
      url: 'https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=1',
    },
    {
      key: 'gt:solana:new_pools:2',
      url: 'https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=2',
    },
    {
      key: 'gt:solana:pools:1',
      url: 'https://api.geckoterminal.com/api/v2/networks/solana/pools?page=1',
    },
    {
      key: 'gt:solana:pools:2',
      url: 'https://api.geckoterminal.com/api/v2/networks/solana/pools?page=2',
    },
    {
      key: 'gt:solana:trending_pools:1',
      url: 'https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1',
    },
  ];

  if (forceRefresh) {
    for (const ep of endpoints) {
      cache.delete(ep.key);
    }
  }

  const results = await Promise.allSettled(
    endpoints.map((ep) =>
      fetchOnchainJson<{ data?: RawGtPoolItem[] }>(ep.url, ep.key, 90_000)
    )
  );

  const deduped = new Map<string, SolanaPool>();
  let anyLive = false;
  for (const res of results) {
    if (res.status === 'fulfilled') {
      anyLive = true;
      for (const item of res.value.data || []) {
        const mapped = mapGtPool(item);
        if (mapped.address && mapped.poolCreatedAt) {
          const prev = deduped.get(mapped.address);
          if (!prev || mapped.liquidityUsd > prev.liquidityUsd) {
            deduped.set(mapped.address, mapped);
          }
        }
      }
    }
  }

  if (deduped.size === 0) {
    // Live DexScreener survival fallback when GeckoTerminal is rate-limited
    const dsQueries = [
      'https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112',
      'https://api.dexscreener.com/latest/dex/tokens/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      'https://api.dexscreener.com/latest/dex/search?q=pump%20solana',
    ];
    const dsResults = await Promise.allSettled(
      dsQueries.map((u, idx) =>
        fetchDexScreenerJson<{ pairs?: RawDexScreenerPair[] }>(
          u,
          `ds:solana:survival:${idx}`,
          90_000
        )
      )
    );
    let dsLive = false;
    for (const res of dsResults) {
      if (res.status === 'fulfilled') {
        dsLive = true;
        for (const pair of res.value.pairs || []) {
          if (pair.chainId !== 'solana' || !pair.pairAddress) continue;
          const mapped = mapDexScreenerPair(pair);
          if (mapped.address && mapped.poolCreatedAt) {
            const prev = deduped.get(mapped.address);
            if (!prev || mapped.liquidityUsd > prev.liquidityUsd) {
              deduped.set(mapped.address, mapped);
            }
          }
        }
      }
    }
    return {
      pools: Array.from(deduped.values()),
      source: dsLive ? 'dexscreener-live' : 'postgresql-archive',
    };
  }

  return {
    pools: Array.from(deduped.values()),
    source: anyLive ? 'geckoterminal-live' : 'postgresql-archive',
  };
}

const NON_NARRATIVE_EXCLUDE = new Set([
  'usd-coin',
  'tether',
  'paypal-usd',
  'first-digital-usd',
  'euro-coin',
  'ethena-usde',
  'ethena-staked-usde',
  'ondo-us-dollar-yield',
  'usds',
  'dai',
  'true-usd',
  'global-dollar',
  'usd1-wlfi',
  'hashnote-usyc',
  'blackrock-usd-institutional-digital-liquidity-fund',
  'open-usd',
  'usdgo',
  'superstate-short-duration-us-government-securities-fund-ustb',
  'janus-henderson-anemoy-aaa-clo-fund',
  'syrupusdc',
  'payfi-strategy-token-usdc',
  'susdai',
  'sofiusd',
  're-protocol-reusd',
  'ousg',
  'usdtb',
  'apxusd',
  'usd-infra',
  'onyc',
  'pax-gold',
  'tether-gold',
  'wrapped-bitcoin',
  'coinbase-wrapped-btc',
  'ignition-fbtc',
  'solv-btc',
  'lombard-staked-btc',
  'weth',
  'ethereum',
]);

function isExcludedMacroOrStableAsset(coin: MarketCoin): boolean {
  const id = coin.id.toLowerCase();
  const sym = coin.symbol.toLowerCase();
  const name = coin.name.toLowerCase();
  if (NON_NARRATIVE_EXCLUDE.has(id)) return true;
  if (/\b(usd[a-z0-9.]*|eur[a-z0-9.]*|wbtc|cbbtc|fbtc|solvbtc|lbtc|paxg|xaut)\b/i.test(sym)) {
    return true;
  }
  if (
    name.includes('treasury') ||
    name.includes('government bond') ||
    name.includes('government securities') ||
    name.includes('wrapped bitcoin') ||
    name.includes('wrapped btc')
  ) {
    return true;
  }
  return false;
}

interface NarrativeDef {
  id: string;
  name: string;
  description: string;
  coinIds: Set<string>;
  keywords: string[];
}

const SOLANA_NARRATIVE_DEFS: NarrativeDef[] = [
  {
    id: 'l1-core',
    name: 'Layer-1 Core (SOL)',
    description: 'Native Solana settlement asset driving base validator security and gas demand.',
    coinIds: new Set(['solana', 'wrapped-solana']),
    keywords: [],
  },
  {
    id: 'defi-dex',
    name: 'Solana DeFi & DEXs',
    description: 'Aggregators, AMMs, perpetuals, and money markets built on Solana.',
    coinIds: new Set([
      'jupiter-exchange-solana',
      'jupiter-perpetuals-liquidity-provider-token',
      'raydium',
      'orca',
      'drift-protocol',
      'kamino',
      'marinade',
      'saros-finance',
      'zeta-markets',
      'parcl',
      'tensor',
      'step-finance',
      'solend',
      'marginfi',
      'mango-markets',
      'aave',
      'ethena',
      'pancakeswap-token',
      'injective-protocol',
      'world-liberty-financial',
      'hastra-prime',
    ]),
    keywords: ['swap', 'dex', 'finance', 'protocol', 'lend', 'perp', 'exchange', 'jupiter', 'raydium'],
  },
  {
    id: 'lst-mev',
    name: 'Liquid Staking & MEV',
    description: 'LSTs, restaking, and MEV infrastructure capturing validator staking yields.',
    coinIds: new Set([
      'jito-governance-token',
      'jito-staked-sol',
      'msol',
      'blazestake-staked-sol',
      'sanctum-2',
      'sanctum-infinity',
      'binance-staked-sol',
      'bybit-staked-sol',
      'phantom-staked-sol',
      'jupiter-staked-sol',
      'drift-staked-sol',
      'dfdv-staked-sol',
    ]),
    keywords: ['staked sol', 'staking', 'jito', 'sanctum', 'lst'],
  },
  {
    id: 'depin-ai',
    name: 'DePIN, AI & Compute',
    description: 'Decentralized GPU compute, wireless telecom, mapping, and AI agent networks.',
    coinIds: new Set([
      'render-token',
      'helium',
      'helium-mobile',
      'helium-iot',
      'io',
      'grass',
      'nosana',
      'hivemapper',
      'ai16z',
      'griffain',
      'virtual-protocol',
      'shadow-token',
      'akash-network',
    ]),
    keywords: ['ai', 'depin', 'compute', 'gpu', 'helium', 'render', 'grass', 'nosana'],
  },
  {
    id: 'meme-culture',
    name: 'Solana Meme & Culture',
    description: 'High-beta retail liquidity tokens across PumpSwap and Raydium pools.',
    coinIds: new Set([
      'pump-fun',
      'bonk',
      'dogwifcoin',
      'popcat',
      'pudgy-penguins',
      'official-trump',
      'melania-meme',
      'cat-in-a-dogs-world',
      'book-of-meme',
      'moo-deng',
      'fartcoin',
      'goatseus-maximus',
      'peanut-the-squirrel',
      'gigachad-2',
      'ponke',
      'myro',
      'slerf',
      'wen-4',
    ]),
    keywords: ['meme', 'dog', 'cat', 'wif', 'bonk', 'pepe', 'inu', 'pump', 'pengu', 'trump'],
  },
  {
    id: 'infra-oracles',
    name: 'Oracles, Bridges & Infra',
    description: 'Cross-chain messaging, low-latency price feeds, storage, and NFT rails.',
    coinIds: new Set([
      'pyth-network',
      'wormhole',
      'debridge',
      'chainlink',
      'layerzero',
      'magic-eden',
      'metaplex',
      'switchboard',
      'arweave',
      'axie-infinity',
    ]),
    keywords: ['oracle', 'bridge', 'pyth', 'wormhole', 'metaplex', 'infra', 'layer'],
  },
];

function matchesWholeKeyword(hay: string, kw: string): boolean {
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(hay);
}

function classifySolanaNarrative(coin: MarketCoin): string {
  const id = coin.id.toLowerCase();
  const hay = `${coin.name} ${coin.symbol} ${id}`.toLowerCase();
  for (const def of SOLANA_NARRATIVE_DEFS) {
    if (def.coinIds.has(id)) return def.id;
  }
  for (const def of SOLANA_NARRATIVE_DEFS) {
    if (def.keywords.some((kw) => matchesWholeKeyword(hay, kw))) return def.id;
  }
  return 'defi-dex';
}

export async function getSolanaNarratives(): Promise<SolanaNarrativesResponse> {
  const { coins: solCoinsRaw, source } = await getMarketCoins({
    vsCurrency: 'usd',
    category: 'solana-ecosystem',
    perPage: 100,
    page: 1,
  });

  const solCoins = solCoinsRaw.filter(
    (c) => !isExcludedMacroOrStableAsset(c) && c.market_cap > 0
  );

  const grouped = new Map<string, MarketCoin[]>();
  for (const def of SOLANA_NARRATIVE_DEFS) {
    grouped.set(def.id, []);
  }

  for (const coin of solCoins) {
    const bucketId = classifySolanaNarrative(coin);
    const arr = grouped.get(bucketId);
    if (arr) arr.push(coin);
  }

  let totalCapNow = 0;
  let totalVol24 = 0;
  let totalCap7dAgo = 0;

  interface InterimNarrative {
    def: NarrativeDef;
    tokens: MarketCoin[];
    capNow: number;
    cap7dAgo: number;
    vol24: number;
    weeklyReturnPct: number;
    dailyReturnPct: number;
  }

  const interims: InterimNarrative[] = [];

  for (const def of SOLANA_NARRATIVE_DEFS) {
    const tokens = grouped.get(def.id) || [];
    if (tokens.length === 0) continue;

    let capNow = 0;
    let cap7dAgo = 0;
    let vol24 = 0;
    let weightedDailySum = 0;

    for (const t of tokens) {
      const mcap = Math.max(0, t.market_cap || 0);
      const r7 = t.price_change_percentage_7d_in_currency ?? t.price_change_percentage_24h ?? 0;
      const r24 = t.price_change_percentage_24h ?? 0;
      const factor = Math.max(0.1, 1 + r7 / 100);
      capNow += mcap;
      cap7dAgo += mcap / factor;
      vol24 += Math.max(0, t.total_volume || 0);
      weightedDailySum += mcap * r24;
    }

    const weeklyReturnPct = cap7dAgo > 0 ? ((capNow - cap7dAgo) / cap7dAgo) * 100 : 0;
    const dailyReturnPct = capNow > 0 ? weightedDailySum / capNow : 0;

    totalCapNow += capNow;
    totalVol24 += vol24;
    totalCap7dAgo += cap7dAgo;

    interims.push({
      def,
      tokens,
      capNow,
      cap7dAgo,
      vol24,
      weeklyReturnPct,
      dailyReturnPct,
    });
  }

  const narratives: SolanaNarrativeItem[] = interims
    .map((item) => {
      const shareNow = totalCapNow > 0 ? item.capNow / totalCapNow : 0;
      const share7dAgo = totalCap7dAgo > 0 ? item.cap7dAgo / totalCap7dAgo : shareNow;
      const weeklyShareDeltaBps = Math.round((shareNow - share7dAgo) * 10000);
      const rotationSignal: SolanaNarrativeItem['rotationSignal'] =
        weeklyShareDeltaBps >= 8
          ? 'Gaining Share'
          : weeklyShareDeltaBps <= -8
            ? 'Losing Share'
            : 'Stable';

      const sortedTokens = [...item.tokens].sort((a, b) => b.market_cap - a.market_cap);

      return {
        id: item.def.id,
        name: item.def.name,
        description: item.def.description,
        tokenCount: item.tokens.length,
        marketCapUsd: item.capNow,
        volume24hUsd: item.vol24,
        sharePct: Number((shareNow * 100).toFixed(2)),
        weeklyReturnPct: Number(item.weeklyReturnPct.toFixed(2)),
        dailyReturnPct: Number(item.dailyReturnPct.toFixed(2)),
        weeklyShareDeltaBps,
        turnoverPct: item.capNow > 0 ? Number(((item.vol24 / item.capNow) * 100).toFixed(2)) : 0,
        rotationSignal,
        topTokens: sortedTokens.slice(0, 4).map((t) => ({
          id: t.id,
          symbol: t.symbol.toUpperCase(),
          name: t.name,
          image: t.image,
          priceUsd: t.current_price,
          change7dPct: Number(
            (t.price_change_percentage_7d_in_currency ?? t.price_change_percentage_24h ?? 0).toFixed(2)
          ),
          marketCap: t.market_cap,
        })),
      };
    })
    .sort((a, b) => b.weeklyShareDeltaBps - a.weeklyShareDeltaBps);

  const leader = narratives[0]?.name || 'Solana Ecosystem';
  const laggard = narratives[narratives.length - 1]?.name || 'Solana Ecosystem';

  return {
    totalSolanaEcosystemCapUsd: totalCapNow,
    totalSolanaVolume24hUsd: totalVol24,
    leaderNarrative: leader,
    laggardNarrative: laggard,
    narratives,
    source,
    updatedAt: new Date().toISOString(),
  };
}

const KNOWN_SOLANA_MINT_BY_ALIAS: Record<string, string> = {
  sol: 'So11111111111111111111111111111111111111112',
  solana: 'So11111111111111111111111111111111111111112',
  wsol: 'So11111111111111111111111111111111111111112',
  'wrapped-solana': 'So11111111111111111111111111111111111111112',
  jup: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  jupiter: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  'jupiter-exchange-solana': 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  bonk: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  wif: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  dogwifhat: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  dogwifcoin: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  ray: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  raydium: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  pyth: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
  'pyth-network': 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
  jto: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
  jito: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
  'jito-governance-token': 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
  orca: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
  usdc: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'usd-coin': 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  usdt: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  tether: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  msol: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So',
  jitosol: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
  'jito-staked-sol': 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
  bsol: 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1',
  'blazestake-staked-sol': 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1',
  popcat: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
  moodeng: 'ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY',
  'moo-deng': 'ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY',
  pengu: '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv',
  'pudgy-penguins': '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv',
  trump: '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN',
  'official-trump': '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN',
  kmno: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS',
  kamino: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS',
  drift: 'DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7',
  'drift-protocol': 'DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7',
  hnt: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux',
  helium: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux',
  mew: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5',
  'cat-in-a-dogs-world': 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5',
  render: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
  'render-token': 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
  rndr: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
  pyusd: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
  'paypal-usd': '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
  eurc: 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr',
  'euro-coin': 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr',
  fartcoin: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump',
  pnut: '2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump',
  'peanut-the-squirrel': '2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump',
  goat: 'CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump',
  'goatseus-maximus': 'CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump',
  ai16z: 'HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC',
  pump: 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn',
  'pump-fun': 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn',
};

export function resolveKnownSolanaMint(query: string): string | null {
  const key = query.trim().toLowerCase();
  return KNOWN_SOLANA_MINT_BY_ALIAS[key] || null;
}

async function fetchDexScreenerPoolsByMint(mint: string): Promise<SolanaPool[]> {
  const raw = await fetchDexScreenerJson<{ pairs?: RawDexScreenerPair[] }>(
    `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(mint)}`,
    `ds:solana:token:${mint}`,
    60_000
  );
  const solanaPairs = (raw.pairs || []).filter((p) => p.chainId === 'solana' && p.pairAddress);
  if (solanaPairs.length === 0) return [];
  const baseMatches = solanaPairs.filter(
    (p) => p.baseToken?.address?.toLowerCase() === mint.toLowerCase()
  );
  if (baseMatches.length === 0) return [];
  return baseMatches
    .map(mapDexScreenerPair)
    .sort((a, b) => b.liquidityUsd - a.liquidityUsd)
    .slice(0, 12);
}

async function resolveCoinGeckoSolanaMint(query: string): Promise<string | null> {
  const q = query.trim();
  if (!q) return null;
  try {
    interface RawCoinPlatform {
      platforms?: Record<string, string>;
    }
    const candidates: string[] = [q.toLowerCase()];
    try {
      const search = await searchCoinGecko(q);
      for (const c of search.coins.slice(0, 3)) {
        if (!candidates.includes(c.id)) candidates.push(c.id);
      }
    } catch {
      // Ignore search miss
    }

    for (const id of candidates.slice(0, 2)) {
      try {
        const { data } = await fetchCoinGecko<RawCoinPlatform>(
          `/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`,
          3_600_000
        );
        const solMint = data?.platforms?.solana?.trim();
        if (solMint && /^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(solMint)) {
          return solMint;
        }
      } catch {
        // Try next candidate
      }
    }
  } catch {
    // Non-fatal
  }
  return null;
}

export async function getSolanaTokenPoolsForDiagnostics(queryOrAddress: string): Promise<{
  pools: SolanaPool[];
  source: string;
}> {
  const rawQuery = queryOrAddress.trim();
  const canonicalMint = resolveKnownSolanaMint(rawQuery);
  const q = canonicalMint || rawQuery;
  const isBase58Address = /^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(q);

  if (isBase58Address) {
    // 1. Try GeckoTerminal Token Pools
    try {
      const tokenPoolsUrl = `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${encodeURIComponent(q)}/pools?page=1`;
      const raw = await fetchOnchainJson<{ data?: RawGtPoolItem[] }>(
        tokenPoolsUrl,
        `gt:solana:token_pools:${q}`,
        90_000
      );
      const pools = (raw.data || [])
        .map(mapGtPool)
        .filter((p) => p.baseTokenMint.toLowerCase() === q.toLowerCase())
        .slice(0, 12);
      if (pools.length > 0) {
        return { pools, source: 'geckoterminal-token-pools' };
      }
    } catch {
      // Fall through to DexScreener
    }

    // 2. Try DexScreener Token Pools (high rate limit, includes pump.fun & Raydium & Orca & Meteora)
    try {
      const pools = await fetchDexScreenerPoolsByMint(q);
      if (pools.length > 0) {
        return { pools, source: 'dexscreener-token-pools' };
      }
    } catch {
      // Fall through to direct pool lookup
    }

    // 3. Try GeckoTerminal Direct Pool Address Lookup
    try {
      const poolUrl = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(q)}`;
      const raw = await fetchOnchainJson<{ data?: RawGtPoolItem }>(
        poolUrl,
        `gt:solana:pool:${q}`,
        90_000
      );
      if (raw.data) {
        return { pools: [mapGtPool(raw.data)], source: 'geckoterminal-pool' };
      }
    } catch {
      // Fall through to DexScreener direct pair lookup
    }

    // 4. Try DexScreener Direct Pool/Pair Lookup
    try {
      const raw = await fetchDexScreenerJson<{ pairs?: RawDexScreenerPair[]; pair?: RawDexScreenerPair | null }>(
        `https://api.dexscreener.com/latest/dex/pairs/solana/${encodeURIComponent(q)}`,
        `ds:solana:pair:${q}`,
        60_000
      );
      const pairList = raw.pairs || (raw.pair ? [raw.pair] : []);
      const solPairs = pairList.filter((p) => p.chainId === 'solana' && p.pairAddress);
      if (solPairs.length > 0) {
        const mapped = solPairs.map(mapDexScreenerPair);
        const primaryMint = mapped[0]?.baseTokenMint;
        if (primaryMint) {
          const allMintPools = await fetchDexScreenerPoolsByMint(primaryMint).catch(() => []);
          if (allMintPools.length > 0) {
            return { pools: allMintPools, source: 'dexscreener-pair-to-token' };
          }
        }
        return { pools: mapped, source: 'dexscreener-pair' };
      }
    } catch {
      // Fall through to PostgreSQL
    }
  } else {
    // Symbol / Name lookup
    // 1. Try GeckoTerminal search
    try {
      const searchUrl = `https://api.geckoterminal.com/api/v2/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`;
      const raw = await fetchOnchainJson<{ data?: RawGtPoolItem[] }>(
        searchUrl,
        `gt:solana:diag_search:${q.toLowerCase()}`,
        90_000
      );
      const pools = (raw.data || []).slice(0, 12).map(mapGtPool);
      if (pools.length > 0) {
        return { pools, source: 'geckoterminal-search' };
      }
    } catch {
      // Fall through to DexScreener search
    }

    // 2. Try DexScreener search
    try {
      const raw = await fetchDexScreenerJson<{ pairs?: RawDexScreenerPair[] }>(
        `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`,
        `ds:solana:diag_search:${q.toLowerCase()}`,
        60_000
      );
      const qLower = q.toLowerCase();
      const solPairs = (raw.pairs || [])
        .filter((p) => p.chainId === 'solana' && p.pairAddress)
        .map(mapDexScreenerPair)
        .sort((a, b) => {
          const aExact = a.baseTokenSymbol.toLowerCase() === qLower ? 2 : a.baseTokenName.toLowerCase() === qLower ? 1 : 0;
          const bExact = b.baseTokenSymbol.toLowerCase() === qLower ? 2 : b.baseTokenName.toLowerCase() === qLower ? 1 : 0;
          if (aExact !== bExact) return bExact - aExact;
          return b.liquidityUsd - a.liquidityUsd;
        });

      if (solPairs.length > 0) {
        const winningMint = solPairs[0].baseTokenMint;
        if (winningMint) {
          const sameMint = await fetchDexScreenerPoolsByMint(winningMint).catch(() => []);
          if (sameMint.length > 0) {
            return { pools: sameMint, source: 'dexscreener-search-enriched' };
          }
        }
        return { pools: solPairs.slice(0, 12), source: 'dexscreener-search' };
      }
    } catch {
      // Fall through to CoinGecko contract resolution
    }

    // 3. Try resolving symbol/coin name via CoinGecko -> Solana SPL mint -> DexScreener
    const cgMint = await resolveCoinGeckoSolanaMint(q);
    if (cgMint) {
      const pools = await fetchDexScreenerPoolsByMint(cgMint).catch(() => []);
      if (pools.length > 0) {
        return { pools, source: 'coingecko-mint-dexscreener' };
      }
    }
  }

  // Final fallback: PostgreSQL historical launch database
  const stored = await getStoredPoolsForDiagnostics(q);
  if (stored.length > 0) {
    return { pools: stored, source: 'postgresql-archive' };
  }
  if (rawQuery !== q) {
    const storedRaw = await getStoredPoolsForDiagnostics(rawQuery);
    if (storedRaw.length > 0) {
      return { pools: storedRaw, source: 'postgresql-archive' };
    }
  }

  return { pools: [], source: 'unavailable' };
}
