import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BellPlus,
  CheckCircle2,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  XCircle,
} from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo } from '../components/CoinBadge';
import {
  EASE_SETTLE,
  MotionSection,
} from '../components/MotionPrimitives';
import { api } from '../services/api';
import {
  CoinDetail,
  CoinHistoryPoint,
  CurrencyCode,
  MarketCoin,
  PoolOhlcvPoint,
  SolanaPool,
  SolanaTokenVitalityReport,
  TokenSurvivalSummary,
} from '../types/crypto';
import {
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatSupply,
  shortenAddress,
} from '../utils/formatters';

interface AnalyticsViewProps {
  coins: MarketCoin[];
  selectedCoinId: string;
  inspectedTokenQuery?: string;
  defaultLanguage?: string;
  watchlist: string[];
  currency: CurrencyCode;
  onSelectCoin: (coinId: string) => void;
  onChangeInspectedTokenQuery?: (query: string) => void;
  onToggleWatchlist: (coinId: string) => void;
  onOpenAlertModal: (coin: MarketCoin) => void;
}

const COMPARE_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#A855F7'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  coins,
  selectedCoinId,
  inspectedTokenQuery = '',
  defaultLanguage = 'English',
  watchlist,
  currency,
  onSelectCoin,
  onChangeInspectedTokenQuery,
  onToggleWatchlist,
  onOpenAlertModal,
}) => {
  const [days, setDays] = useState<'1' | '7' | '30' | '90' | '365'>('30');
  const [chartMode, setChartMode] = useState<'line' | 'volume' | 'mcap' | 'vol_mcap' | 'range'>('line');
  const [detail, setDetail] = useState<CoinDetail | null>(null);
  const [history, setHistory] = useState<CoinHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailError, setDetailError] = useState('');

  // Solana Token Vitality & Lifecycle Inspector state
  const [vitalityInput, setVitalityInput] = useState(inspectedTokenQuery);
  const [vitalityReport, setVitalityReport] = useState<SolanaTokenVitalityReport | null>(null);
  const [vitalityLoading, setVitalityLoading] = useState(Boolean(inspectedTokenQuery.trim()));
  const [vitalityError, setVitalityError] = useState('');
  const [aiVerdict, setAiVerdict] = useState<{
    verdictHeadline: string;
    explanation: string;
    livenessSignals: string[];
    riskWatchouts: string[];
  } | null>(null);
  const [aiExplaining, setAiExplaining] = useState(false);
  const [aiExplainError, setAiExplainError] = useState('');

  // Token converter state
  const [coinAmount, setCoinAmount] = useState('1');

  // Comparison state (Solana-first defaults)
  const [compareIds, setCompareIds] = useState<string[]>([
    'solana',
    'jupiter-exchange-solana',
    'raydium',
  ]);
  const [compareData, setCompareData] = useState<
    Array<{ dateLabel: string; [coinId: string]: string | number }>
  >([]);
  const [compareLoading, setCompareLoading] = useState(false);

  // Solana On-Chain DEX Pools & OHLCV state
  const [poolMode, setPoolMode] = useState<'trending' | 'top'>('trending');
  const [poolSearch, setPoolSearch] = useState('');
  const [pools, setPools] = useState<SolanaPool[]>([]);
  const [poolsLoading, setPoolsLoading] = useState(true);
  const [poolsError, setPoolsError] = useState('');
  const [selectedPool, setSelectedPool] = useState<SolanaPool | null>(null);
  const [ohlcvTf, setOhlcvTf] = useState<'minute' | 'hour' | 'day'>('hour');
  const [poolOhlcv, setPoolOhlcv] = useState<PoolOhlcvPoint[]>([]);
  const [ohlcvLoading, setOhlcvLoading] = useState(false);

  // Solana Token Survival Tracker state
  const [survival, setSurvival] = useState<TokenSurvivalSummary | null>(null);
  const [survivalLoading, setSurvivalLoading] = useState(true);
  const [survivalError, setSurvivalError] = useState('');
  const [survivalFilter, setSurvivalFilter] = useState<
    'all' | 'new_launch' | 'day_7_cohort' | 'day_30_plus' | 'healthy_liquidity' | 'illiquid'
  >('all');

  const activeMarketCoin = useMemo(
    () => coins.find((c) => c.id === selectedCoinId) || coins[0],
    [coins, selectedCoinId]
  );

  function runVitalityDiagnostic(query: string, scrollIntoView: boolean = false): void {
    const clean = query.trim();
    if (!clean) return;
    setVitalityInput(clean);
    onChangeInspectedTokenQuery?.(clean);
    setVitalityLoading(true);
    setVitalityError('');
    setAiVerdict(null);
    setAiExplainError('');
    if (scrollIntoView) {
      document.getElementById('token-vitality-inspector')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
    api
      .getSolanaTokenVitality(clean)
      .then((res) => setVitalityReport(res))
      .catch((err) => {
        setVitalityReport(null);
        setVitalityError(
          err instanceof Error ? err.message : 'Unable to locate Solana DEX pool for this token.'
        );
      })
      .finally(() => setVitalityLoading(false));
  }

  useEffect(() => {
    if (inspectedTokenQuery.trim()) {
      runVitalityDiagnostic(inspectedTokenQuery, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectedTokenQuery]);

  async function handleExplainVitality(): Promise<void> {
    if (!vitalityReport) return;
    setAiExplaining(true);
    setAiExplainError('');
    try {
      const res = await api.explainSolanaTokenVitality(
        vitalityReport.mint || vitalityInput,
        defaultLanguage
      );
      setAiVerdict(res.aiAnalysis);
    } catch (err) {
      setAiExplainError(
        err instanceof Error ? err.message : 'Unable to generate AI liveness explanation.'
      );
    } finally {
      setAiExplaining(false);
    }
  }

  function loadCoinDetailAndHistory(): void {
    setLoading(true);
    setDetailError('');
    Promise.all([
      api.getCoinDetail(selectedCoinId, currency),
      api.getCoinHistory(selectedCoinId, days, currency),
    ])
      .then(([d, h]) => {
        setDetail(d);
        setHistory(h.points);
      })
      .catch((err) => {
        setDetailError(
          err instanceof Error ? err.message : 'Unable to load asset telemetry right now.'
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setDetailError('');
    Promise.all([
      api.getCoinDetail(selectedCoinId, currency),
      api.getCoinHistory(selectedCoinId, days, currency),
    ])
      .then(([d, h]) => {
        if (cancelled) return;
        setDetail(d);
        setHistory(h.points);
      })
      .catch((err) => {
        if (!cancelled) {
          setDetailError(
            err instanceof Error ? err.message : 'Unable to load asset telemetry right now.'
          );
        }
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

  function loadPools(searchQuery?: string): void {
    setPoolsLoading(true);
    setPoolsError('');
    api
      .getSolanaPools(poolMode, (searchQuery ?? poolSearch) || undefined)
      .then((res) => {
        setPools(res.pools);
        if (res.pools.length > 0) {
          setSelectedPool((prev) =>
            prev && res.pools.some((p) => p.address === prev.address) ? prev : res.pools[0]
          );
        } else {
          setSelectedPool(null);
        }
      })
      .catch((err) => {
        setPools([]);
        setPoolsError(err instanceof Error ? err.message : 'Unable to load Solana DEX pools.');
      })
      .finally(() => {
        setPoolsLoading(false);
      });
  }

  // Load Solana DEX Pools (GeckoTerminal)
  useEffect(() => {
    let cancelled = false;
    setPoolsLoading(true);
    setPoolsError('');
    const timer = setTimeout(() => {
      api
        .getSolanaPools(poolMode, poolSearch || undefined)
        .then((res) => {
          if (cancelled) return;
          setPools(res.pools);
          if (res.pools.length > 0) {
            setSelectedPool((prev) =>
              prev && res.pools.some((p) => p.address === prev.address) ? prev : res.pools[0]
            );
          } else {
            setSelectedPool(null);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setPools([]);
            setPoolsError(
              err instanceof Error ? err.message : 'Unable to load Solana DEX pools.'
            );
          }
        })
        .finally(() => {
          if (!cancelled) setPoolsLoading(false);
        });
    }, poolSearch ? 280 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [poolMode, poolSearch]);

  // Auto-sync selected pool when inspectedTokenQuery matches a loaded DEX pool
  useEffect(() => {
    const q = inspectedTokenQuery.trim().toLowerCase();
    if (!q || pools.length === 0) return;
    const match = pools.find(
      (p) =>
        p.address.toLowerCase() === q ||
        p.baseTokenMint.toLowerCase() === q ||
        p.baseTokenSymbol.toLowerCase() === q ||
        p.name.toLowerCase().includes(q)
    );
    if (match) {
      setSelectedPool(match);
    }
  }, [inspectedTokenQuery, pools]);

  // Load selected Solana Pool OHLCV candles
  useEffect(() => {
    if (!selectedPool) {
      setPoolOhlcv([]);
      return;
    }
    let cancelled = false;
    setOhlcvLoading(true);
    api
      .getSolanaPoolOhlcv(selectedPool.address, ohlcvTf)
      .then((res) => {
        if (!cancelled) setPoolOhlcv(res.points);
      })
      .catch(() => {
        if (!cancelled) setPoolOhlcv([]);
      })
      .finally(() => {
        if (!cancelled) setOhlcvLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPool?.address, ohlcvTf]);

  function loadSurvival(refresh: boolean = false): void {
    setSurvivalLoading(true);
    setSurvivalError('');
    api
      .getSolanaSurvival(refresh)
      .then((res) => setSurvival(res))
      .catch((err) => {
        setSurvivalError(
          err instanceof Error ? err.message : 'Unable to scan Solana launch cohorts right now.'
        );
      })
      .finally(() => setSurvivalLoading(false));
  }

  useEffect(() => {
    loadSurvival(false);
  }, []);

  const liveVitalityTokens = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ label: string; query: string }> = [];
    for (const pool of pools) {
      const sym = (pool.baseTokenSymbol || '').trim().toUpperCase();
      const mint = (pool.baseTokenMint || '').trim();
      if (!sym || !mint || seen.has(sym)) continue;
      seen.add(sym);
      out.push({ label: sym, query: mint });
      if (out.length >= 5) break;
    }
    if (out.length < 5) {
      for (const token of survival?.tokens || []) {
        const sym = (token.baseTokenSymbol || '').trim().toUpperCase();
        const mint = (token.baseTokenMint || '').trim();
        if (!sym || !mint || seen.has(sym)) continue;
        seen.add(sym);
        out.push({ label: sym, query: mint });
        if (out.length >= 5) break;
      }
    }
    return out;
  }, [pools, survival]);

  useEffect(() => {
    if (inspectedTokenQuery.trim() || vitalityReport || vitalityLoading) return;
    const firstLiveQuery = liveVitalityTokens[0]?.query;
    if (firstLiveQuery) {
      runVitalityDiagnostic(firstLiveQuery, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveVitalityTokens, inspectedTokenQuery, vitalityReport, vitalityLoading]);

  const filteredSurvivalTokens = useMemo(() => {
    const list = survival?.tokens || [];
    if (survivalFilter === 'all') return list;
    if (
      survivalFilter === 'new_launch' ||
      survivalFilter === 'day_7_cohort' ||
      survivalFilter === 'day_30_plus'
    ) {
      return list.filter((t) => t.cohort === survivalFilter);
    }
    return list.filter((t) => t.survivalStatus === survivalFilter);
  }, [survival, survivalFilter]);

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
      {/* 0. Solana Token Vitality & Lifecycle Inspector (Primary Signature Feature) */}
      <MotionSection>
        <section
          id="token-vitality-inspector"
          className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-5"
        >
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <h1 className="text-lg font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-500" />
                <span>Solana Token Vitality &amp; Lifecycle Inspector</span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live SPL mint authority, top-10 holder concentration, on-chain tx recency, and DEX liquidity depth verification
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runVitalityDiagnostic(vitalityInput, false);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={vitalityInput}
                  onChange={(e) => setVitalityInput(e.target.value)}
                  placeholder="Enter Solana mint or symbol..."
                  className="w-64 sm:w-80 pl-8 pr-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>
              <button
                type="submit"
                disabled={vitalityLoading}
                className="btn-primary px-3.5 py-2 text-xs rounded-xl whitespace-nowrap shrink-0"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>{vitalityLoading ? 'Diagnosing...' : 'Diagnose Vitality'}</span>
              </button>
            </form>
          </div>

          {liveVitalityTokens.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Live Solana DEX tokens:</span>
              {liveVitalityTokens.map((token) => (
                <button
                  key={token.query}
                  type="button"
                  onClick={() => runVitalityDiagnostic(token.query, false)}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border transition-colors whitespace-nowrap shrink-0 ${
                    (vitalityReport?.symbol || '').toUpperCase() === token.label
                      ? 'bg-blue-600/15 border-blue-500/50 text-blue-500 font-semibold'
                      : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-500/50'
                  }`}
                >
                  {token.label}
                </button>
              ))}
            </div>
          )}

          {vitalityLoading ? (
            <div className="space-y-4 pt-2 animate-pulse">
              <div className="h-10 w-72 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-16 rounded bg-slate-100 dark:bg-slate-800/45" />
                ))}
              </div>
              <div className="space-y-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-9 rounded bg-slate-100 dark:bg-slate-800/35" />
                ))}
              </div>
            </div>
          ) : vitalityError ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-500">
              <span>{vitalityError}</span>
              <button
                type="button"
                onClick={() => runVitalityDiagnostic(vitalityInput || inspectedTokenQuery || 'SOL', false)}
                className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Diagnostic</span>
              </button>
            </div>
          ) : vitalityReport ? (
            <div className="space-y-5">
              {/* Token Verdict Header */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="text-base font-display font-bold text-slate-900 dark:text-white">
                      {vitalityReport.name} ({vitalityReport.symbol})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{shortenAddress(vitalityReport.mint, 6, 6)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{vitalityReport.lifecycleStage}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{vitalityReport.ageDays}d old</span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatCurrency(vitalityReport.priceUsd, 'usd')}
                    </span>
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums ${
                        vitalityReport.priceChange24hPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {formatPercent(vitalityReport.priceChange24hPct)} (24h)
                    </span>
                    <span
                      className={`text-xs font-mono font-bold ${
                        vitalityReport.vitalityStatus === 'Alive & Active'
                          ? 'text-emerald-500'
                          : vitalityReport.vitalityStatus === 'Thinning / Watch'
                            ? 'text-amber-500'
                            : 'text-rose-500'
                      }`}
                    >
                      Status: {vitalityReport.vitalityStatus}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={aiExplaining}
                  onClick={() => void handleExplainVitality()}
                  className="btn-secondary px-3.5 py-2 text-xs rounded-xl self-start lg:self-auto whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                  <span>{aiExplaining ? 'Analyzing On-Chain Data...' : 'Explain Verdict with AI'}</span>
                </button>
              </div>

              {/* 4 Quantitative Vitality Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200/80 dark:border-slate-800/80 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80 -mx-5">
                <div className="px-5 py-3.5">
                  <div className="text-[11px] text-slate-500">Total DEX Liquidity</div>
                  <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatCompactCurrency(vitalityReport.totalLiquidityUsd, 'usd')}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                    {vitalityReport.poolCount} active pool(s)
                    {vitalityReport.liquidityRetentionPct !== null
                      ? ` · ${vitalityReport.liquidityRetentionPct}% retained`
                      : ''}
                  </div>
                </div>

                <div className="px-5 py-3.5">
                  <div className="text-[11px] text-slate-500">24h Swap Volume</div>
                  <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatCompactCurrency(vitalityReport.totalVolume24hUsd, 'usd')}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-blue-500">
                    {vitalityReport.turnoverRatio}x liquidity turnover
                  </div>
                </div>

                <div className="px-5 py-3.5">
                  <div className="text-[11px] text-slate-500">24h Order Flow</div>
                  <div className="mt-1 text-lg font-mono font-bold tabular-nums">
                    <span className="text-emerald-500">{vitalityReport.buys24h}B</span>
                    <span className="text-slate-400 text-xs mx-1">/</span>
                    <span className="text-rose-500">{vitalityReport.sells24h}S</span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                    {vitalityReport.buyPressurePct !== null
                      ? `${vitalityReport.buyPressurePct}% buy pressure`
                      : 'No swap flow recorded'}
                  </div>
                </div>

                <div className="px-5 py-3.5">
                  <div className="text-[11px] text-slate-500">SPL Supply &amp; Top-10</div>
                  <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {vitalityReport.onChain.top10ConcentrationPct !== null
                      ? `${vitalityReport.onChain.top10ConcentrationPct}%`
                      : '—'}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 truncate">
                    {vitalityReport.onChain.totalSupply !== null
                      ? `Supply ${formatSupply(vitalityReport.onChain.totalSupply)}`
                      : vitalityReport.onChain.rpcSource}
                  </div>
                </div>
              </div>

              {/* 5 Data-Verified Diagnostic Checks */}
              <div className="overflow-x-auto -mx-5">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pl-4 pr-3">Diagnostic Dimension</th>
                      <th className="py-2.5 px-3">Measured Value</th>
                      <th className="py-2.5 px-3">Evidence</th>
                      <th className="py-2.5 pl-3 pr-4 text-right">Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {vitalityReport.checks.map((chk) => (
                      <tr key={chk.id}>
                        <td className="py-2.5 pl-4 pr-3 font-semibold text-slate-900 dark:text-white">
                          {chk.label}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {chk.metric}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                          {chk.detail}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold whitespace-nowrap">
                          {chk.status === 'pass' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-500">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>PASS</span>
                            </span>
                          ) : chk.status === 'warn' ? (
                            <span className="inline-flex items-center gap-1 text-amber-500">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>WATCH</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-500">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>RISK</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {aiExplainError && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-400">
                  {aiExplainError}
                </div>
              )}

              {aiVerdict && (
                <div className="border-t border-slate-200/80 dark:border-slate-800/80 pt-4 space-y-3 text-xs">
                  <div className="font-display font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />
                    <span>{aiVerdict.verdictHeadline}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {aiVerdict.explanation}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800/70">
                    <div>
                      <div className="font-mono uppercase text-[11px] text-emerald-500 font-semibold mb-1">
                        Verified Liveness Signals
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                        {aiVerdict.livenessSignals.map((sig, i) => (
                          <li key={i}>{sig}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-mono uppercase text-[11px] text-amber-500 font-semibold mb-1">
                        On-Chain Risk Watchouts
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                        {aiVerdict.riskWatchouts.map((rw, i) => (
                          <li key={i}>{rw}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </section>
      </MotionSection>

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
                  #{c.market_cap_rank ?? '—'} {c.name} ({(c.symbol || '').toUpperCase()})
                </option>
              ))}
            </select>

            <div className="hidden sm:flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#12161F] border border-slate-200 dark:border-slate-800">
              {coins.slice(0, 8).map((found) => {
                const id = found.id;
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
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14]">
              {(
                [
                  { id: 'line', label: 'Price' },
                  { id: 'volume', label: 'Volume' },
                  { id: 'mcap', label: 'Market Cap' },
                  { id: 'vol_mcap', label: 'Vol & Cap' },
                  { id: 'range', label: 'High/Low' },
                ] as const
              ).map((m) => {
                const active = chartMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setChartMode(m.id)}
                    className={`relative px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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
            <div className="w-full h-full rounded-lg bg-slate-100/70 dark:bg-slate-800/30 animate-pulse p-4 flex flex-col justify-end gap-2">
              <div className="h-44 w-full rounded bg-slate-200/70 dark:bg-slate-800/50" />
              <div className="h-4 w-full rounded bg-slate-200/50 dark:bg-slate-800/40" />
            </div>
          ) : detailError && history.length === 0 ? (
            <div className="w-full h-full rounded-lg border border-slate-200/80 dark:border-slate-800/80 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-500">
              <span>{detailError}</span>
              <button
                type="button"
                onClick={loadCoinDetailAndHistory}
                className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Chart</span>
              </button>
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
          ) : chartMode === 'mcap' ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <defs>
                  <linearGradient id="mcapAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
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
                  tickFormatter={(v) => formatCompactCurrency(v, currency)}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={76}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                  formatter={(value) => [formatCompactCurrency(Number(value ?? 0), currency), 'Market Cap']}
                />
                <Area
                  type="monotone"
                  dataKey="marketCap"
                  stroke="#10B981"
                  strokeWidth={2.2}
                  fill="url(#mcapAreaGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : chartMode === 'vol_mcap' ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={history}>
                <defs>
                  <linearGradient id="volMcapGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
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
                  yAxisId="mcap"
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => formatCompactCurrency(v, currency)}
                  tick={{ fill: '#10B981', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={74}
                />
                <YAxis
                  yAxisId="vol"
                  orientation="right"
                  tickFormatter={(v) => formatCompactCurrency(v, currency)}
                  tick={{ fill: '#3B82F6', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={70}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                  formatter={(value, name) => [
                    formatCompactCurrency(Number(value ?? 0), currency),
                    name === 'marketCap' ? 'Market Cap' : '24h Volume',
                  ]}
                />
                <Bar yAxisId="vol" dataKey="volume" fill="#3B82F6" opacity={0.5} radius={[3, 3, 0, 0]} />
                <Area
                  yAxisId="mcap"
                  type="monotone"
                  dataKey="marketCap"
                  stroke="#10B981"
                  strokeWidth={2.2}
                  fill="url(#volMcapGrad)"
                />
              </ComposedChart>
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
            <div className="py-2 border-y border-slate-100 dark:border-slate-800/80">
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
                        {(c.symbol || '').toUpperCase()} — {c.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="h-[250px] w-full">
              {compareLoading ? (
                <div className="w-full h-full rounded-lg bg-slate-100/70 dark:bg-slate-800/30 animate-pulse p-4 flex flex-col justify-end gap-2">
                  <div className="h-36 w-full rounded bg-slate-200/70 dark:bg-slate-800/50" />
                  <div className="h-3 w-full rounded bg-slate-200/50 dark:bg-slate-800/40" />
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

      {/* Solana On-Chain DEX Pools & Live OHLCV Analytics */}
      <MotionSection delay={0.18}>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-500" />
                <span>Solana On-Chain Liquidity Pools &amp; OHLCV</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inspect Raydium, Orca, Meteora &amp; PumpSwap liquidity pools, 24h swap counts, and OHLCV price candles
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'trending', label: 'Trending Pools' },
                    { id: 'top', label: 'Top Liquidity' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPoolMode(m.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      poolMode === m.id
                        ? 'bg-white dark:bg-emerald-600 text-slate-900 dark:text-white font-semibold shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={poolSearch}
                  onChange={(e) => setPoolSearch(e.target.value)}
                  placeholder="Search Solana pool or token..."
                  className="w-52 pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Pools Table (Left 6 Cols) */}
            <div className="xl:col-span-6 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-3.5 pr-2">Pool / DEX</th>
                    <th className="py-2.5 px-2 text-right">Price</th>
                    <th className="py-2.5 px-2 text-right">24h %</th>
                    <th className="py-2.5 px-2 text-right">Volume</th>
                    <th className="py-2.5 pl-2 pr-3.5 text-right">Liquidity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {poolsLoading && pools.length === 0 ? (
                    Array.from({ length: 6 }).map((_, idx) => (
                      <tr key={`psk-${idx}`} className="animate-pulse">
                        <td className="py-2.5 pl-3.5 pr-2">
                          <div className="space-y-1.5">
                            <div className="w-24 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="w-16 h-2.5 rounded bg-slate-100 dark:bg-slate-800/70" />
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="ml-auto w-14 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="ml-auto w-12 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="ml-auto w-14 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </td>
                        <td className="py-2.5 pl-2 pr-3.5">
                          <div className="ml-auto w-14 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </td>
                      </tr>
                    ))
                  ) : poolsError && pools.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        <div className="flex flex-col items-center gap-2">
                          <span>{poolsError}</span>
                          <button
                            type="button"
                            onClick={() => loadPools()}
                            className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retry Pools</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : pools.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No Solana pools matched your query.
                      </td>
                    </tr>
                  ) : (
                    pools.slice(0, 10).map((pool) => {
                      const active = selectedPool?.address === pool.address;
                      return (
                        <tr
                          key={pool.address}
                          onClick={() => setSelectedPool(pool)}
                          className={`cursor-pointer transition-colors ${
                            active
                              ? 'bg-emerald-500/10'
                              : 'hover:bg-slate-50 dark:hover:bg-[#151B27]'
                          }`}
                        >
                          <td className="py-2.5 pl-3.5 pr-2">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {pool.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {pool.dex} · {pool.txns24h.buys}B / {pool.txns24h.sells}S
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                            {formatCurrency(pool.priceUsd, 'usd')}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums ${
                              pool.priceChange24hPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            {formatPercent(pool.priceChange24hPct)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {formatCompactCurrency(pool.volume24hUsd, 'usd')}
                          </td>
                          <td className="py-2.5 pl-2 pr-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {formatCompactCurrency(pool.liquidityUsd, 'usd')}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Selected Pool OHLCV Chart & Activity (Right 6 Cols) */}
            <div className="xl:col-span-6 xl:pl-5 xl:border-l border-slate-200/80 dark:border-slate-800/80 space-y-4">
              {selectedPool ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-mono text-emerald-500 flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5" />
                        <span>{selectedPool.dex} · On-Chain OHLCV</span>
                      </div>
                      <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white mt-0.5">
                        {selectedPool.name} — {formatCurrency(selectedPool.priceUsd, 'usd')}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          runVitalityDiagnostic(
                            selectedPool.baseTokenMint || selectedPool.address,
                            true
                          )
                        }
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#12161F] text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-500 transition-colors whitespace-nowrap shrink-0"
                      >
                        Diagnose Mint
                      </button>

                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                      {(
                        [
                          { id: 'minute', label: '15m' },
                          { id: 'hour', label: '1H' },
                          { id: 'day', label: '1D' },
                        ] as const
                      ).map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          onClick={() => setOhlcvTf(tf.id)}
                          className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors ${
                            ohlcvTf === tf.id
                              ? 'bg-emerald-600 text-white font-semibold'
                              : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {tf.label}
                        </button>
                      ))}
                    </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 border-y border-slate-200/80 dark:border-slate-800/80 divide-x divide-slate-200/80 dark:divide-slate-800/80 text-xs">
                    <div className="pr-3 py-2.5">
                      <div className="text-[11px] text-slate-500">Liquidity</div>
                      <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatCompactCurrency(selectedPool.liquidityUsd, 'usd')}
                      </div>
                    </div>
                    <div className="px-3 py-2.5">
                      <div className="text-[11px] text-slate-500">24h Volume</div>
                      <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatCompactCurrency(selectedPool.volume24hUsd, 'usd')}
                      </div>
                    </div>
                    <div className="pl-3 py-2.5">
                      <div className="text-[11px] text-slate-500">FDV</div>
                      <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {selectedPool.fdvUsd ? formatCompactCurrency(selectedPool.fdvUsd, 'usd') : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="h-[220px] w-full">
                    {ohlcvLoading ? (
                      <div className="w-full h-full rounded-lg bg-slate-100/70 dark:bg-slate-800/30 animate-pulse p-3 flex flex-col justify-end gap-2">
                        <div className="h-32 w-full rounded bg-slate-200/70 dark:bg-slate-800/50" />
                        <div className="h-3 w-full rounded bg-slate-200/50 dark:bg-slate-800/40" />
                      </div>
                    ) : poolOhlcv.length === 0 ? (
                      <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                        OHLCV candle history unavailable for this pool.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={poolOhlcv}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                          <XAxis
                            dataKey="dateLabel"
                            tick={{ fill: '#64748B', fontSize: 10 }}
                            axisLine={false}
                            tickLine={false}
                            minTickGap={22}
                          />
                          <YAxis
                            domain={['auto', 'auto']}
                            tickFormatter={(v) => formatCurrency(v, 'usd')}
                            tick={{ fill: '#64748B', fontSize: 10 }}
                            axisLine={false}
                            tickLine={false}
                            width={74}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0F172A',
                              borderColor: '#1E293B',
                              borderRadius: '8px',
                              fontSize: '12px',
                              color: '#F8FAFC',
                            }}
                            formatter={(val, name) => [
                              formatCurrency(Number(val ?? 0), 'usd'),
                              String(name ?? ''),
                            ]}
                          />
                          <Line type="monotone" dataKey="high" name="High" stroke="#10B981" strokeWidth={1.5} dot={false} />
                          <Line type="monotone" dataKey="close" name="Close" stroke="#3B82F6" strokeWidth={2} dot={false} />
                          <Line type="monotone" dataKey="low" name="Low" stroke="#EF4444" strokeWidth={1.5} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </>
              ) : (
                <div className="py-16 text-center text-xs text-slate-500">
                  Select a Solana DEX pool on the left to view live OHLCV telemetry.
                </div>
              )}
            </div>
          </div>
        </section>
      </MotionSection>

      {/* Solana Token Survival Tracker (7-Day & 30-Day Real Liquidity Retention) */}
      <MotionSection delay={0.22}>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-500" />
                <span>Solana Token Survival Tracker (7D &amp; 30D Liquidity)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tracks newly launched Solana tokens and measures how many retain real pool liquidity (&ge;$10K reserve &amp; &ge;$1K 24h vol) after 7 and 30 days
              </p>
            </div>

            <button
              type="button"
              disabled={survivalLoading}
              onClick={() => loadSurvival(true)}
              className="btn-secondary px-3.5 py-2 text-xs rounded-xl self-start lg:self-auto whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${survivalLoading ? 'animate-spin' : ''}`} />
              <span>{survivalLoading ? 'Scanning On-Chain...' : 'Scan New Launches'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200/80 dark:border-slate-800/80 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80 -mx-5">
            <div className="px-5 py-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Tracked Launches</div>
              <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {survival ? survival.totalTracked : '—'}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-blue-500">
                {survival ? `${survival.newLaunchCount} launched <7 days` : 'Tracked cohort'}
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">7-Day Survival Rate</div>
              <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-emerald-500">
                {survival ? `${survival.day7SurvivalRatePct}%` : '—'}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                {survival ? `${survival.day7Survivors} / ${survival.day7CohortTotal} age ≥7d` : 'Threshold ≥$10K'}
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">30-Day Survival Rate</div>
              <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-emerald-500">
                {survival ? `${survival.day30SurvivalRatePct}%` : '—'}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                {survival ? `${survival.day30Survivors} / ${survival.day30CohortTotal} age ≥30d` : 'Threshold ≥$10K'}
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Real Liquidity Filter</div>
              <div className="mt-1.5 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {survival ? formatCompactCurrency(survival.liquidityThresholdUsd, 'usd') : '$10K'} Reserve
              </div>
              <div className="mt-1 text-[11px] font-mono text-slate-500">
                &ge;{survival ? formatCompactCurrency(survival.volumeThresholdUsd, 'usd') : '$1K'} 24h swap vol
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Tracked' },
                { id: 'new_launch', label: 'New (<7d)' },
                { id: 'day_7_cohort', label: '7–30d Cohort' },
                { id: 'day_30_plus', label: '30d+ Survivors' },
                { id: 'healthy_liquidity', label: 'Healthy Liquidity' },
                { id: 'illiquid', label: 'Illiquid (<$2.5K)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSurvivalFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  survivalFilter === tab.id
                    ? 'bg-blue-600/15 border-blue-500/50 text-blue-500 font-semibold'
                    : 'bg-slate-50 dark:bg-[#0B0E14] border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-3">Token Pool / DEX</th>
                  <th className="py-2.5 px-3 text-right">Age</th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">Initial Liq.</th>
                  <th className="py-2.5 px-3 text-right">Current Liq.</th>
                  <th className="py-2.5 px-3 text-right">24h Volume</th>
                  <th className="py-2.5 px-3 text-right hidden md:table-cell">24h Txns</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Survival Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {survivalLoading && !survival ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={`ask-${idx}`} className="animate-pulse">
                      <td className="py-3 pl-4 pr-3">
                        <div className="space-y-1.5">
                          <div className="w-28 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          <div className="w-20 h-2.5 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="ml-auto w-8 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                      </td>
                      <td className="py-3 px-3 hidden sm:table-cell">
                        <div className="ml-auto w-14 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                      </td>
                      <td className="py-3 px-3">
                        <div className="ml-auto w-14 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                      </td>
                      <td className="py-3 px-3">
                        <div className="ml-auto w-14 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                      </td>
                      <td className="py-3 px-3 hidden md:table-cell">
                        <div className="ml-auto w-14 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                      </td>
                      <td className="py-3 pl-3 pr-4">
                        <div className="ml-auto w-20 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                      </td>
                    </tr>
                  ))
                ) : survivalError && !survival ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      <div className="flex flex-col items-center gap-2">
                        <span>{survivalError}</span>
                        <button
                          type="button"
                          onClick={() => loadSurvival(true)}
                          className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry Scan</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : filteredSurvivalTokens.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No tracked launches match the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredSurvivalTokens.slice(0, 16).map((item) => {
                    const statusBadge =
                      item.survivalStatus === 'healthy_liquidity'
                        ? {
                            label: 'Healthy Liquidity',
                            cls: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/30',
                          }
                        : item.survivalStatus === 'thin_liquidity'
                          ? {
                              label: 'Thin Liquidity',
                              cls: 'text-amber-500 bg-amber-500/10 border-amber-500/30',
                            }
                          : {
                              label: 'Illiquid',
                              cls: 'text-rose-500 bg-rose-500/10 border-rose-500/30',
                            };
                    return (
                      <tr
                        key={item.poolAddress}
                        onClick={() =>
                          runVitalityDiagnostic(item.baseTokenMint || item.poolAddress, true)
                        }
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
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {item.ageDays < 1 ? `${Math.round(item.ageDays * 24)}h` : `${item.ageDays}d`}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 hidden sm:table-cell">
                          {formatCompactCurrency(item.initialLiquidityUsd, 'usd')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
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
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCompactCurrency(item.latestVolume24hUsd, 'usd')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 hidden md:table-cell">
                          <span className="text-emerald-500">{item.buys24h}B</span> /{' '}
                          <span className="text-rose-500">{item.sells24h}S</span>
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right">
                          <span
                            className={`text-[11px] font-mono font-semibold ${
                              item.survivalStatus === 'healthy_liquidity'
                                ? 'text-emerald-500'
                                : item.survivalStatus === 'thin_liquidity'
                                  ? 'text-amber-500'
                                  : 'text-rose-500'
                            }`}
                          >
                            {statusBadge.label}
                          </span>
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

      <CoinGeckoAttribution />
    </div>
  );
};
