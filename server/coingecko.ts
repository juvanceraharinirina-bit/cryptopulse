import {
  CoinDetail,
  CoinHistoryPoint,
  CurrencyCode,
  GlobalMarketData,
  LivePriceTick,
  MarketCoin,
  TrendingCoin,
} from '../src/types/crypto.ts';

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
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(`${getBaseUrl()}${path}`, {
        headers: getHeaders(),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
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
      return { data: json, cached: false };
    } catch (err) {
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

// Emergency snapshot ONLY used if cold start cannot reach CoinGecko API
const FALLBACK_MARKETS: MarketCoin[] = [
  {
    id: 'bitcoin',
    symbol: 'btc',
    name: 'Bitcoin',
    image: 'https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png',
    current_price: 96420.5,
    market_cap: 1908450000000,
    market_cap_rank: 1,
    fully_diluted_valuation: 2024830500000,
    total_volume: 42850000000,
    high_24h: 97800,
    low_24h: 94950,
    price_change_24h: 1420.3,
    price_change_percentage_24h: 1.49,
    price_change_percentage_1h_in_currency: 0.24,
    price_change_percentage_7d_in_currency: 4.82,
    circulating_supply: 19792000,
    total_supply: 21000000,
    max_supply: 21000000,
    ath: 99645,
    atl: 67.81,
    sparkline_in_7d: {
      price: [91800, 92400, 92100, 93500, 94200, 93800, 95100, 95900, 95400, 96420.5],
    },
  },
  {
    id: 'ethereum',
    symbol: 'eth',
    name: 'Ethereum',
    image: 'https://coin-images.coingecko.com/coins/images/279/large/ethereum.png',
    current_price: 3645.2,
    market_cap: 438900000000,
    market_cap_rank: 2,
    fully_diluted_valuation: 438900000000,
    total_volume: 24310000000,
    high_24h: 3710,
    low_24h: 3560,
    price_change_24h: 82.4,
    price_change_percentage_24h: 2.31,
    price_change_percentage_1h_in_currency: 0.41,
    price_change_percentage_7d_in_currency: 6.14,
    circulating_supply: 120420000,
    total_supply: 120420000,
    max_supply: null,
    ath: 4878,
    atl: 0.43,
    sparkline_in_7d: {
      price: [3410, 3440, 3490, 3460, 3520, 3555, 3590, 3610, 3602, 3645.2],
    },
  },
  {
    id: 'solana',
    symbol: 'sol',
    name: 'Solana',
    image: 'https://coin-images.coingecko.com/coins/images/4128/large/solana.png',
    current_price: 234.85,
    market_cap: 111600000000,
    market_cap_rank: 4,
    fully_diluted_valuation: 138400000000,
    total_volume: 6820000000,
    high_24h: 241.2,
    low_24h: 226.4,
    price_change_24h: 7.9,
    price_change_percentage_24h: 3.48,
    price_change_percentage_1h_in_currency: 0.68,
    price_change_percentage_7d_in_currency: 9.25,
    circulating_supply: 475200000,
    total_supply: 589300000,
    max_supply: null,
    ath: 263.83,
    atl: 0.5,
    sparkline_in_7d: {
      price: [212, 215, 219, 217, 223, 228, 226, 231, 230, 234.85],
    },
  },
  {
    id: 'usd-coin',
    symbol: 'usdc',
    name: 'USDC',
    image: 'https://coin-images.coingecko.com/coins/images/6319/large/usdc.png',
    current_price: 1.0,
    market_cap: 39800000000,
    market_cap_rank: 7,
    fully_diluted_valuation: 39800000000,
    total_volume: 7400000000,
    high_24h: 1.001,
    low_24h: 0.999,
    price_change_24h: 0.0001,
    price_change_percentage_24h: 0.01,
    price_change_percentage_1h_in_currency: 0.0,
    price_change_percentage_7d_in_currency: 0.02,
    circulating_supply: 39800000000,
    total_supply: 39800000000,
    max_supply: null,
    ath: 1.17,
    atl: 0.87,
    sparkline_in_7d: {
      price: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    },
  },
  {
    id: 'jupiter-exchange-solana',
    symbol: 'jup',
    name: 'Jupiter',
    image: 'https://coin-images.coingecko.com/coins/images/34188/large/jup.png',
    current_price: 1.18,
    market_cap: 1590000000,
    market_cap_rank: 68,
    fully_diluted_valuation: 11800000000,
    total_volume: 248000000,
    high_24h: 1.24,
    low_24h: 1.11,
    price_change_24h: 0.06,
    price_change_percentage_24h: 5.36,
    price_change_percentage_1h_in_currency: 1.12,
    price_change_percentage_7d_in_currency: 12.4,
    circulating_supply: 1350000000,
    total_supply: 10000000000,
    max_supply: 10000000000,
    ath: 2.0,
    atl: 0.45,
    sparkline_in_7d: {
      price: [1.04, 1.06, 1.08, 1.07, 1.11, 1.13, 1.15, 1.14, 1.16, 1.18],
    },
  },
  {
    id: 'chainlink',
    symbol: 'link',
    name: 'Chainlink',
    image: 'https://coin-images.coingecko.com/coins/images/877/large/chainlink-new-logo.png',
    current_price: 21.45,
    market_cap: 13450000000,
    market_cap_rank: 14,
    fully_diluted_valuation: 21450000000,
    total_volume: 920000000,
    high_24h: 22.1,
    low_24h: 20.1,
    price_change_24h: 1.12,
    price_change_percentage_24h: 5.51,
    price_change_percentage_1h_in_currency: 0.85,
    price_change_percentage_7d_in_currency: 14.2,
    circulating_supply: 626850000,
    total_supply: 1000000000,
    max_supply: 1000000000,
    ath: 52.7,
    atl: 0.148,
    sparkline_in_7d: {
      price: [18.5, 19.1, 19.4, 19.8, 20.2, 20.5, 20.1, 20.9, 21.2, 21.45],
    },
  },
];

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
    return {
      coins: data,
      source: cached ? 'coingecko-cached' : 'coingecko-live',
    };
  } catch {
    return { coins: FALLBACK_MARKETS, source: 'snapshot-fallback' };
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
    return { coins, source: cached ? 'coingecko-cached' : 'coingecko-live' };
  } catch {
    return {
      coins: FALLBACK_MARKETS.slice(0, 4).map((c, idx) => ({
        id: c.id,
        coin_id: idx + 1,
        name: c.name,
        symbol: c.symbol.toUpperCase(),
        market_cap_rank: c.market_cap_rank,
        thumb: c.image,
        small: c.image,
        large: c.image,
        price_btc: c.id === 'bitcoin' ? 1 : c.current_price / 96420.5,
        price_usd: c.current_price,
        price_change_24h_usd: c.price_change_percentage_24h || 0,
        market_cap_str: `$${(c.market_cap / 1e9).toFixed(2)}B`,
        volume_str: `$${(c.total_volume / 1e9).toFixed(2)}B`,
        sparkline_prices: c.sparkline_in_7d?.price,
      })),
      source: 'snapshot-fallback',
    };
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

    const mcapUsd = d.total_market_cap?.usd || 3200000000000;
    const volUsd = d.total_volume?.usd || 140000000000;

    return {
      active_cryptocurrencies: d.active_cryptocurrencies || 15000,
      markets: d.markets || 1100,
      total_market_cap_usd: mcapUsd,
      total_volume_usd: volUsd,
      total_market_cap: {
        usd: mcapUsd,
        eur: d.total_market_cap?.eur || mcapUsd * 0.92,
        btc: d.total_market_cap?.btc || mcapUsd / 60000,
      },
      total_volume: {
        usd: volUsd,
        eur: d.total_volume?.eur || volUsd * 0.92,
        btc: d.total_volume?.btc || volUsd / 60000,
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
  } catch {
    return {
      active_cryptocurrencies: 16200,
      markets: 1180,
      total_market_cap_usd: 3356000000000,
      total_volume_usd: 158400000000,
      total_market_cap: {
        usd: 3356000000000,
        eur: 3087520000000,
        btc: 34805895,
      },
      total_volume: {
        usd: 158400000000,
        eur: 145728000000,
        btc: 1642804,
      },
      market_cap_change_percentage_24h_usd: 1.84,
      btc_dominance: 56.8,
      eth_dominance: 13.1,
      sol_dominance: 3.4,
      fear_greed_index: 60,
      fear_greed_label: 'Greed',
      alt_season_index: 42,
      updated_at: Math.floor(Date.now() / 1000),
      source: 'snapshot-fallback',
    };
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

    return {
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
  } catch {
    const fallback = FALLBACK_MARKETS.find((c) => c.id === coinId) || FALLBACK_MARKETS[0];
    return {
      id: fallback.id,
      symbol: fallback.symbol,
      name: fallback.name,
      image: fallback.image,
      description: `${fallback.name} (${fallback.symbol.toUpperCase()}) live market tracking and historical analytics.`,
      homepage: 'https://www.coingecko.com',
      categories: ['Cryptocurrency'],
      market_cap_rank: fallback.market_cap_rank,
      display_currency: vsCurrency,
      current_price: fallback.current_price,
      current_price_usd: fallback.current_price,
      price_change_24h_pct: fallback.price_change_percentage_24h || 0,
      price_change_7d_pct: fallback.price_change_percentage_7d_in_currency || 0,
      price_change_30d_pct: 12.4,
      market_cap: fallback.market_cap,
      market_cap_usd: fallback.market_cap,
      fdv: fallback.fully_diluted_valuation,
      fdv_usd: fallback.fully_diluted_valuation,
      total_volume: fallback.total_volume,
      total_volume_usd: fallback.total_volume,
      high_24h: fallback.high_24h || fallback.current_price * 1.02,
      high_24h_usd: fallback.high_24h || fallback.current_price * 1.02,
      low_24h: fallback.low_24h || fallback.current_price * 0.98,
      low_24h_usd: fallback.low_24h || fallback.current_price * 0.98,
      circulating_supply: fallback.circulating_supply,
      total_supply: fallback.total_supply,
      max_supply: fallback.max_supply,
      ath: fallback.ath || fallback.current_price * 1.05,
      ath_usd: fallback.ath || fallback.current_price * 1.05,
      atl: fallback.atl || 1,
      atl_usd: fallback.atl || 1,
      watchlist_users: 1465780,
    };
  }
}

export async function getCoinHistory(
  coinId: string,
  days: string = '7',
  vsCurrency: CurrencyCode = 'usd'
): Promise<CoinHistoryPoint[]> {
  const safeId = encodeURIComponent(coinId.trim().toLowerCase());
  const validDays = ['1', '7', '30', '90', '365'].includes(days) ? days : '7';

  try {
    interface RawChart {
      prices: Array<[number, number]>;
      total_volumes: Array<[number, number]>;
    }

    const { data } = await fetchCoinGecko<RawChart>(
      `/coins/${safeId}/market_chart?vs_currency=${vsCurrency}&days=${validDays}`,
      60_000
    );

    const prices = data.prices || [];
    const volumes = data.total_volumes || [];
    // Downsample cleanly to max ~72 points for crisp chart performance
    const step = Math.max(1, Math.floor(prices.length / 72));
    const points: CoinHistoryPoint[] = [];

    for (let i = 0; i < prices.length; i += step) {
      const [ts, price] = prices[i];
      const vol = volumes[i]?.[1] ?? 0;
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
        open: prevPrice,
        close: price,
        high: Math.max(prevPrice, price) + spread,
        low: Math.max(0, Math.min(prevPrice, price) - spread),
      });
    }

    return points;
  } catch {
    const fallback = FALLBACK_MARKETS.find((c) => c.id === coinId) || FALLBACK_MARKETS[0];
    const base = fallback.current_price;
    const arr = fallback.sparkline_in_7d?.price || [base * 0.94, base * 0.97, base];
    const now = Date.now();
    const numDays = Number(validDays);
    return arr.map((price, idx) => {
      const ts = now - (arr.length - 1 - idx) * ((numDays * 86400000) / arr.length);
      const d = new Date(ts);
      return {
        timestamp: ts,
        dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        price,
        volume: fallback.total_volume / arr.length,
        open: idx > 0 ? arr[idx - 1] : price * 0.99,
        close: price,
        high: price * 1.015,
        low: price * 0.985,
      };
    });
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
        result[id] = {
          coinId: id,
          symbol: id,
          priceUsd: row.usd,
          priceEur: typeof row.eur === 'number' ? row.eur : undefined,
          priceBtc: typeof row.btc === 'number' ? row.btc : undefined,
          change24hPct: row.usd_24h_change ?? 0,
          updatedAt: (row.last_updated_at || Math.floor(Date.now() / 1000)) * 1000,
        };
      }
    }
    return { prices: result, source: cached ? 'coingecko-cached' : 'coingecko-live' };
  } catch {
    const result: Record<string, LivePriceTick> = {};
    for (const c of FALLBACK_MARKETS) {
      if (uniqueIds.includes(c.id)) {
        result[c.id] = {
          coinId: c.id,
          symbol: c.symbol.toUpperCase(),
          priceUsd: c.current_price,
          change24hPct: c.price_change_percentage_24h || 0,
          updatedAt: Date.now(),
        };
      }
    }
    return { prices: result, source: 'snapshot-fallback' };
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
    return {
      coins: FALLBACK_MARKETS.filter(
        (c) => c.name.toLowerCase().includes(lower) || c.symbol.toLowerCase().includes(lower)
      ).map((c) => ({
        id: c.id,
        name: c.name,
        symbol: c.symbol.toUpperCase(),
        market_cap_rank: c.market_cap_rank,
        thumb: c.image,
        large: c.image,
      })),
      source: 'snapshot-fallback',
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
    const out: Record<string, SolanaContractPrice> = {};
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
    return out;
  } catch {
    return {};
  }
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
    return null;
  }
}

