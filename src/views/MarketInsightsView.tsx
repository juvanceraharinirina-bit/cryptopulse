import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Compass,
  FileText,
  Layers,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo } from '../components/CoinBadge';
import { MotionSection } from '../components/MotionPrimitives';
import { api } from '../services/api';
import {
  CurrencyCode,
  GlobalMarketData,
  MarketCategory,
  MarketCoin,
  SolanaNarrativesResponse,
} from '../types/crypto';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

interface MarketInsightsViewProps {
  coins: MarketCoin[];
  globalData: GlobalMarketData | null;
  currency: CurrencyCode;
  onSelectCoin: (coinId: string) => void;
  onOpenReports: () => void;
}

const INDICATOR_GUIDE = [
  {
    name: 'BTC / ETH / SOL Dominance',
    formula: 'Asset Market Cap / Total Crypto Market Cap',
    meaning:
      'Measures capital concentration. Falling BTC dominance alongside rising total cap signals rotational appetite into Layer-1s such as Solana and mid-cap sectors.',
  },
  {
    name: 'Altcoin Season Index (0–100)',
    formula: 'Scaled inverse of BTC market share',
    meaning:
      'Values below 40 indicate Bitcoin-led defensive flows. Above 65 signals broad altcoin outperformance across DeFi, meme, and Layer-1 tokens.',
  },
  {
    name: 'Market Sentiment Index',
    formula: '24h Cap Momentum Composite',
    meaning:
      'Tracks short-term risk appetite from Extreme Fear (capitulation risk) to Extreme Greed (overheated leverage and high turnover).',
  },
  {
    name: 'Volume-to-MCap Turnover (%)',
    formula: '24h Spot & Perp Volume / Market Cap',
    meaning:
      'Highlights real liquidity velocity. High turnover (>15%) flags active price discovery or catalyst-driven breakouts.',
  },
];

