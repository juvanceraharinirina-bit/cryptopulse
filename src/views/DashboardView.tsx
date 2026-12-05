import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BellPlus,
  ChevronRight,
  Compass,
  FileText,
  Layers,
  LayoutGrid,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo, MiniSparkline } from '../components/CoinBadge';
import {
  EASE_SETTLE,
  MotionSection,
  ThreeDotActionMenu,
} from '../components/MotionPrimitives';
import { api } from '../services/api';
import {
  AiMarketReport,
  CurrencyCode,
  GlobalMarketData,
  MarketCoin,
  SolanaNarrativesResponse,
  TokenSurvivalSummary,
  TrendingCoin,
} from '../types/crypto';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

interface DashboardViewProps {
  coins: MarketCoin[];
  trending: TrendingCoin[];
  globalData: GlobalMarketData | null;
  watchlist: string[];
  currency: CurrencyCode;
  priceFlashes: Record<string, 'up' | 'down'>;
  loading: boolean;
  defaultLanguage?: string;
  onToggleWatchlist: (coinId: string) => void;
  onSelectCoin: (coinId: string) => void;
  onOpenAlertModal: (coin: MarketCoin) => void;
  onNavigateMarkets: () => void;
  onNavigateAnalytics: () => void;
  onNavigateInsights: () => void;
  onNavigateReports: () => void;
  onInspectSolanaToken: (queryOrMint: string) => void;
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
  'orca',
  'kamino',
  'drift-protocol',
  'popcat',
  'pudgy-penguins',
  'pump-fun',
]);

