import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Flame,
  Layers,
  RefreshCw,
  Star,
  TrendingUp,
} from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo, MiniSparkline } from '../components/CoinBadge';
import { AnimatedThreeDots, EASE_SETTLE, MotionSection } from '../components/MotionPrimitives';
import { api } from '../services/api';
import { CurrencyCode, MarketCoin, SolanaPool, TrendingCoin } from '../types/crypto';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

interface TrendingTokensViewProps {
  coins: MarketCoin[];
  trending: TrendingCoin[];
  watchlist: string[];
  currency: CurrencyCode;
  priceFlashes: Record<string, 'up' | 'down'>;
  onSelectCoin: (coinId: string) => void;
  onToggleWatchlist: (coinId: string) => void;
  onOpenSolanaAnalytics: (queryOrMint?: string) => void;
}

export const TrendingTokensView: React.FC<TrendingTokensViewProps> = ({
  coins,
  trending,
  watchlist,
  currency,
  priceFlashes,
  onSelectCoin,
  onToggleWatchlist,
  onOpenSolanaAnalytics,
}) => {
  const [pools, setPools] = useState<SolanaPool[]>([]);
  const [poolsLoading, setPoolsLoading] = useState(true);
  const [poolsError, setPoolsError] = useState('');
  const [rankMode, setRankMode] = useState<'volume' | 'momentum' | 'reversal'>('volume');

  useEffect(() => {
    let cancelled = false;
    setPoolsLoading(true);
    setPoolsError('');
    api
      .getSolanaPools('trending')
      .then((res) => {
        if (!cancelled) setPools(res.pools);
      })
      .catch((err) => {
        if (!cancelled) {
          setPools([]);
          setPoolsError(err instanceof Error ? err.message : 'Unable to load Solana DEX pools.');
        }
      })
      .finally(() => {
        if (!cancelled) setPoolsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const coinMap = useMemo(() => new Map(coins.map((c) => [c.id, c])), [coins]);

  // Volume leaders & Trend-change / Momentum detector
  const rankedAssets = useMemo(() => {
    const withMetrics = coins.map((c) => {
      const pct1h = c.price_change_percentage_1h_in_currency ?? 0;
      const pct24 = c.price_change_percentage_24h ?? 0;
      const pct7d = c.price_change_percentage_7d_in_currency ?? 0;
      const turnoverPct = c.market_cap > 0 ? (c.total_volume / c.market_cap) * 100 : 0;

      // Detect trend shifts: 24h diverging from 7d trend or sharp 1h acceleration
      let signal = 'Continuation';
      let signalTone: 'up' | 'down' | 'neutral' = 'neutral';
      if (pct7d < -1 && pct24 > 1.5 && pct1h > 0) {
        signal = 'Bullish Reversal';
        signalTone = 'up';
      } else if (pct7d > 3 && pct24 < -1.5) {
        signal = 'Pullback Shift';
        signalTone = 'down';
      } else if (pct24 > 4 && pct1h > 0.5) {
        signal = 'Breakout Acceleration';
        signalTone = 'up';
      } else if (pct24 < -4 && pct1h < -0.5) {
        signal = 'Downside Pressure';
        signalTone = 'down';
      }

      return {
        coin: c,
        pct1h,
        pct24,
        pct7d,
        turnoverPct,
        signal,
        signalTone,
        shiftScore: Math.abs(pct24 - pct7d / 7) + Math.abs(pct1h) * 2,
      };
    });

    if (rankMode === 'volume') {
      return withMetrics.sort((a, b) => b.coin.total_volume - a.coin.total_volume).slice(0, 15);
    }
    if (rankMode === 'momentum') {
      return withMetrics.sort((a, b) => b.pct24 - a.pct24).slice(0, 15);
    }
    return withMetrics.sort((a, b) => b.shiftScore - a.shiftScore).slice(0, 15);
  }, [coins, rankMode]);

  function refreshPools(): void {
    setPoolsLoading(true);
    setPoolsError('');
    api
      .getSolanaPools('trending')
      .then((res) => setPools(res.pools))
      .catch((err) => {
        setPools([]);
        setPoolsError(err instanceof Error ? err.message : 'Unable to load Solana DEX pools.');
      })
      .finally(() => setPoolsLoading(false));
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <MotionSection>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Flame className="w-5 h-5 text-amber-500" />
              <span>Trending Tokens &amp; Momentum Radar</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Live CoinGecko search popularity, 24h volume leaders, trend-reversal signals, and active Solana DEX pools
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenSolanaAnalytics()}
            className="btn-secondary px-3.5 py-2 text-xs rounded-xl self-start sm:self-auto whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5 text-emerald-500" />
            <span>Deep Solana Pool Charts</span>
          </button>
        </div>
      </MotionSection>

      {/* Popular Search Spotlight (CoinGecko /search/trending) */}
      <MotionSection delay={0.04}>
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Most Searched on CoinGecko (24h)
            </h2>
            <span className="text-xs font-mono text-slate-500">
              {trending.length} trending tokens
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {trending.map((item, idx) => {
              const matched = coinMap.get(item.id);
              const price = matched ? matched.current_price : item.price_usd;
              const pct24 = matched?.price_change_percentage_24h ?? item.price_change_24h_usd ?? 0;
              const isUp = pct24 >= 0;
              const inWatchlist = watchlist.includes(item.id);
              const flash = priceFlashes[item.id];

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: idx * 0.03, ease: EASE_SETTLE }}
                  className={`rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 hover:border-blue-500/60 p-4 flex flex-col justify-between transition-colors ${
                    flash === 'up'
                      ? 'price-flash-up'
                      : flash === 'down'
                        ? 'price-flash-down'
                        : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectCoin(item.id)}
                      className="flex items-center gap-2.5 text-left min-w-0 group"
                    >
                      <CoinLogo
                        src={item.small || matched?.image || ''}
                        symbol={item.symbol}
                        name={item.name}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-display font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-500">
                          {item.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          #{idx + 1} Trending · {(item.symbol || '').toUpperCase()}
                          {item.market_cap_rank ? ` · Rank #${item.market_cap_rank}` : ''}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleWatchlist(item.id)}
                      aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          inWatchlist ? 'fill-amber-400 text-amber-400' : 'text-slate-400'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="mt-3.5 flex items-end justify-between gap-2">
                    <div>
                      <div className="text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {price > 0 ? formatCurrency(price, matched ? currency : 'usd') : '—'}
                      </div>
                      <div
                        className={`mt-0.5 inline-flex items-center gap-0.5 text-xs font-mono font-semibold tabular-nums ${
                          isUp ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {isUp ? (
                          <ArrowUpRight className="w-3 h-3" />
                        ) : (
                          <ArrowDownRight className="w-3 h-3" />
                        )}
                        {formatPercent(pct24)}
                      </div>
                    </div>

                    <div className="text-right text-[11px] font-mono text-slate-500">
                      <div>Vol {item.volume_str}</div>
                      <div>MCap {item.market_cap_str}</div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      </MotionSection>

      {/* Volume Ranking & Trend Shift Detection Table */}
      <MotionSection delay={0.08}>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-500" />
                <span>Activity Ranking &amp; Trend Change Detection</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Compares 1h, 24h, and 7d velocity against 24h volume-to-cap turnover
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'volume', label: 'Volume Leaders' },
                  { id: 'momentum', label: 'Top Momentum' },
                  { id: 'reversal', label: 'Trend Shifts' },
                ] as const
              ).map((tab) => {
                const active = rankMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRankMode(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#171E2E] text-slate-900 dark:text-white font-semibold shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-5 pr-3">Token</th>
                  <th className="py-3 px-3 text-right">Price</th>
                  <th className="py-3 px-3 text-right hidden sm:table-cell">1h %</th>
                  <th className="py-3 px-3 text-right">24h %</th>
                  <th className="py-3 px-3 text-right hidden md:table-cell">7d %</th>
                  <th className="py-3 px-3 text-right">24h Volume</th>
                  <th className="py-3 px-3 text-right hidden lg:table-cell">Vol / MCap</th>
                  <th className="py-3 px-3 hidden md:table-cell">Trend Signal</th>
                  <th className="py-3 pl-2 pr-5 text-right hidden xl:table-cell">7d Curve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                {rankedAssets.map(({ coin, pct1h, pct24, pct7d, turnoverPct, signal, signalTone }) => (
                  <tr
                    key={coin.id}
                    className="hover:bg-slate-50 dark:hover:bg-[#151B27] transition-colors"
                  >
                    <td className="py-3 pl-5 pr-3">
                      <button
                        type="button"
                        onClick={() => onSelectCoin(coin.id)}
                        className="flex items-center gap-2.5 text-left group"
                      >
                        <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-500">
                            {coin.name}
                          </div>
                          <div className="text-[11px] font-mono uppercase text-slate-500">
                            {coin.symbol} · #{coin.market_cap_rank}
                          </div>
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                      {formatCurrency(coin.current_price, currency)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums hidden sm:table-cell ${
                        pct1h >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {formatPercent(pct1h)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                        pct24 >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {formatPercent(pct24)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums hidden md:table-cell ${
                        pct7d >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {formatPercent(pct7d)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatCompactCurrency(coin.total_volume, currency)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500 hidden lg:table-cell">
                      {turnoverPct.toFixed(2)}%
                    </td>
                    <td
                      className={`py-3 px-3 font-medium hidden md:table-cell ${
                        signalTone === 'up'
                          ? 'text-emerald-500'
                          : signalTone === 'down'
                            ? 'text-rose-500'
                            : 'text-slate-500'
                      }`}
                    >
                      {signal}
                    </td>
                    <td className="py-3 pl-2 pr-5 hidden xl:table-cell">
                      <div className="flex justify-end">
                        <MiniSparkline
                          prices={coin.sparkline_in_7d?.price}
                          positive={pct7d >= 0}
                          width={84}
                          height={24}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </MotionSection>

      {/* Trending Solana On-Chain DEX Pools */}
      <MotionSection delay={0.12}>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-500" />
                <span>Trending Solana On-Chain DEX Pools</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live Raydium, Orca, Meteora &amp; PumpSwap pool volume and buy/sell activity
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={refreshPools}
                disabled={poolsLoading}
                className="btn-secondary px-3 py-1.5 text-xs rounded-xl whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${poolsLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenSolanaAnalytics()}
                className="btn-primary px-3 py-1.5 text-xs rounded-xl whitespace-nowrap shrink-0"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Inspect OHLCV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-5 pr-3">Pool Pair / DEX</th>
                  <th className="py-3 px-3 text-right">Price (USD)</th>
                  <th className="py-3 px-3 text-right">1h %</th>
                  <th className="py-3 px-3 text-right">24h %</th>
                  <th className="py-3 px-3 text-right">24h Volume</th>
                  <th className="py-3 px-3 text-right hidden sm:table-cell">Liquidity</th>
                  <th className="py-3 pl-3 pr-5 text-right hidden md:table-cell">24h Txns (B/S)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                {poolsLoading && pools.length === 0 ? (
                  [0, 1, 2, 3, 4].map((rowIdx) => (
                    <tr key={rowIdx} className="animate-pulse">
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-2.5 w-20 rounded bg-slate-100 dark:bg-slate-800/60 mt-1.5" />
                      </td>
                      <td className="py-3.5 px-3"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                      <td className="py-3.5 px-3"><div className="h-3.5 w-12 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                      <td className="py-3.5 px-3"><div className="h-3.5 w-12 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                      <td className="py-3.5 px-3"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                      <td className="py-3.5 px-3 hidden sm:table-cell"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                      <td className="py-3.5 pl-3 pr-5 hidden md:table-cell"><div className="h-3.5 w-20 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                    </tr>
                  ))
                ) : pools.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center space-y-2">
                      <div className="text-slate-500">
                        {poolsError || 'Unable to load live Solana pools right now.'}
                      </div>
                      <button
                        type="button"
                        onClick={refreshPools}
                        className="btn-secondary px-3 py-1.5 text-xs rounded-lg"
                      >
                        Retry DEX Pools
                      </button>
                    </td>
                  </tr>
                ) : (
                  pools.slice(0, 10).map((pool) => (
                    <tr
                      key={pool.address}
                      onClick={() => onOpenSolanaAnalytics(pool.baseTokenMint || pool.address)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#151B27] transition-colors"
                    >
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {pool.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {pool.dex} · {pool.address.slice(0, 6)}…{pool.address.slice(-4)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(pool.priceUsd, 'usd')}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums ${
                          pool.priceChange1hPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatPercent(pool.priceChange1hPct)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                          pool.priceChange24hPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatPercent(pool.priceChange24hPct)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatCompactCurrency(pool.volume24hUsd, 'usd')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 hidden sm:table-cell">
                        {formatCompactCurrency(pool.liquidityUsd, 'usd')}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right font-mono tabular-nums text-slate-500 hidden md:table-cell">
                        <span className="text-emerald-500">{pool.txns24h.buys.toLocaleString()}</span>
                        {' / '}
                        <span className="text-rose-500">{pool.txns24h.sells.toLocaleString()}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </MotionSection>

      <CoinGeckoAttribution />
    </div>
  );
};