export const MarketInsightsView: React.FC<MarketInsightsViewProps> = ({
  coins,
  globalData,
  currency,
  onSelectCoin,
  onOpenReports,
}) => {
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [catLoading, setCatLoading] = useState(true);
  const [catError, setCatError] = useState('');
  const [narrativesData, setNarrativesData] = useState<SolanaNarrativesResponse | null>(null);
  const [narrativesLoading, setNarrativesLoading] = useState(true);
  const [narrativesError, setNarrativesError] = useState('');
  const [horizon, setHorizon] = useState<'24h' | '7d'>('24h');

  function loadCategories(): void {
    setCatLoading(true);
    setCatError('');
    api
      .getMarketCategories()
      .then((res) => setCategories(res.categories))
      .catch((err) => {
        setCategories([]);
        setCatError(err instanceof Error ? err.message : 'Unable to load sector categories.');
      })
      .finally(() => setCatLoading(false));
  }

  function loadNarratives(): void {
    setNarrativesLoading(true);
    setNarrativesError('');
    api
      .getSolanaNarratives()
      .then((res) => setNarrativesData(res))
      .catch((err) => {
        setNarrativesData(null);
        setNarrativesError(
          err instanceof Error ? err.message : 'Unable to load Solana narrative rotation.'
        );
      })
      .finally(() => setNarrativesLoading(false));
  }

  useEffect(() => {
    loadCategories();
    loadNarratives();
  }, []);

  // Market breadth & Gainers/Losers
  const breadth = useMemo(() => {
    if (coins.length === 0) {
      return {
        advancing: 0,
        declining: 0,
        avgChange: 0,
        topGainers: [] as MarketCoin[],
        topLosers: [] as MarketCoin[],
      };
    }
    const getPct = (c: MarketCoin) =>
      horizon === '7d'
        ? (c.price_change_percentage_7d_in_currency ?? c.price_change_percentage_24h ?? 0)
        : (c.price_change_percentage_24h ?? 0);

    let advancing = 0;
    let sum = 0;
    for (const c of coins) {
      const p = getPct(c);
      if (p >= 0) advancing += 1;
      sum += p;
    }

    const sorted = [...coins].sort((a, b) => getPct(b) - getPct(a));
    return {
      advancing,
      declining: coins.length - advancing,
      avgChange: sum / coins.length,
      topGainers: sorted.slice(0, 5),
      topLosers: sorted.slice(-5).reverse(),
    };
  }, [coins, horizon]);

  const sectorChartData = useMemo(
    () =>
      categories.slice(0, 10).map((cat) => ({
        name: cat.name.length > 18 ? `${cat.name.slice(0, 17)}…` : cat.name,
        fullName: cat.name,
        change24h: Number(cat.marketCapChange24h.toFixed(2)),
        marketCap: cat.marketCap,
        volume24h: cat.volume24h,
      })),
    [categories]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <MotionSection>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-blue-500" />
              <span>Market Insights &amp; Sector Intelligence</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Sector rotation analysis, market breadth across daily &amp; weekly horizons, and quantitative indicator definitions
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#12161F] border border-slate-200 dark:border-slate-800">
              {(['24h', '7d'] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHorizon(h)}
                  className={`px-3 py-1.5 text-xs font-mono uppercase rounded-lg transition-colors ${
                    horizon === h
                      ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white font-semibold shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {h === '24h' ? 'Daily (24h)' : 'Weekly (7d)'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenReports}
              className="btn-primary px-3.5 py-2 text-xs rounded-xl whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Generate AI Report</span>
            </button>
          </div>
        </div>
      </MotionSection>

      {/* Market Structure Summary Row */}
      <MotionSection delay={0.04}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Market Breadth ({(horizon || '24h').toUpperCase()})
            </div>
            <div className="mt-2 flex items-baseline gap-2 font-mono font-bold tabular-nums text-lg">
              <span className="text-emerald-500">{breadth.advancing} Up</span>
              <span className="text-slate-400 text-xs">/</span>
              <span className="text-rose-500">{breadth.declining} Down</span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-500">
              Mean change: {formatPercent(breadth.avgChange)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">24h Global Volume</div>
            <div className="mt-2 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
              {globalData
                ? formatCompactCurrency(
                    globalData.total_volume?.[currency] ?? globalData.total_volume_usd,
                    currency
                  )
                : '—'}
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-500">
              Across {globalData ? globalData.markets.toLocaleString() : '—'} exchanges
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Sentiment &amp; Alt Season
            </div>
            <div className="mt-2 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
              {globalData ? `${globalData.fear_greed_index}/100` : '—'}{' '}
              <span className="text-xs font-sans font-medium text-blue-500">
                {globalData?.fear_greed_label || ''}
              </span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-500">
              Alt Season Index: {globalData ? `${globalData.alt_season_index}/100` : '—'}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Capital Share (BTC / SOL)
            </div>
            <div className="mt-2 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
              {globalData ? `${globalData.btc_dominance.toFixed(1)}%` : '—'}
              <span className="text-slate-400 mx-1.5 text-sm">/</span>
              <span className="text-emerald-500">
                {globalData ? `${globalData.sol_dominance.toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-500">
              ETH share: {globalData ? `${globalData.eth_dominance.toFixed(1)}%` : '—'}
            </div>
          </div>
        </div>
      </MotionSection>

      {/* Solana Narrative Rotation (Weekly Ecosystem Market Share Shifts) */}
      <MotionSection delay={0.06}>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-500" />
                <span>Solana Narrative Rotation (Weekly Market Share)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Identifies which Solana ecosystem sectors gain or lose market cap share each week (7d rotation in basis points)
              </p>
            </div>

            {narrativesData && (
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-slate-500 dark:text-slate-400">Weekly Leader:</span>
                  <strong className="font-semibold text-emerald-500">
                    {narrativesData.leaderNarrative}
                  </strong>
                </div>
                <div className="inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <span className="text-slate-500 dark:text-slate-400">Weekly Laggard:</span>
                  <strong className="font-semibold text-rose-500">
                    {narrativesData.laggardNarrative}
                  </strong>
                </div>
              </div>
            )}
          </div>

          {narrativesLoading ? (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-2">
              <div className="xl:col-span-5 h-60 rounded-lg bg-slate-100/70 dark:bg-slate-800/35 animate-pulse" />
              <div className="xl:col-span-7 space-y-3 py-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-9 rounded bg-slate-100/70 dark:bg-slate-800/35 animate-pulse" />
                ))}
              </div>
            </div>
          ) : narrativesError || !narrativesData || narrativesData.narratives.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-center text-xs text-slate-500">
              <span>{narrativesError || 'Solana narrative rotation metrics temporarily unavailable.'}</span>
              <button
                type="button"
                onClick={loadNarratives}
                className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Narratives</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Weekly Share Delta Bar Chart (5 cols) */}
              <div className="xl:col-span-5 pt-1 xl:pr-5 xl:border-r border-slate-200/80 dark:border-slate-800/80">
                <div className="text-xs font-semibold text-slate-900 dark:text-white mb-1">
                  7-Day Ecosystem Share Delta (bps)
                </div>
                <p className="text-[11px] text-slate-500 mb-3">
                  100 bps = 1.00% of total Solana ecosystem market cap
                </p>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={narrativesData.narratives}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" horizontal={false} />
                      <XAxis
                        type="number"
                        tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}`}
                        tick={{ fill: '#64748B', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={126}
                        tick={{ fill: '#94A3B8', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          borderColor: '#1E293B',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: '#F8FAFC',
                        }}
                        formatter={(val) => [
                          `${Number(val ?? 0) > 0 ? '+' : ''}${val} bps`,
                          '7D Share Shift',
                        ]}
                      />
                      <Bar dataKey="weeklyShareDeltaBps" radius={[0, 4, 4, 0]}>
                        {narrativesData.narratives.map((n) => (
                          <Cell
                            key={n.id}
                            fill={n.weeklyShareDeltaBps >= 0 ? '#10B981' : '#EF4444'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Narrative Table (7 cols) */}
              <div className="xl:col-span-7 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pl-4 pr-3">Narrative Sector &amp; Leaders</th>
                      <th className="py-2.5 px-2.5 text-right">Share</th>
                      <th className="py-2.5 px-2.5 text-right">7D Shift</th>
                      <th className="py-2.5 px-2.5 text-right">7D Return</th>
                      <th className="py-2.5 pl-2.5 pr-4 text-right">Signal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {narrativesData.narratives.map((nar) => (
                      <tr key={nar.id} className="hover:bg-slate-50 dark:hover:bg-[#151B27]">
                        <td className="py-3 pl-4 pr-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {nar.name}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {nar.topTokens.map((tok) => (
                              <button
                                key={tok.id}
                                type="button"
                                onClick={() => onSelectCoin(tok.id)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-[10px] font-mono hover:border-blue-500 transition-colors"
                              >
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  {tok.symbol}
                                </span>
                                <span
                                  className={
                                    tok.change7dPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                                  }
                                >
                                  {formatPercent(tok.change7dPct)}
                                </span>
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                          <div>{nar.sharePct.toFixed(1)}%</div>
                          <div className="text-[10px] text-slate-500">
                            {formatCompactCurrency(nar.marketCapUsd, 'usd')}
                          </div>
                        </td>
                        <td
                          className={`py-3 px-2.5 text-right font-mono font-semibold tabular-nums ${
                            nar.weeklyShareDeltaBps > 0
                              ? 'text-emerald-500'
                              : nar.weeklyShareDeltaBps < 0
                                ? 'text-rose-500'
                                : 'text-slate-500'
                          }`}
                        >
                          {nar.weeklyShareDeltaBps > 0 ? '+' : ''}
                          {nar.weeklyShareDeltaBps} bps
                        </td>
                        <td
                          className={`py-3 px-2.5 text-right font-mono font-semibold tabular-nums ${
                            nar.weeklyReturnPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {formatPercent(nar.weeklyReturnPct)}
                        </td>
                        <td className="py-3 pl-2.5 pr-4 text-right">
                          <span
                            className={`inline-flex items-center justify-end gap-1.5 text-[11px] font-mono font-semibold whitespace-nowrap ${
                              nar.rotationSignal === 'Gaining Share'
                                ? 'text-emerald-500'
                                : nar.rotationSignal === 'Losing Share'
                                  ? 'text-rose-500'
                                  : 'text-slate-500'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                nar.rotationSignal === 'Gaining Share'
                                  ? 'bg-emerald-500'
                                  : nar.rotationSignal === 'Losing Share'
                                    ? 'bg-rose-500'
                                    : 'bg-slate-400'
                              }`}
                            />
                            <span>{nar.rotationSignal}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </MotionSection>

      {/* Sector Comparison Chart + Table */}
      <MotionSection delay={0.08}>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Sector Performance Comparison (24h Capitalization Change)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live CoinGecko sector categories ranked by market capitalization
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500">
              {categories.length} active sectors
            </span>
          </div>

          {catLoading ? (
            <div className="space-y-4">
              <div className="h-56 w-full rounded-lg bg-slate-100/70 dark:bg-slate-800/35 animate-pulse" />
              <div className="space-y-2.5 pt-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-8 rounded bg-slate-100/70 dark:bg-slate-800/35 animate-pulse" />
                ))}
              </div>
            </div>
          ) : catError || sectorChartData.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-center text-xs text-slate-500">
              <span>{catError || 'Sector metrics temporarily unavailable from CoinGecko.'}</span>
              <button
                type="button"
                onClick={loadCategories}
                className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Sectors</span>
              </button>
            </div>
          ) : (
            <>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sectorChartData} margin={{ top: 8, right: 12, left: 0, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#64748B', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      angle={-20}
                      textAnchor="end"
                      interval={0}
                      height={54}
                    />
                    <YAxis
                      tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#1E293B',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                      formatter={(val) => [`${Number(val ?? 0) >= 0 ? '+' : ''}${val}%`, '24h Change']}
                    />
                    <Bar dataKey="change24h" radius={[4, 4, 0, 0]}>
                      {sectorChartData.map((entry) => (
                        <Cell
                          key={entry.fullName}
                          fill={entry.change24h >= 0 ? '#10B981' : '#EF4444'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800/80 pt-3">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800/70">
                      <th className="py-2.5 pr-3">Sector</th>
                      <th className="py-2.5 px-3 text-right">Market Cap</th>
                      <th className="py-2.5 px-3 text-right">24h %</th>
                      <th className="py-2.5 pl-3 text-right hidden sm:table-cell">24h Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {categories.slice(0, 12).map((cat) => (
                      <tr key={cat.id} className="hover:bg-slate-50 dark:hover:bg-[#151B27]">
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                          {cat.name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCompactCurrency(cat.marketCap, 'usd')}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums ${
                            cat.marketCapChange24h >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {formatPercent(cat.marketCapChange24h)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-500 hidden sm:table-cell">
                          {formatCompactCurrency(cat.volume24h, 'usd')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </MotionSection>

      {/* Major Gainers vs Losers Detection */}
      <MotionSection delay={0.12}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-500" />
                <span>Significant Gainers ({(horizon || '24h').toUpperCase()})</span>
              </h2>
              <span className="text-[11px] font-mono text-emerald-500">Top 5 Outperformers</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {breadth.topGainers.map((coin) => {
                const pct =
                  horizon === '7d'
                    ? (coin.price_change_percentage_7d_in_currency ?? coin.price_change_percentage_24h ?? 0)
                    : (coin.price_change_percentage_24h ?? 0);
                return (
                  <button
                    key={coin.id}
                    type="button"
                    onClick={() => onSelectCoin(coin.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#151B27] rounded-lg px-2 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {coin.name}
                        </div>
                        <div className="text-[11px] font-mono uppercase text-slate-500">
                          {coin.symbol} · Vol {formatCompactCurrency(coin.total_volume, currency)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(coin.current_price, currency)}
                      </div>
                      <div className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-500">
                        <ArrowUpRight className="w-3 h-3" />
                        {formatPercent(pct)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-rose-500" />
                <span>Significant Drawdowns ({(horizon || '24h').toUpperCase()})</span>
              </h2>
              <span className="text-[11px] font-mono text-rose-500">Top 5 Laggards</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {breadth.topLosers.map((coin) => {
                const pct =
                  horizon === '7d'
                    ? (coin.price_change_percentage_7d_in_currency ?? coin.price_change_percentage_24h ?? 0)
                    : (coin.price_change_percentage_24h ?? 0);
                return (
                  <button
                    key={coin.id}
                    type="button"
                    onClick={() => onSelectCoin(coin.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#151B27] rounded-lg px-2 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {coin.name}
                        </div>
                        <div className="text-[11px] font-mono uppercase text-slate-500">
                          {coin.symbol} · Vol {formatCompactCurrency(coin.total_volume, currency)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(coin.current_price, currency)}
                      </div>
                      <div className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-500">
                        <ArrowDownRight className="w-3 h-3" />
                        {formatPercent(pct)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </MotionSection>

      {/* Indicator Explanations */}
      <MotionSection delay={0.16}>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
          <div className="flex items-center gap-2 mb-4">
            <BookOpen className="w-4 h-4 text-blue-500" />
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Indicator Reference Guide
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 border-t border-slate-200/80 dark:border-slate-800/80 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80 -mx-5 -mb-5">
            {INDICATOR_GUIDE.map((ind, idx) => (
              <div
                key={ind.name}
                className={`p-5 ${idx >= 2 ? 'md:border-t md:border-slate-200/80 dark:md:border-slate-800/80' : ''}`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {ind.name}
                </div>
                <div className="text-[11px] font-mono text-blue-500 mt-0.5">{ind.formula}</div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                  {ind.meaning}
                </p>
              </div>
            ))}
          </div>
        </section>
      </MotionSection>

      <CoinGeckoAttribution />
    </div>
  );
};