export const DashboardView: React.FC<DashboardViewProps> = ({
  coins,
  globalData,
  watchlist,
  currency,
  priceFlashes,
  loading,
  defaultLanguage = 'English',
  onToggleWatchlist,
  onSelectCoin,
  onOpenAlertModal,
  onNavigateMarkets,
  onNavigateAnalytics,
  onNavigateInsights,
  onNavigateReports,
  onInspectSolanaToken,
}) => {
  const [inspectInput, setInspectInput] = useState('');

  // Live CryptoPulse Solana intelligence state
  const [survival, setSurvival] = useState<TokenSurvivalSummary | null>(null);
  const [survivalLoading, setSurvivalLoading] = useState(true);
  const [survivalError, setSurvivalError] = useState('');
  const [survivalFilter, setSurvivalFilter] = useState<
    'all' | 'healthy_liquidity' | 'new_launch' | 'day_7_cohort' | 'illiquid'
  >('all');
  const [survivalSearch, setSurvivalSearch] = useState('');

  const [narrativesData, setNarrativesData] = useState<SolanaNarrativesResponse | null>(null);
  const [narrativesLoading, setNarrativesLoading] = useState(true);
  const [narrativesError, setNarrativesError] = useState('');
  const [dailyBrief, setDailyBrief] = useState<AiMarketReport | null>(null);

  // Secondary Solana / Global Market Table
  const [tableScope, setTableScope] = useState<'solana' | 'all' | 'watchlist'>('solana');
  const [tableSearch, setTableSearch] = useState('');
  const [tablePage, setTablePage] = useState(1);

  function loadNarratives(): void {
    setNarrativesLoading(true);
    setNarrativesError('');
    api
      .getSolanaNarratives()
      .then((res) => setNarrativesData(res))
      .catch((err) => {
        setNarrativesError(
          err instanceof Error ? err.message : 'Unable to load Solana narrative rotation.'
        );
      })
      .finally(() => setNarrativesLoading(false));
  }

  useEffect(() => {
    let cancelled = false;
    setSurvivalLoading(true);
    setSurvivalError('');
    api
      .getSolanaSurvival(false)
      .then((res) => {
        if (!cancelled) setSurvival(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setSurvivalError(
            err instanceof Error ? err.message : 'Unable to scan Solana launch cohorts right now.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setSurvivalLoading(false);
      });

    setNarrativesLoading(true);
    setNarrativesError('');
    api
      .getSolanaNarratives()
      .then((res) => {
        if (!cancelled) setNarrativesData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setNarrativesError(
            err instanceof Error ? err.message : 'Unable to load Solana narrative rotation.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setNarrativesLoading(false);
      });

    api
      .getDailyIntelligence(defaultLanguage)
      .then((res) => {
        if (!cancelled) setDailyBrief(res.todayReport || res.recentDaily[0] || null);
      })
      .catch(() => {
        // Optional daily brief card
      });

    return () => {
      cancelled = true;
    };
  }, [defaultLanguage]);

  function handleRefreshSurvival(): void {
    setSurvivalLoading(true);
    setSurvivalError('');
    api
      .getSolanaSurvival(true)
      .then((res) => setSurvival(res))
      .catch((err) => {
        setSurvivalError(
          err instanceof Error ? err.message : 'Unable to refresh Solana cohort telemetry.'
        );
      })
      .finally(() => setSurvivalLoading(false));
  }

  const liveQuickTokens = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ label: string; query: string }> = [];
    for (const token of survival?.tokens || []) {
      const sym = (token.baseTokenSymbol || '').trim().toUpperCase();
      const mint = (token.baseTokenMint || '').trim();
      if (!sym || !mint || seen.has(sym)) continue;
      seen.add(sym);
      out.push({ label: sym, query: mint });
      if (out.length >= 4) break;
    }
    return out;
  }, [survival]);

  function handleQuickDiagnose(e: React.FormEvent): void {
    e.preventDefault();
    const target = inspectInput.trim() || liveQuickTokens[0]?.query || '';
    if (!target) return;
    onInspectSolanaToken(target);
  }

  const coinMap = useMemo(() => {
    const map = new Map<string, MarketCoin>();
    coins.forEach((c) => map.set(c.id, c));
    return map;
  }, [coins]);

  const solCoin = coinMap.get('solana');
  const btcCoin = coinMap.get('bitcoin');
  const ethCoin = coinMap.get('ethereum');

  const healthyCount = useMemo(
    () => (survival?.tokens || []).filter((t) => t.survivalStatus === 'healthy_liquidity').length,
    [survival]
  );

  const filteredSurvivalTokens = useMemo(() => {
    let list = survival?.tokens || [];
    if (survivalFilter === 'new_launch' || survivalFilter === 'day_7_cohort') {
      list = list.filter((t) => t.cohort === survivalFilter);
    } else if (survivalFilter === 'healthy_liquidity' || survivalFilter === 'illiquid') {
      list = list.filter((t) => t.survivalStatus === survivalFilter);
    }
    const q = survivalSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          (t.name || '').toLowerCase().includes(q) ||
          (t.baseTokenSymbol || '').toLowerCase().includes(q) ||
          (t.baseTokenMint || '').toLowerCase().includes(q) ||
          (t.dex || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [survival, survivalFilter, survivalSearch]);

  const filteredTableCoins = useMemo(() => {
    let list = coins;
    if (tableScope === 'solana') {
      list = list.filter(
        (c) => SOLANA_IDS.has(c.id) || (c.name || '').toLowerCase().includes('solana')
      );
    } else if (tableScope === 'watchlist') {
      list = list.filter((c) => watchlist.includes(c.id));
    }
    const q = tableSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.symbol || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [coins, tableScope, watchlist, tableSearch]);

  const PAGE_SIZE = 5;
  const totalPages = Math.max(1, Math.ceil(filteredTableCoins.length / PAGE_SIZE));
  const safeTablePage = Math.min(tablePage, totalPages);
  const pagedCoins = filteredTableCoins.slice(
    (safeTablePage - 1) * PAGE_SIZE,
    safeTablePage * PAGE_SIZE
  );

  // Sentiment ring geometry
  const sentiment = globalData?.fear_greed_index ?? 50;
  const ringRadius = 40;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - sentiment / 100);

  return (
    <div className="space-y-5">
      {/* 1. Solana Pulse Focal Header & Instant On-Chain Token Vitality Diagnostic */}
      <MotionSection>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold text-emerald-500">Solana Mainnet</span>
                <span aria-hidden="true">·</span>
                <span>On-Chain Pool &amp; SPL Mint Telemetry</span>
                <span aria-hidden="true">·</span>
                <span>Historical Launch Cohorts</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                CryptoPulse — Solana Lifecycle &amp; Liquidity Intelligence
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Track newly launched Solana tokens, audit real DEX pool liquidity retention at 7 and 30 days, and verify via live on-chain RPC data whether any token remains active.
              </p>
            </div>

            <div className="w-full lg:w-[460px] shrink-0 space-y-2.5">
              <form onSubmit={handleQuickDiagnose} className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={inspectInput}
                    onChange={(e) => setInspectInput(e.target.value)}
                    placeholder="Paste Solana mint address or symbol (e.g. JUP, BONK)..."
                    aria-label="Solana token mint or symbol to diagnose"
                    className="w-full h-10 pl-9 pr-3 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  className="btn-primary h-10 px-4 text-xs rounded-xl whitespace-nowrap shrink-0"
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Diagnose Token</span>
                </button>
              </form>

              {liveQuickTokens.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Live tokens:</span>
                  {liveQuickTokens.map((token) => (
                    <button
                      key={token.query}
                      type="button"
                      onClick={() => onInspectSolanaToken(token.query)}
                      className="px-2 py-0.5 rounded-md font-mono font-medium bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-500/60 hover:text-blue-500 transition-colors whitespace-nowrap"
                    >
                      {token.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </MotionSection>

      {/* 2. 4-Column Solana Lifecycle KPI Strip */}
      <MotionSection delay={0.04}>
        <section
          aria-label="Solana token lifecycle metrics"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">7-Day Token Survival</div>
            <div className="mt-1.5 text-2xl font-mono font-bold tabular-nums text-emerald-500">
              {survival ? `${survival.day7SurvivalRatePct}%` : '—'}
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {survival
                ? `${survival.day7Survivors} of ${survival.day7CohortTotal} tokens keep ≥$10K liq`
                : 'Loading 7-day cohort...'}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">30-Day Token Survival</div>
            <div className="mt-1.5 text-2xl font-mono font-bold tabular-nums text-emerald-500">
              {survival ? `${survival.day30SurvivalRatePct}%` : '—'}
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {survival
                ? `${survival.day30Survivors} of ${survival.day30CohortTotal} mature pools active`
                : 'Loading 30-day cohort...'}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Tracked Solana Pools</div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {survival ? survival.totalTracked : '—'}
              </span>
              {survival && (
                <span className="text-xs font-mono tabular-nums text-blue-500">
                  {healthyCount} healthy
                </span>
              )}
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {survival ? `${survival.newLaunchCount} launched <7 days` : 'Scanning on-chain launches'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectCoin('solana')}
            className="text-left rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 hover:border-blue-500/60 p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Solana (SOL) Benchmark</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2.5">
              <span className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {solCoin ? formatCurrency(solCoin.current_price, currency) : '—'}
              </span>
              {solCoin && (
                <span
                  className={`text-xs font-mono font-semibold tabular-nums ${
                    (solCoin.price_change_percentage_24h ?? 0) >= 0
                      ? 'text-emerald-500'
                      : 'text-rose-500'
                  }`}
                >
                  {formatPercent(solCoin.price_change_percentage_24h)}
                </span>
              )}
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              {narrativesData
                ? `Leader: ${narrativesData.leaderNarrative}`
                : globalData
                  ? `SOL Dom ${globalData.sol_dominance.toFixed(2)}%`
                  : 'Solana Ecosystem'}
            </div>
          </button>
        </section>
      </MotionSection>

      {/* 3. Main 12-Column Workspace: Left 8 Columns (Lifecycle Monitor + Solana Ecosystem) / Right 4 Columns (Narratives + Daily Intelligence + Macro Benchmark) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT 8 COLUMNS */}
        <div className="xl:col-span-8 space-y-5">
          {/* Primary Focal Anchor: Live Solana Token Lifecycle & Vitality Monitor */}
          <MotionSection delay={0.08}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
              <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>Live Solana Token Survival &amp; Liveness Feed</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Click any token row to inspect on-chain mint authority, holder concentration, and real-time liquidity health
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={survivalLoading}
                    onClick={handleRefreshSurvival}
                    className="btn-secondary px-3 py-1.5 text-xs rounded-xl whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${survivalLoading ? 'animate-spin' : ''}`} />
                    <span>{survivalLoading ? 'Scanning...' : 'Scan Launches'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateAnalytics}
                    className="btn-primary px-3 py-1.5 text-xs rounded-xl whitespace-nowrap shrink-0"
                  >
                    <span>Full Lab</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Filter & Search Toolbar */}
              <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      { id: 'all', label: 'All Tracked' },
                      { id: 'healthy_liquidity', label: 'Alive & Active' },
                      { id: 'new_launch', label: 'New (<7d)' },
                      { id: 'day_7_cohort', label: '7–30d Cohort' },
                      { id: 'illiquid', label: 'Illiquid' },
                    ] as const
                  ).map((tab) => {
                    const active = survivalFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSurvivalFilter(tab.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white font-semibold shadow-xs'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={survivalSearch}
                    onChange={(e) => setSurvivalSearch(e.target.value)}
                    placeholder="Filter pool, symbol, DEX..."
                    className="w-48 sm:w-56 pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Survival Feed Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 pl-4 pr-3">Solana Token Pool</th>
                      <th className="py-3 px-2.5 text-right">Age</th>
                      <th className="py-3 px-2.5 text-right">Liquidity</th>
                      <th className="py-3 px-2.5 text-right">24h Vol</th>
                      <th className="py-3 px-2.5 text-right hidden sm:table-cell">24h Swaps</th>
                      <th className="py-3 px-2.5 text-right">Vitality State</th>
                      <th className="py-3 pl-2 pr-4 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {survivalLoading && !survival ? (
                      Array.from({ length: 6 }).map((_, idx) => (
                        <tr key={`dsk-${idx}`} className="animate-pulse">
                          <td className="py-3 pl-4 pr-3">
                            <div className="space-y-1.5">
                              <div className="w-28 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                              <div className="w-20 h-2.5 rounded bg-slate-100 dark:bg-slate-800/70" />
                            </div>
                          </td>
                          <td className="py-3 px-2.5">
                            <div className="ml-auto w-8 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          </td>
                          <td className="py-3 px-2.5">
                            <div className="ml-auto w-14 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          </td>
                          <td className="py-3 px-2.5">
                            <div className="ml-auto w-14 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                          </td>
                          <td className="py-3 px-2.5 hidden sm:table-cell">
                            <div className="ml-auto w-16 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                          </td>
                          <td className="py-3 px-2.5">
                            <div className="ml-auto w-20 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          </td>
                          <td className="py-3 pl-2 pr-4">
                            <div className="ml-auto w-14 h-6 rounded bg-slate-100 dark:bg-slate-800/70" />
                          </td>
                        </tr>
                      ))
                    ) : survivalError && !survival ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                          <div className="flex flex-col items-center gap-2.5">
                            <span>{survivalError}</span>
                            <button
                              type="button"
                              onClick={handleRefreshSurvival}
                              className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Retry Survival Scan</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : filteredSurvivalTokens.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                          No Solana token pools match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredSurvivalTokens.slice(0, 10).map((item) => {
                        const isAlive = item.survivalStatus === 'healthy_liquidity';
                        const isThin = item.survivalStatus === 'thin_liquidity';
                        return (
                          <tr
                            key={item.poolAddress}
                            onClick={() => onInspectSolanaToken(item.baseTokenMint || item.poolAddress)}
                            className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#151B27] transition-colors"
                          >
                            <td className="py-2.5 pl-4 pr-3">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {item.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {item.dex} · {item.baseTokenSymbol}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {item.ageDays < 1 ? `${Math.round(item.ageDays * 24)}h` : `${item.ageDays}d`}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                              <div>{formatCompactCurrency(item.latestLiquidityUsd, 'usd')}</div>
                              {item.liquidityRetentionPct !== null && (
                                <div
                                  className={`text-[10px] ${
                                    item.liquidityRetentionPct >= 80
                                      ? 'text-emerald-500'
                                      : item.liquidityRetentionPct >= 40
                                        ? 'text-amber-500'
                                        : 'text-rose-500'
                                  }`}
                                >
                                  {item.liquidityRetentionPct}% retained
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {formatCompactCurrency(item.latestVolume24hUsd, 'usd')}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums hidden sm:table-cell">
                              <span className="text-emerald-500">{item.buys24h}B</span>
                              <span className="text-slate-400"> / </span>
                              <span className="text-rose-500">{item.sells24h}S</span>
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono font-semibold whitespace-nowrap">
                              <span
                                className={
                                  isAlive
                                    ? 'text-emerald-500'
                                    : isThin
                                      ? 'text-amber-500'
                                      : 'text-rose-500'
                                }
                              >
                                {isAlive ? 'Alive & Active' : isThin ? 'Thin Liquidity' : 'Dormant / Illiquid'}
                              </span>
                            </td>
                            <td className="py-2.5 pl-2 pr-4 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInspectSolanaToken(item.baseTokenMint || item.poolAddress);
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-500 transition-colors whitespace-nowrap"
                              >
                                Diagnose
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </MotionSection>

          {/* Secondary Table: Solana Ecosystem Market Reference */}
          <MotionSection delay={0.12}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      { id: 'solana', label: 'Solana Assets', icon: Layers },
                      { id: 'all', label: 'All Markets', icon: LayoutGrid },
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
                      placeholder="Filter token..."
                      className="w-36 sm:w-44 pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onNavigateMarkets}
                    className="btn-secondary px-3 py-1.5 text-xs rounded-xl whitespace-nowrap"
                  >
                    Full Explorer
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 pl-4 pr-2 w-10"></th>
                      <th className="py-3 px-2 w-8">#</th>
                      <th className="py-3 px-3">Asset</th>
                      <th className="py-3 px-3 text-right">Price</th>
                      <th className="py-3 px-3 text-right">24h %</th>
                      <th className="py-3 px-3 text-right hidden sm:table-cell">Market Cap</th>
                      <th className="py-3 px-3 text-right hidden md:table-cell">7D Trend</th>
                      <th className="py-3 pl-2 pr-4 text-right w-14"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-sm">
                    {loading && pagedCoins.length === 0 ? (
                      Array.from({ length: 5 }).map((_, idx) => (
                        <tr key={`msk-${idx}`} className="animate-pulse">
                          <td className="py-3 pl-4 pr-2">
                            <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800" />
                          </td>
                          <td className="py-3 px-2">
                            <div className="w-4 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-800" />
                              <div className="space-y-1">
                                <div className="w-20 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                                <div className="w-10 h-2.5 rounded bg-slate-100 dark:bg-slate-800/70" />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="ml-auto w-16 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          </td>
                          <td className="py-3 px-3">
                            <div className="ml-auto w-12 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          </td>
                          <td className="py-3 px-3 hidden sm:table-cell">
                            <div className="ml-auto w-16 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                          </td>
                          <td className="py-3 px-3 hidden md:table-cell">
                            <div className="ml-auto w-16 h-5 rounded bg-slate-100 dark:bg-slate-800/70" />
                          </td>
                          <td className="py-3 pl-2 pr-4">
                            <div className="ml-auto w-6 h-6 rounded bg-slate-100 dark:bg-slate-800/70" />
                          </td>
                        </tr>
                      ))
                    ) : pagedCoins.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">
                          No assets match the active filter.
                        </td>
                      </tr>
                    ) : (
                      pagedCoins.map((coin) => {
                        const inWatchlist = watchlist.includes(coin.id);
                        const pct24 = coin.price_change_percentage_24h ?? 0;
                        const pct7d = coin.price_change_percentage_7d_in_currency ?? pct24;
                        const isUp = pct24 >= 0;
                        const flash = priceFlashes[coin.id];
                        return (
                          <tr
                            key={coin.id}
                            className={`hover:bg-slate-50 dark:hover:bg-[#151B27] transition-colors ${
                              flash === 'up'
                                ? 'price-flash-up'
                                : flash === 'down'
                                  ? 'price-flash-down'
                                  : ''
                            }`}
                          >
                            <td className="py-2.5 pl-4 pr-2">
                              <button
                                type="button"
                                onClick={() => onToggleWatchlist(coin.id)}
                                aria-label={
                                  inWatchlist
                                    ? `Remove ${coin.name} from watchlist`
                                    : `Add ${coin.name} to watchlist`
                                }
                                className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    inWatchlist
                                      ? 'fill-rose-500 text-rose-500'
                                      : 'text-slate-400 dark:text-slate-600'
                                  }`}
                                />
                              </button>
                            </td>
                            <td className="py-2.5 px-2 font-mono text-xs tabular-nums text-slate-500">
                              {coin.market_cap_rank}
                            </td>
                            <td className="py-2.5 px-3">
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
                            <td className="py-2.5 px-3 text-right text-xs font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                              {formatCurrency(coin.current_price, currency)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right text-xs font-mono font-semibold tabular-nums ${
                                isUp ? 'text-emerald-500' : 'text-rose-500'
                              }`}
                            >
                              {formatPercent(pct24)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                              {formatCompactCurrency(coin.market_cap, currency)}
                            </td>
                            <td className="py-2.5 px-3 hidden md:table-cell">
                              <div className="flex justify-end">
                                <MiniSparkline
                                  prices={coin.sparkline_in_7d?.price}
                                  positive={pct7d >= 0}
                                  area
                                  tone="blue"
                                  width={82}
                                  height={24}
                                />
                              </div>
                            </td>
                            <td className="py-2.5 pl-2 pr-4 text-right">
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
                                    label: 'Diagnose Solana Liquidity',
                                    icon: <Activity className="w-3.5 h-3.5" />,
                                    onClick: () => onInspectSolanaToken(coin.symbol),
                                  },
                                  {
                                    label: 'Set Price Alert',
                                    icon: <BellPlus className="w-3.5 h-3.5" />,
                                    onClick: () => onOpenAlertModal(coin),
                                  },
                                ]}
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono tabular-nums">{filteredTableCoins.length} assets</span>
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
          </MotionSection>
        </div>

        {/* RIGHT 4 COLUMNS: Solana Narrative Rotation + Daily Market Intelligence + Macro Reference */}
        <div className="xl:col-span-4 space-y-5">
          {/* 1. Solana Narrative Rotation Snapshot */}
          <MotionSection delay={0.08}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Compass className="w-4 h-4 text-emerald-500" />
                  <span>Solana Narrative Rotation</span>
                </h2>
                <button
                  type="button"
                  onClick={onNavigateInsights}
                  className="text-xs font-medium text-blue-500 hover:text-blue-400 whitespace-nowrap"
                >
                  Details →
                </button>
              </div>

              {narrativesLoading && !narrativesData ? (
                <div className="space-y-3 py-1">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-9 rounded bg-slate-100/70 dark:bg-slate-800/35 animate-pulse" />
                  ))}
                </div>
              ) : narrativesError && !narrativesData ? (
                <div className="py-6 flex flex-col items-center justify-center gap-2 text-center text-xs text-slate-500">
                  <span>{narrativesError}</span>
                  <button
                    type="button"
                    onClick={loadNarratives}
                    className="btn-secondary px-2.5 py-1 text-xs rounded-lg whitespace-nowrap shrink-0"
                  >
                    Retry
                  </button>
                </div>
              ) : narrativesData ? (
                <div className="space-y-2.5">
                  {narrativesData.narratives.slice(0, 5).map((item) => {
                    const up = item.weeklyShareDeltaBps >= 0;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800/70 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-white truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500">
                            {item.sharePct}% share · {item.rotationSignal}
                          </div>
                        </div>
                        <div
                          className={`font-mono font-semibold tabular-nums shrink-0 ${
                            up ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {up ? '+' : ''}
                          {item.weeklyShareDeltaBps} bps
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-500">
                  No weekly Solana rotation metrics available.
                </div>
              )}
            </section>
          </MotionSection>

          {/* 2. Daily Market Intelligence Briefing Card */}
          <MotionSection delay={0.12}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-500" />
                  <span>Daily Market Intelligence</span>
                </h2>
                <button
                  type="button"
                  onClick={onNavigateReports}
                  className="text-xs font-medium text-blue-500 hover:text-blue-400 whitespace-nowrap"
                >
                  Open Brief →
                </button>
              </div>

              {dailyBrief ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-slate-500">
                    {dailyBrief.reportDate || dailyBrief.createdAt.slice(0, 10)} · {dailyBrief.marketRegime}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                    {dailyBrief.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-4">
                    {dailyBrief.summary}
                  </p>
                </div>
              ) : (
                <div className="py-4 text-xs text-slate-500">
                  Automated daily market synthesis ready in AI Reports.
                </div>
              )}
            </section>
          </MotionSection>

          {/* 3. Macro Context & Liquidity Risk Reference */}
          <MotionSection delay={0.16}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Macro &amp; Sentiment Context
                </h2>
                <span className="text-[11px] font-mono text-slate-500">
                  {globalData?.fear_greed_label || 'Neutral'}
                </span>
              </div>

              <div className="flex items-center gap-4">
                <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                  <svg width="96" height="96" viewBox="0 0 96 96">
                    <circle
                      cx="48"
                      cy="48"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="6"
                      className="text-slate-200 dark:text-slate-800"
                    />
                    <motion.circle
                      cx="48"
                      cy="48"
                      r={ringRadius}
                      fill="none"
                      stroke={sentiment >= 55 ? '#10B981' : sentiment >= 40 ? '#3B82F6' : '#EF4444'}
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={ringCirc}
                      initial={{ strokeDashoffset: ringCirc }}
                      animate={{ strokeDashoffset: ringOffset }}
                      transition={{ duration: 0.7, ease: EASE_SETTLE }}
                      transform="rotate(-90 48 48)"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {sentiment}
                    </span>
                    <span className="text-[10px] text-slate-500">/100</span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span className="text-slate-500">BTC</span>
                    <span className="text-slate-900 dark:text-white font-medium">
                      {btcCoin ? formatCurrency(btcCoin.current_price, currency) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span className="text-slate-500">ETH</span>
                    <span className="text-slate-900 dark:text-white font-medium">
                      {ethCoin ? formatCurrency(ethCoin.current_price, currency) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span className="text-slate-500">SOL</span>
                    <span className="text-emerald-500 font-semibold">
                      {solCoin ? formatCurrency(solCoin.current_price, currency) : '—'}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-500">
                    <span>Global Cap</span>
                    <span>
                      {globalData
                        ? formatCompactCurrency(
                            globalData.total_market_cap?.[currency] ?? globalData.total_market_cap_usd,
                            currency
                          )
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <span>
                  Survival threshold requires ≥$10K pool liquidity and ≥$1K 24h swap volume to classify a Solana launch as alive.
                </span>
              </div>
            </section>
          </MotionSection>
        </div>
      </div>

      <CoinGeckoAttribution />
    </div>
  );
};
