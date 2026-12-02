import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRightLeft, BellPlus, Star } from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo } from '../components/CoinBadge';
import {
  AnimatedThreeDots,
  EASE_SETTLE,
  MotionSection,
} from '../components/MotionPrimitives';
import { api } from '../services/api';
import { CoinDetail, CoinHistoryPoint, CurrencyCode, MarketCoin } from '../types/crypto';
import {
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatSupply,
} from '../utils/formatters';

interface AnalyticsViewProps {
  coins: MarketCoin[];
  selectedCoinId: string;
  watchlist: string[];
  currency: CurrencyCode;
  onSelectCoin: (coinId: string) => void;
  onToggleWatchlist: (coinId: string) => void;
  onOpenAlertModal: (coin: MarketCoin) => void;
}

const COMPARE_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#A855F7'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  coins,
  selectedCoinId,
  watchlist,
  currency,
  onSelectCoin,
  onToggleWatchlist,
  onOpenAlertModal,
}) => {
  const [days, setDays] = useState<'1' | '7' | '30' | '90' | '365'>('30');
  const [chartMode, setChartMode] = useState<'line' | 'volume' | 'range'>('line');
  const [detail, setDetail] = useState<CoinDetail | null>(null);
  const [history, setHistory] = useState<CoinHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);

  // Token converter state
  const [coinAmount, setCoinAmount] = useState('1');

  // Comparison state
  const [compareIds, setCompareIds] = useState<string[]>(['bitcoin', 'ethereum', 'solana']);
  const [compareData, setCompareData] = useState<
    Array<{ dateLabel: string; [coinId: string]: string | number }>
  >([]);
  const [compareLoading, setCompareLoading] = useState(false);

  const activeMarketCoin = useMemo(
    () => coins.find((c) => c.id === selectedCoinId) || coins[0],
    [coins, selectedCoinId]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.getCoinDetail(selectedCoinId, currency),
      api.getCoinHistory(selectedCoinId, days, currency),
    ])
      .then(([d, h]) => {
        if (cancelled) return;
        setDetail(d);
        setHistory(h.points);
      })
      .catch(() => {
        // Handled cleanly with fallback state
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCoinId, days, currency]);

  useEffect(() => {
    if (compareIds.length === 0) {
      setCompareData([]);
      return;
    }
    let cancelled = false;
    setCompareLoading(true);
    api
      .compareCoins(compareIds, days, currency)
      .then(({ series }) => {
        if (cancelled || series.length === 0) return;
        const baseLen = Math.min(...series.map((s) => s.history.length));
        if (baseLen === 0) {
          setCompareData([]);
          return;
        }
        const merged: Array<{ dateLabel: string; [coinId: string]: string | number }> = [];
        for (let i = 0; i < baseLen; i++) {
          const row: { dateLabel: string; [coinId: string]: string | number } = {
            dateLabel: series[0].history[i].dateLabel,
          };
          for (const s of series) {
            const startPrice = s.history[0]?.price || 1;
            const currPrice = s.history[i]?.price || startPrice;
            row[s.id] = Number((((currPrice - startPrice) / startPrice) * 100).toFixed(2));
          }
          merged.push(row);
        }
        setCompareData(merged);
      })
      .catch(() => {
        if (!cancelled) setCompareData([]);
      })
      .finally(() => {
        if (!cancelled) setCompareLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [compareIds, days, currency]);

  const stats = useMemo(() => {
    if (history.length === 0) {
      return { min: 0, max: 0, avg: 0, changePct: 0, volatilityPct: 0 };
    }
    const prices = history.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const avg = prices.reduce((sum, p) => sum + p, 0) / prices.length;
    const first = prices[0] || 1;
    const last = prices[prices.length - 1] || first;
    const changePct = ((last - first) / first) * 100;
    const volatilityPct = min > 0 ? ((max - min) / min) * 100 : 0;
    return { min, max, avg, changePct, volatilityPct };
  }, [history]);

  const currentPrice = detail?.current_price ?? activeMarketCoin?.current_price ?? 0;
  const high24 = detail?.high_24h || activeMarketCoin?.high_24h || currentPrice;
  const low24 = detail?.low_24h || activeMarketCoin?.low_24h || currentPrice;
  const range24Pos =
    high24 > low24 ? Math.max(0, Math.min(100, ((currentPrice - low24) / (high24 - low24)) * 100)) : 50;
  const athVal = detail?.ath ?? activeMarketCoin?.ath ?? 0;
  const athDrawdownPct = athVal > 0 ? ((currentPrice - athVal) / athVal) * 100 : 0;

  const parsedQty = parseFloat(coinAmount) || 0;
  const convertedValue = parsedQty * currentPrice;
  const inWatchlist = watchlist.includes(selectedCoinId);

  const compareMetrics = useMemo(() => {
    const latestRow = compareData.length > 0 ? compareData[compareData.length - 1] : null;
    return compareIds.map((id, idx) => {
      const coin = coins.find((c) => c.id === id);
      const periodReturn = latestRow && typeof latestRow[id] === 'number' ? Number(latestRow[id]) : null;
      return {
        id,
        color: COMPARE_COLORS[idx % COMPARE_COLORS.length],
        coin,
        periodReturn,
      };
    });
  }, [compareIds, coins, compareData]);

  function toggleCompareCoin(id: string): void {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((c) => c !== id) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }

  return (
    <div className="space-y-6">
      {/* Coin Selector Strip */}
      <MotionSection>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedCoinId}
              onChange={(e) => onSelectCoin(e.target.value)}
              aria-label="Select cryptocurrency to analyze"
              className="px-3.5 py-2 text-sm font-medium rounded-lg bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            >
              {coins.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.market_cap_rank} {c.name} ({c.symbol.toUpperCase()})
                </option>
              ))}
            </select>

            <div className="hidden sm:flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#12161F] border border-slate-200 dark:border-slate-800">
              {['bitcoin', 'ethereum', 'solana', 'jupiter-exchange-solana', 'chainlink'].map((id) => {
                const found = coins.find((c) => c.id === id);
                if (!found) return null;
                const active = selectedCoinId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectCoin(id)}
                    className={`relative px-2.5 py-1 text-xs font-mono uppercase transition-colors ${
                      active
                        ? 'rounded text-slate-900 dark:text-white font-semibold'
                        : 'rounded text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="analyticsCoinPill"
                        transition={{ duration: 0.18, ease: EASE_SETTLE }}
                        className="absolute inset-0 rounded bg-white dark:bg-blue-600 shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{found.symbol}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleWatchlist(selectedCoinId)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                inWatchlist
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#12161F] text-slate-700 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${inWatchlist ? 'fill-amber-400 text-amber-400' : ''}`} />
              {inWatchlist ? 'Watchlisted' : 'Add to Watchlist'}
            </button>

            {activeMarketCoin && (
              <button
                type="button"
                onClick={() => onOpenAlertModal(activeMarketCoin)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap"
              >
                <BellPlus className="w-3.5 h-3.5" />
                Set Price Alert
              </button>
            )}
          </div>
        </div>
      </MotionSection>

      {/* Main Historical Price Chart Card */}
      <MotionSection delay={0.05}>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-3.5">
            <CoinLogo
              src={detail?.image || activeMarketCoin?.image}
              symbol={detail?.symbol || activeMarketCoin?.symbol || 'BTC'}
              name={detail?.name}
              size="lg"
            />
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-base font-display text-slate-900 dark:text-white">
                  {detail?.name || activeMarketCoin?.name}
                </span>
                <span className="font-mono uppercase">{detail?.symbol || activeMarketCoin?.symbol}</span>
                <span aria-hidden="true">·</span>
                <span>Rank #{detail?.market_cap_rank || activeMarketCoin?.market_cap_rank}</span>
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(currentPrice, currency)}
                </span>
                <span
                  className={`text-sm font-mono font-semibold tabular-nums ${
                    (detail?.price_change_24h_pct ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {formatPercent(detail?.price_change_24h_pct ?? activeMarketCoin?.price_change_percentage_24h)} (24h)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Chart Mode Switcher */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14]">
              {(
                [
                  { id: 'line', label: 'Line' },
                  { id: 'volume', label: 'Volume' },
                  { id: 'range', label: 'High/Low' },
                ] as const
              ).map((m) => {
                const active = chartMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setChartMode(m.id)}
                    className={`relative px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'rounded-md text-slate-900 dark:text-white'
                        : 'rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="analyticsChartMode"
                        transition={{ duration: 0.18, ease: EASE_SETTLE }}
                        className="absolute inset-0 rounded-md bg-white dark:bg-slate-800 shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Timeframe Switcher */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14]">
              {(
                [
                  { id: '1', label: '24H' },
                  { id: '7', label: '7D' },
                  { id: '30', label: '30D' },
                  { id: '90', label: '90D' },
                  { id: '365', label: '1Y' },
                ] as const
              ).map((tf) => {
                const active = days === tf.id;
                return (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setDays(tf.id)}
                    className={`relative px-2.5 py-1.5 text-xs font-mono font-medium transition-colors ${
                      active
                        ? 'rounded-md text-white'
                        : 'rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="analyticsTimeframe"
                        transition={{ duration: 0.18, ease: EASE_SETTLE }}
                        className="absolute inset-0 rounded-md bg-blue-600 shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{tf.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Period Min / Max / Avg / Return Callout Row */}
        <div className="mt-4 mb-2 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500 dark:text-slate-400">
            <span>
              Period High:{' '}
              <strong className="font-mono tabular-nums text-emerald-500">
                {formatCurrency(stats.max, currency)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Period Low:{' '}
              <strong className="font-mono tabular-nums text-rose-500">
                {formatCurrency(stats.min, currency)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Avg:{' '}
              <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {formatCurrency(stats.avg, currency)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Spread:{' '}
              <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {stats.volatilityPct.toFixed(1)}%
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono tabular-nums text-xs">
            <span className={stats.changePct >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
              Period {formatPercent(stats.changePct)}
            </span>
            <span className={(detail?.price_change_7d_pct ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
              7D {formatPercent(detail?.price_change_7d_pct)}
            </span>
            <span className={(detail?.price_change_30d_pct ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
              30D {formatPercent(detail?.price_change_30d_pct)}
            </span>
          </div>
        </div>

        {/* Chart Area */}
        <div className="h-[340px] w-full mt-2">
          {loading ? (
            <div className="w-full h-full rounded-lg bg-slate-100/70 dark:bg-slate-800/30 flex items-center justify-center gap-2.5 text-xs text-slate-500">
              <span>Loading chart telemetry</span>
              <AnimatedThreeDots variant="wave" size="sm" dotClassName="bg-blue-500" />
            </div>
          ) : chartMode === 'volume' ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactCurrency(v, currency)}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                  formatter={(value) => [formatCompactCurrency(Number(value ?? 0), currency), 'Volume']}
                />
                <Bar dataKey="volume" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : chartMode === 'range' ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => formatCurrency(v, currency)}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={80}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                  formatter={(value, name) => [formatCurrency(Number(value ?? 0), currency), String(name ?? '')]}
                />
                <Line type="monotone" dataKey="high" name="High" stroke="#10B981" strokeWidth={1.75} dot={false} />
                <Line type="monotone" dataKey="close" name="Close" stroke="#3B82F6" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="low" name="Low" stroke="#EF4444" strokeWidth={1.75} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <defs>
                  <linearGradient id="priceAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => formatCurrency(v, currency)}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={80}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                  formatter={(value) => [formatCurrency(Number(value ?? 0), currency), 'Price']}
                />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke="#3B82F6"
                  strokeWidth={2.2}
                  fill="url(#priceAreaGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
      </MotionSection>

      {/* Bottom Grid: Converter & Fundamentals (Left) + Multi-Coin Comparison (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Converter + Fundamentals */}
        <MotionSection delay={0.1} className="lg:col-span-5 space-y-6">
          {/* Converter */}
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
            <div className="flex items-center gap-2 mb-4">
              <ArrowRightLeft className="w-4 h-4 text-blue-500" />
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Instant Converter
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 flex items-center justify-between gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={coinAmount}
                  onChange={(e) => setCoinAmount(e.target.value)}
                  className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none"
                />
                <span className="text-xs font-mono uppercase font-semibold text-slate-500">
                  {detail?.symbol || activeMarketCoin?.symbol || 'BTC'}
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white truncate">
                  {formatCurrency(convertedValue, currency)}
                </span>
                <span className="text-xs font-mono uppercase font-semibold text-slate-500">
                  {currency}
                </span>
              </div>
            </div>
          </section>

          {/* Fundamental Metrics Grid */}
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Fundamental Info &amp; Statistics
              </h2>
              {athVal > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  ATH Drawdown:{' '}
                  <strong className={athDrawdownPct >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                    {formatPercent(athDrawdownPct)}
                  </strong>
                </span>
              )}
            </div>

            {/* 24h High / Low Range Indicator */}
            <div className="rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200/80 dark:border-slate-800/80 p-3">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mb-1.5">
                <span>24h Low {formatCurrency(low24, currency)}</span>
                <span className="text-slate-700 dark:text-slate-200 font-semibold">24h Range</span>
                <span>24h High {formatCurrency(high24, currency)}</span>
              </div>
              <div className="relative h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500"
                  style={{ width: `${range24Pos}%` }}
                />
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-xs">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Market Cap</dt>
                <dd className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCompactCurrency(detail?.market_cap ?? activeMarketCoin?.market_cap, currency)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Circulating Supply</dt>
                <dd className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatSupply(detail?.circulating_supply ?? activeMarketCoin?.circulating_supply)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Fully Diluted Valuation</dt>
                <dd className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCompactCurrency(detail?.fdv ?? activeMarketCoin?.fully_diluted_valuation, currency)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Total Supply</dt>
                <dd className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatSupply(detail?.total_supply ?? activeMarketCoin?.total_supply)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">24h Trading Volume</dt>
                <dd className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCompactCurrency(detail?.total_volume ?? activeMarketCoin?.total_volume, currency)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">All-Time High</dt>
                <dd className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(detail?.ath ?? activeMarketCoin?.ath, currency)}
                </dd>
              </div>
            </dl>
          </section>
        </MotionSection>

        {/* Multi-Coin Performance Comparison */}
        <MotionSection delay={0.14} className="lg:col-span-7">
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Multi-Asset Comparison (% Return)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Compare up to 4 assets side-by-side over the active timeframe
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {Array.from(
                  new Set([
                    'bitcoin',
                    'ethereum',
                    'solana',
                    'ripple',
                    'chainlink',
                    ...compareIds,
                  ])
                )
                  .slice(0, 6)
                  .map((id) => {
                    const active = compareIds.includes(id);
                    const found = coins.find((c) => c.id === id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleCompareCoin(id)}
                        className={`px-2.5 py-1 text-xs font-mono uppercase border transition-colors ${
                          active
                            ? 'rounded-md bg-slate-900 dark:bg-slate-800 text-white border-blue-500/60'
                            : 'rounded-md border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {found?.symbol || id.slice(0, 4)}
                        {active && (
                          <span
                            className="ml-1.5 inline-block w-2 h-2 rounded-full"
                            style={{
                              backgroundColor:
                                COMPARE_COLORS[compareIds.indexOf(id) % COMPARE_COLORS.length],
                            }}
                          />
                        )}
                      </button>
                    );
                  })}

                <select
                  value=""
                  aria-label="Add cryptocurrency to comparison"
                  onChange={(e) => {
                    if (e.target.value) {
                      toggleCompareCoin(e.target.value);
                    }
                  }}
                  className="px-2 py-1 text-xs rounded-md bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 focus:outline-none focus:border-blue-500"
                >
                  <option value="">+ Add coin</option>
                  {coins
                    .filter((c) => !compareIds.includes(c.id))
                    .slice(0, 40)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.symbol.toUpperCase()} — {c.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="h-[250px] w-full">
              {compareLoading ? (
                <div className="w-full h-full rounded-lg bg-slate-100/70 dark:bg-slate-800/30 flex items-center justify-center gap-2.5 text-xs text-slate-500">
                  <span>Computing comparison series</span>
                  <AnimatedThreeDots variant="wave" size="sm" dotClassName="bg-blue-500" />
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={compareData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={54}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#1E293B',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                      formatter={(val, name) => {
                        const num = Number(val ?? 0);
                        return [
                          `${num > 0 ? '+' : ''}${num}%`,
                          String(name ?? '').toUpperCase(),
                        ];
                      }}
                    />
                    {compareIds.map((id, i) => (
                      <Line
                        key={id}
                        type="monotone"
                        dataKey={id}
                        stroke={COMPARE_COLORS[i % COMPARE_COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Side-by-Side Comparison Metrics Table */}
            <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800/80 pt-3">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800/70">
                    <th className="py-2 pr-3">Asset</th>
                    <th className="py-2 px-2 text-right">Price</th>
                    <th className="py-2 px-2 text-right hidden sm:table-cell">1h %</th>
                    <th className="py-2 px-2 text-right">24h %</th>
                    <th className="py-2 px-2 text-right">Period</th>
                    <th className="py-2 pl-2 text-right hidden md:table-cell">Market Cap</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {compareMetrics.map(({ id, color, coin, periodReturn }) => {
                    const pct1h = coin?.price_change_percentage_1h_in_currency ?? 0;
                    const pct24 = coin?.price_change_percentage_24h ?? 0;
                    return (
                      <tr key={id} className="hover:bg-slate-50 dark:hover:bg-[#151B27] transition-colors">
                        <td className="py-2 pr-3">
                          <button
                            type="button"
                            onClick={() => onSelectCoin(id)}
                            className="flex items-center gap-2 text-left group"
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: color }}
                            />
                            {coin && (
                              <CoinLogo
                                src={coin.image}
                                symbol={coin.symbol}
                                name={coin.name}
                                size="sm"
                              />
                            )}
                            <span className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-500">
                              {coin?.name || id}
                            </span>
                            <span className="font-mono uppercase text-[10px] text-slate-500">
                              {coin?.symbol || ''}
                            </span>
                          </button>
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                          {coin ? formatCurrency(coin.current_price, currency) : '—'}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums hidden sm:table-cell ${
                            pct1h >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {coin ? formatPercent(pct1h) : '—'}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                            pct24 >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {coin ? formatPercent(pct24) : '—'}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                            (periodReturn ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {periodReturn !== null ? formatPercent(periodReturn) : '—'}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 hidden md:table-cell">
                          {coin ? formatCompactCurrency(coin.market_cap, currency) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </MotionSection>
      </div>

      <CoinGeckoAttribution />
    </div>
  );
};
