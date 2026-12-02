import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BellPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Flame,
  Layers,
  LayoutGrid,
  Search,
  Star,
} from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo, MiniSparkline } from '../components/CoinBadge';
import {
  AnimatedThreeDots,
  EASE_SETTLE,
  MotionSection,
  ThreeDotActionMenu,
} from '../components/MotionPrimitives';
import { CurrencyCode, GlobalMarketData, MarketCoin, TrendingCoin } from '../types/crypto';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

interface DashboardViewProps {
  coins: MarketCoin[];
  trending: TrendingCoin[];
  globalData: GlobalMarketData | null;
  watchlist: string[];
  currency: CurrencyCode;
  priceFlashes: Record<string, 'up' | 'down'>;
  loading: boolean;
  onToggleWatchlist: (coinId: string) => void;
  onSelectCoin: (coinId: string) => void;
  onOpenAlertModal: (coin: MarketCoin) => void;
  onNavigateMarkets: () => void;
}

const SOLANA_IDS = new Set([
  'solana',
  'jupiter-exchange-solana',
  'bonk',
  'dogwifcoin',
  'pyth-network',
  'raydium',
  'jito-governance-token',
  'render-token',
  'helium',
  'wormhole',
]);

interface SpotlightCardItem {
  id: string;
  name: string;
  symbol: string;
  image: string;
  price: number;
  change24h: number;
  sparkline?: number[];
  isUsdNative?: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  coins,
  trending,
  globalData,
  watchlist,
  currency,
  priceFlashes,
  loading,
  onToggleWatchlist,
  onSelectCoin,
  onOpenAlertModal,
  onNavigateMarkets,
}) => {
  const [spotlightFilter, setSpotlightFilter] = useState<'trending' | 'watched' | 'volume'>(
    'trending'
  );
  const [spotlightPage, setSpotlightPage] = useState(0);

  const [tableScope, setTableScope] = useState<'all' | 'solana' | 'watchlist'>('all');
  const [tableSearch, setTableSearch] = useState('');
  const [tablePage, setTablePage] = useState(1);

  const [moverTab, setMoverTab] = useState<'gainers' | 'losers' | 'volume'>('gainers');

  const coinMap = useMemo(() => {
    const map = new Map<string, MarketCoin>();
    coins.forEach((c) => map.set(c.id, c));
    return map;
  }, [coins]);

  const btc = useMemo(() => coinMap.get('bitcoin'), [coinMap]);

  // Spotlight 3-Card Carousel Source
  const spotlightPool: SpotlightCardItem[] = useMemo(() => {
    if (spotlightFilter === 'watched') {
      const watched = coins.filter((c) => watchlist.includes(c.id));
      const src = watched.length > 0 ? watched : coins.slice(0, 6);
      return src.map((c) => ({
        id: c.id,
        name: c.name,
        symbol: c.symbol,
        image: c.image,
        price: c.current_price,
        change24h: c.price_change_percentage_24h ?? 0,
        sparkline: c.sparkline_in_7d?.price,
      }));
    }
    if (spotlightFilter === 'volume') {
      return [...coins]
        .sort((a, b) => b.total_volume - a.total_volume)
        .slice(0, 6)
        .map((c) => ({
          id: c.id,
          name: c.name,
          symbol: c.symbol,
          image: c.image,
          price: c.current_price,
          change24h: c.price_change_percentage_24h ?? 0,
          sparkline: c.sparkline_in_7d?.price,
        }));
    }
    return trending.map((tc) => {
      const matched = coinMap.get(tc.id);
      const pct = matched?.price_change_percentage_24h ?? tc.price_change_24h_usd ?? 0;
      const base = matched ? matched.current_price : tc.price_usd > 0 ? tc.price_usd : 1;
      const fallbackCurve = [
        base * (1 - (pct / 100) * 0.9),
        base * (1 - (pct / 100) * 0.55),
        base * (1 - (pct / 100) * 0.72),
        base * (1 - (pct / 100) * 0.25),
        base,
      ];
      return {
        id: tc.id,
        name: tc.name,
        symbol: tc.symbol,
        image: tc.small || matched?.image || '',
        price: matched ? matched.current_price : tc.price_usd,
        change24h: pct,
        sparkline: matched?.sparkline_in_7d?.price || tc.sparkline_prices || fallbackCurve,
        isUsdNative: !matched,
      };
    });
  }, [spotlightFilter, coins, watchlist, trending, coinMap]);

  const corePulseCoins = useMemo(
    () =>
      ['bitcoin', 'ethereum', 'solana']
        .map((id) => coinMap.get(id))
        .filter((c): c is MarketCoin => Boolean(c)),
    [coinMap]
  );

  const globalMarketCapInCurrency =
    globalData?.total_market_cap?.[currency] ?? globalData?.total_market_cap_usd ?? 0;

  const maxSpotlightPage = Math.max(0, Math.ceil(spotlightPool.length / 3) - 1);
  const safeSpotlightPage = Math.min(spotlightPage, maxSpotlightPage);
  const visibleSpotlight = spotlightPool.slice(safeSpotlightPage * 3, safeSpotlightPage * 3 + 3);

  // Filtered Table Rows + Pagination
  const filteredTableCoins = useMemo(() => {
    let list = coins;
    if (tableScope === 'solana') {
      list = list.filter(
        (c) => SOLANA_IDS.has(c.id) || c.name.toLowerCase().includes('solana')
      );
    } else if (tableScope === 'watchlist') {
      list = list.filter((c) => watchlist.includes(c.id));
    }
    const q = tableSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) => c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)
      );
    }
    return list;
  }, [coins, tableScope, watchlist, tableSearch]);

  const PAGE_SIZE = 6;
  const totalPages = Math.max(1, Math.ceil(filteredTableCoins.length / PAGE_SIZE));
  const safeTablePage = Math.min(tablePage, totalPages);
  const pagedCoins = filteredTableCoins.slice(
    (safeTablePage - 1) * PAGE_SIZE,
    safeTablePage * PAGE_SIZE
  );

  // Top Gainers / Losers / Volume
  const movers = useMemo(() => {
    const list = [...coins];
    if (moverTab === 'gainers') {
      return list
        .sort((a, b) => (b.price_change_percentage_24h ?? 0) - (a.price_change_percentage_24h ?? 0))
        .slice(0, 4);
    }
    if (moverTab === 'losers') {
      return list
        .sort((a, b) => (a.price_change_percentage_24h ?? 0) - (b.price_change_percentage_24h ?? 0))
        .slice(0, 4);
    }
    return list.sort((a, b) => b.total_volume - a.total_volume).slice(0, 4);
  }, [coins, moverTab]);

  // Sentiment Circular Ring Calculations
  const sentiment = globalData?.fear_greed_index ?? 55;
  const altSeason = globalData?.alt_season_index ?? 35;
  const ringRadius = 48;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - sentiment / 100);
  const ringAngleRad = ((sentiment / 100) * 360 - 90) * (Math.PI / 180);
  const dotX = 64 + ringRadius * Math.cos(ringAngleRad);
  const dotY = 64 + ringRadius * Math.sin(ringAngleRad);

  const marketCapChange = globalData?.market_cap_change_percentage_24h_usd ?? 0;
  const marketCapUp = marketCapChange >= 0;

  return (
    <div className="space-y-5">
      {/* Main 12-Column BitStream-Inspired Executive Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT 8 COLUMNS: Core BTC/ETH/SOL Pulse + Trending Carousel + Global Summary Bar + Top Coins Table */}
        <div className="xl:col-span-8 space-y-4">
          {/* 0. Core Market Trio (Bitcoin, Ethereum, Solana) */}
          {corePulseCoins.length > 0 && (
            <section aria-label="Core crypto benchmarks" className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {corePulseCoins.map((coin, idx) => {
                const pct = coin.price_change_percentage_24h ?? 0;
                const isUp = pct >= 0;
                const flash = priceFlashes[coin.id];
                return (
                  <motion.button
                    key={coin.id}
                    type="button"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: idx * 0.04, ease: EASE_SETTLE }}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.985 }}
                    onClick={() => onSelectCoin(coin.id)}
                    className={`text-left rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 hover:border-blue-500/60 p-3.5 transition-colors flex items-center justify-between gap-3 ${
                      flash === 'up'
                        ? 'price-flash-up'
                        : flash === 'down'
                          ? 'price-flash-down'
                          : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-display font-semibold text-slate-900 dark:text-white truncate">
                            {coin.name}
                          </div>
                          <div className="text-[10px] font-mono uppercase text-slate-500">
                            {coin.symbol} · #{coin.market_cap_rank}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2.5 flex items-baseline gap-2">
                        <span
                          className={`text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white ${
                            flash === 'up'
                              ? 'price-text-up'
                              : flash === 'down'
                                ? 'price-text-down'
                                : ''
                          }`}
                        >
                          {formatCurrency(coin.current_price, currency)}
                        </span>
                        <span
                          className={`text-[11px] font-mono font-semibold tabular-nums ${
                            isUp ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {formatPercent(pct)}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <MiniSparkline
                        prices={coin.sparkline_in_7d?.price}
                        positive={isUp}
                        area
                        tone="blue"
                        width={68}
                        height={34}
                      />
                    </div>
                  </motion.button>
                );
              })}
            </section>
          )}

          {/* 1. Trending Coins 3-Card Spotlight */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onNavigateMarkets}
                  className="inline-flex items-center gap-1 text-base font-display font-semibold text-slate-900 dark:text-white hover:text-blue-500 transition-colors"
                >
                  <span>Trending Coins</span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>

                {/* Interactive Filter Tabs */}
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      { id: 'trending', label: 'Trending', icon: Flame },
                      { id: 'watched', label: 'Watched', icon: Eye },
                      { id: 'volume', label: 'Active Volume', icon: Clock },
                    ] as const
                  ).map((f) => {
                    const Icon = f.icon;
                    const active = spotlightFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        title={f.label}
                        aria-label={f.label}
                        onClick={() => {
                          setSpotlightFilter(f.id);
                          setSpotlightPage(0);
                        }}
                        className={`relative p-1.5 transition-colors ${
                          active
                            ? 'rounded-lg text-blue-600 dark:text-blue-400'
                            : 'rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="dashboardSpotlightFilter"
                            transition={{ duration: 0.18, ease: EASE_SETTLE }}
                            className="absolute inset-0 rounded-lg bg-blue-600/15"
                          />
                        )}
                        <Icon className="relative z-10 w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Carousel Arrows */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous trending coins"
                  disabled={safeSpotlightPage === 0}
                  onClick={() => setSpotlightPage((p) => Math.max(0, p - 1))}
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#12161F] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Next trending coins"
                  disabled={safeSpotlightPage >= maxSpotlightPage}
                  onClick={() => setSpotlightPage((p) => Math.min(maxSpotlightPage, p + 1))}
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#12161F] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {loading && visibleSpotlight.length === 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-40 rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 flex items-center justify-center"
                  >
                    <AnimatedThreeDots variant="wave" size="md" dotClassName="bg-blue-500/70" />
                  </div>
                ))}
              </div>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${spotlightFilter}-${safeSpotlightPage}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: EASE_SETTLE }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
                >
                  {visibleSpotlight.map((item, idx) => {
                    const isUp = item.change24h >= 0;
                    const flash = priceFlashes[item.id];
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.24, delay: idx * 0.045, ease: EASE_SETTLE }}
                        whileHover={{ y: -3 }}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => onSelectCoin(item.id)}
                        className={`text-left rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 hover:border-blue-500/60 pt-4 px-4 pb-0 overflow-hidden flex flex-col justify-between transition-colors group focus-visible:outline-2 focus-visible:outline-blue-500 ${
                          flash === 'up'
                            ? 'price-flash-up'
                            : flash === 'down'
                              ? 'price-flash-down'
                              : ''
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2.5">
                            <CoinLogo
                              src={item.image}
                              symbol={item.symbol}
                              name={item.name}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="text-[11px] font-mono uppercase text-slate-400">
                                {item.symbol}
                              </div>
                              <div className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-500 transition-colors">
                                {item.name}
                              </div>
                            </div>
                          </div>

                          <div className="mt-3.5">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Market price
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-2">
                              <span
                                className={`text-base font-mono font-bold tabular-nums text-slate-900 dark:text-white ${
                                  flash === 'up'
                                    ? 'price-text-up'
                                    : flash === 'down'
                                      ? 'price-text-down'
                                      : ''
                                }`}
                              >
                                {item.price > 0
                                  ? formatCurrency(item.price, item.isUsdNative ? 'usd' : currency)
                                  : '—'}
                              </span>
                              <span
                                className={`inline-flex items-center gap-0.5 text-[11px] font-mono font-semibold tabular-nums ${
                                  isUp ? 'text-blue-500' : 'text-rose-500'
                                }`}
                              >
                                {isUp ? (
                                  <ArrowUpRight className="w-3 h-3" />
                                ) : (
                                  <ArrowDownRight className="w-3 h-3" />
                                )}
                                {formatPercent(item.change24h)} (1d)
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 -mx-4">
                          <MiniSparkline
                            prices={item.sparkline}
                            positive={isUp}
                            area
                            tone="blue"
                            width={240}
                            height={44}
                            className="w-full h-11"
                          />
                        </div>
                      </motion.button>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            )}
          </section>

          {/* 2. Slim Global Market Strip */}
          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-slate-400">Cryptos:</span>
              <span className="font-mono font-semibold tabular-nums text-blue-500">
                {globalData ? globalData.active_cryptocurrencies.toLocaleString() : '—'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-slate-400">Markets:</span>
              <span className="font-mono font-semibold tabular-nums text-blue-500">
                {globalData ? globalData.markets.toLocaleString() : '—'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-slate-400">Market Cap:</span>
              <span className="font-mono font-semibold tabular-nums text-blue-500">
                {globalData ? formatCompactCurrency(globalMarketCapInCurrency, currency) : '—'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-slate-400">Dominance:</span>
              <span className="font-mono font-semibold tabular-nums text-blue-500">
                {globalData
                  ? `BTC ${globalData.btc_dominance.toFixed(1)}% · ETH ${globalData.eth_dominance.toFixed(1)}% · SOL ${globalData.sol_dominance.toFixed(1)}%`
                  : '—'}
              </span>
            </div>
          </div>

          {/* 3. Main Market Table Card */}
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
            {/* Table Toolbar */}
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              {/* Mode Switcher */}
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'all', label: 'Coins', icon: LayoutGrid },
                    { id: 'solana', label: 'Solana', icon: Layers },
                    { id: 'watchlist', label: 'Watchlist', icon: Star },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = tableScope === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setTableScope(t.id);
                        setTablePage(1);
                      }}
                      className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'rounded-lg text-blue-600 dark:text-blue-400 font-semibold'
                          : 'rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="dashboardTableScope"
                          transition={{ duration: 0.18, ease: EASE_SETTLE }}
                          className="absolute inset-0 rounded-lg bg-blue-600/15"
                        />
                      )}
                      <Icon className="relative z-10 w-3.5 h-3.5" />
                      <span className="relative z-10">{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Search + View All */}
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => {
                      setTableSearch(e.target.value);
                      setTablePage(1);
                    }}
                    placeholder="Search..."
                    className="w-36 sm:w-48 pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={onNavigateMarkets}
                  className="btn-secondary px-3 py-1.5 text-xs rounded-xl"
                >
                  Full Market
                </button>
              </div>
            </div>

            {/* Table Body */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-4 pr-2 w-10"></th>
                    <th className="py-3 px-2 w-8">#</th>
                    <th className="py-3 px-3">Name</th>
                    <th className="py-3 px-3 text-right">Price</th>
                    <th className="py-3 px-3 text-right">24h %</th>
                    <th className="py-3 px-3 text-right hidden sm:table-cell">Market Cap</th>
                    <th className="py-3 px-3 text-right hidden md:table-cell">Last 7 days</th>
                    <th className="py-3 pl-2 pr-4 text-right w-14"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-sm">
                  {loading && pagedCoins.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center">
                        <div className="inline-flex items-center gap-2.5 text-xs text-slate-500">
                          <span>Loading market stream</span>
                          <AnimatedThreeDots variant="wave" size="sm" dotClassName="bg-blue-500" />
                        </div>
                      </td>
                    </tr>
                  ) : pagedCoins.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-500">
                        No cryptocurrencies match the current filter.
                      </td>
                    </tr>
                  ) : (
                    pagedCoins.map((coin, rowIdx) => {
                      const inWatchlist = watchlist.includes(coin.id);
                      const pct24 = coin.price_change_percentage_24h ?? 0;
                      const pct7d = coin.price_change_percentage_7d_in_currency ?? pct24;
                      const isUp = pct24 >= 0;
                      const flash = priceFlashes[coin.id];
                      return (
                        <motion.tr
                          key={coin.id}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.2,
                            delay: rowIdx * 0.03,
                            ease: EASE_SETTLE,
                          }}
                          className={`hover:bg-slate-50 dark:hover:bg-[#151B27] transition-colors ${
                            flash === 'up'
                              ? 'price-flash-up'
                              : flash === 'down'
                                ? 'price-flash-down'
                                : ''
                          }`}
                        >
                          <td className="py-3 pl-4 pr-2">
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.85 }}
                              onClick={() => onToggleWatchlist(coin.id)}
                              aria-label={
                                inWatchlist
                                  ? `Remove ${coin.name} from watchlist`
                                  : `Add ${coin.name} to watchlist`
                              }
                              className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                            >
                              <Star
                                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                                  inWatchlist
                                    ? 'fill-rose-500 text-rose-500 scale-110'
                                    : 'text-slate-400 dark:text-slate-600'
                                }`}
                              />
                            </motion.button>
                          </td>
                          <td className="py-3 px-2 font-mono text-xs tabular-nums text-slate-500">
                            {coin.market_cap_rank}
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => onSelectCoin(coin.id)}
                              className="flex items-center gap-2.5 text-left group"
                            >
                              <CoinLogo
                                src={coin.image}
                                symbol={coin.symbol}
                                name={coin.name}
                                size="sm"
                              />
                              <div>
                                <div className="text-xs font-semibold text-slate-900 dark:text-white group-hover:text-blue-500 transition-colors">
                                  {coin.name}
                                </div>
                                <div className="text-[11px] font-mono uppercase text-slate-500">
                                  {coin.symbol}
                                </div>
                              </div>
                            </button>
                          </td>
                          <td
                            className={`py-3 px-3 text-right text-xs font-mono font-medium tabular-nums text-slate-900 dark:text-white ${
                              flash === 'up'
                                ? 'price-text-up'
                                : flash === 'down'
                                  ? 'price-text-down'
                                  : ''
                            }`}
                          >
                            {formatCurrency(coin.current_price, currency)}
                          </td>
                          <td
                            className={`py-3 px-3 text-right text-xs font-mono font-semibold tabular-nums ${
                              isUp ? 'text-blue-500' : 'text-rose-500'
                            }`}
                          >
                            {formatPercent(pct24)}
                          </td>
                          <td className="py-3 px-3 text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                            {formatCurrency(coin.market_cap, currency).replace(/\.\d+$/, '')}
                          </td>
                          <td className="py-3 px-3 hidden md:table-cell">
                            <div className="flex justify-end">
                              <MiniSparkline
                                prices={coin.sparkline_in_7d?.price}
                                positive={pct7d >= 0}
                                area
                                tone="blue"
                                width={86}
                                height={26}
                              />
                            </div>
                          </td>
                          <td className="py-3 pl-2 pr-4 text-right">
                            <ThreeDotActionMenu
                              ariaLabel={`Actions for ${coin.name}`}
                              items={[
                                {
                                  label: 'Open Analytics',
                                  icon: <BarChart3 className="w-3.5 h-3.5" />,
                                  onClick: () => onSelectCoin(coin.id),
                                  tone: 'accent',
                                },
                                {
                                  label: 'Set Price Alert',
                                  icon: <BellPlus className="w-3.5 h-3.5" />,
                                  onClick: () => onOpenAlertModal(coin),
                                },
                                {
                                  label: inWatchlist ? 'Remove Watchlist' : 'Add to Watchlist',
                                  icon: <Star className="w-3.5 h-3.5" />,
                                  onClick: () => onToggleWatchlist(coin.id),
                                },
                              ]}
                            />
                          </td>
                        </motion.tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500">
              <span className="font-mono tabular-nums">
                {filteredTableCoins.length} assets
              </span>
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeTablePage <= 1}
                  onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                  aria-label="Previous table page"
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {safeTablePage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safeTablePage >= totalPages}
                  onClick={() => setTablePage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next table page"
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT 4 COLUMNS: Market Cap + Alt. Season + Fear & Greed + Top Movers */}
        <div className="xl:col-span-4 space-y-4">
          {/* 1. Market Cap Hero Card */}
          <MotionSection delay={0.04}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={onNavigateMarkets}
                    className="inline-flex items-center gap-1 text-sm font-display font-semibold text-slate-900 dark:text-white hover:text-blue-500 transition-colors"
                  >
                    <span>Market Cap</span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>
                  <div className="mt-2.5 text-lg sm:text-xl font-mono font-bold tabular-nums text-slate-900 dark:text-white truncate">
                    {globalData
                      ? currency === 'btc'
                        ? formatCompactCurrency(globalMarketCapInCurrency, currency)
                        : formatCurrency(globalMarketCapInCurrency, currency).replace(
                            /\.\d+$/,
                            ''
                          )
                      : '—'}
                  </div>
                  {globalData && (
                    <div
                      className={`mt-1 inline-flex items-center gap-1 text-xs font-mono font-semibold tabular-nums ${
                        marketCapUp ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {marketCapUp ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      )}
                      <span>{formatPercent(marketCapChange)}</span>
                    </div>
                  )}
                </div>

                <div className="shrink-0 pt-2">
                  <MiniSparkline
                    prices={btc?.sparkline_in_7d?.price}
                    positive={marketCapUp}
                    area
                    tone="blue"
                    width={104}
                    height={48}
                  />
                </div>
              </div>
            </section>
          </MotionSection>

          {/* 2. Alt. Season Meter Card */}
          <MotionSection delay={0.08}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Alt. Season
                </h2>
                <span className="text-xs font-medium text-blue-500">
                  {altSeason < 40 ? 'Bitcoin Season' : altSeason > 65 ? 'Altcoin Season' : 'Balanced'}
                </span>
              </div>

              <div className="mt-3.5 flex items-center gap-4">
                <div className="shrink-0">
                  <span className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                    {altSeason}
                  </span>
                  <span className="text-xs font-mono text-slate-500 ml-0.5">/100</span>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex justify-between text-[11px] text-slate-500 mb-1.5">
                    <span>Bitcoin</span>
                    <span>Altcoin</span>
                  </div>
                  <div className="relative h-2 rounded-full bg-gradient-to-r from-rose-500 via-amber-400 via-emerald-500 to-blue-500">
                    <motion.div
                      initial={{ left: '50%' }}
                      animate={{ left: `calc(${Math.min(94, Math.max(6, altSeason))}% - 7px)` }}
                      transition={{ duration: 0.6, ease: EASE_SETTLE }}
                      className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-slate-900 shadow"
                    />
                  </div>
                </div>
              </div>
            </section>
          </MotionSection>

          {/* 3. Fear & Greed Ring Gauge Card */}
          <MotionSection delay={0.12}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Fear &amp; Greed
              </h2>

              <div className="mt-3 flex flex-col items-center">
                <div className="relative w-32 h-32 flex items-center justify-center">
                  <svg width="128" height="128" viewBox="0 0 128 128">
                    {/* Track Ring */}
                    <circle
                      cx="64"
                      cy="64"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="7"
                      className="text-slate-200 dark:text-slate-800/80"
                    />
                    {/* Inner Subtle Bezel */}
                    <circle
                      cx="64"
                      cy="64"
                      r="38"
                      fill="currentColor"
                      className="text-slate-50 dark:text-[#0D1119]"
                    />
                    {/* Animated Progress Ring */}
                    <motion.circle
                      cx="64"
                      cy="64"
                      r={ringRadius}
                      fill="none"
                      stroke={sentiment >= 55 ? '#10B981' : sentiment >= 40 ? '#3B82F6' : '#EF4444'}
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={ringCirc}
                      initial={{ strokeDashoffset: ringCirc }}
                      animate={{ strokeDashoffset: ringOffset }}
                      transition={{ duration: 0.75, ease: EASE_SETTLE }}
                      transform="rotate(-90 64 64)"
                    />
                    {/* Tip Dot */}
                    <motion.circle
                      cx={dotX}
                      cy={dotY}
                      r="4"
                      fill="#FFFFFF"
                      stroke={sentiment >= 55 ? '#10B981' : sentiment >= 40 ? '#3B82F6' : '#EF4444'}
                      strokeWidth="2"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.4, delay: 0.35 }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white leading-none">
                      {sentiment}
                    </span>
                    <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {globalData?.fear_greed_label || 'Neutral'}
                    </span>
                  </div>
                </div>

                <p className="mt-3 text-xs text-center text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">
                  Market sentiment is currently{' '}
                  {(globalData?.fear_greed_label || 'Neutral').toLowerCase()} ({sentiment}), derived
                  from 24h capitalization momentum.
                </p>
              </div>
            </section>
          </MotionSection>

          {/* 4. Top Gainers / Losers / Volume Switcher */}
          <MotionSection delay={0.16}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 mb-3.5">
                {(['gainers', 'losers', 'volume'] as const).map((tab) => {
                  const active = moverTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setMoverTab(tab)}
                      className={`relative flex-1 py-1.5 px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'rounded-lg text-slate-900 dark:text-white font-semibold'
                          : 'rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="dashboardMoverTab"
                          transition={{ duration: 0.18, ease: EASE_SETTLE }}
                          className="absolute inset-0 rounded-lg bg-white dark:bg-[#171E2E] shadow-xs"
                        />
                      )}
                      <span className="relative z-10">
                        {tab === 'gainers' ? 'Top Gainers' : tab === 'losers' ? 'Losers' : 'Tradable'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={moverTab}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_SETTLE }}
                  className="divide-y divide-slate-100 dark:divide-slate-800/70"
                >
                  {movers.map((coin) => {
                    const pct = coin.price_change_percentage_24h ?? 0;
                    const isUp = pct >= 0;
                    const flash = priceFlashes[coin.id];
                    return (
                      <motion.button
                        key={coin.id}
                        type="button"
                        whileTap={{ scale: 0.985 }}
                        onClick={() => onSelectCoin(coin.id)}
                        className={`w-full py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#151B27] rounded-lg px-2 transition-colors text-left ${
                          flash === 'up'
                            ? 'price-flash-up'
                            : flash === 'down'
                              ? 'price-flash-down'
                              : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {coin.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                          <span
                            className={`text-xs text-slate-700 dark:text-slate-300 ${
                              flash === 'up'
                                ? 'price-text-up'
                                : flash === 'down'
                                  ? 'price-text-down'
                                  : ''
                            }`}
                          >
                            {formatCurrency(coin.current_price, currency)}
                          </span>
                          <span
                            className={`text-xs font-semibold min-w-[58px] text-right ${
                              isUp ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            {formatPercent(pct)}
                          </span>
                        </div>
                      </motion.button>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </section>
          </MotionSection>
        </div>
      </div>

      <CoinGeckoAttribution />
    </div>
  );
};
