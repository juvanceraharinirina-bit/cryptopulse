import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Moon, Play, Search, ShieldCheck, Sun } from 'lucide-react';
import { CoinLogo, MiniSparkline } from '../components/CoinBadge';
import { MotionSection } from '../components/MotionPrimitives';
import { api } from '../services/api';
import {
  AiMarketReport,
  AppTab,
  CurrencyCode,
  GlobalMarketData,
  MarketCoin,
  SolanaNarrativesResponse,
  SolanaPool,
  TokenSurvivalSummary,
} from '../types/crypto';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';
import { AdminView } from './AdminView';

interface ShowcaseViewProps {
  coins: MarketCoin[];
  globalData: GlobalMarketData | null;
  currency: CurrencyCode;
  solanaSlot: number | null;
  priceFlashes?: Record<string, 'up' | 'down'>;
  theme: 'dark' | 'light';
  initialSection?: 'home' | 'admin';
  onToggleTheme: () => void;
  onEnterTerminal: (tab?: AppTab, coinId?: string) => void;
  onInspectSolanaToken?: (queryOrMint: string) => void;
  onSectionChange?: (section: 'home' | 'admin') => void;
  onOpenPresentation?: () => void;
}

export const ShowcaseView: React.FC<ShowcaseViewProps> = ({
  coins,
  globalData,
  currency,
  solanaSlot,
  priceFlashes = {},
  theme,
  initialSection = 'home',
  onToggleTheme,
  onEnterTerminal,
  onInspectSolanaToken,
  onSectionChange,
  onOpenPresentation,
}) => {
  const [section, setSection] = useState<'home' | 'admin'>(initialSection);
  const [heroImageError, setHeroImageError] = useState(false);
  const [survival, setSurvival] = useState<TokenSurvivalSummary | null>(null);
  const [narratives, setNarratives] = useState<SolanaNarrativesResponse | null>(null);
  const [pools, setPools] = useState<SolanaPool[]>([]);
  const [poolsLoading, setPoolsLoading] = useState(true);
  const [dailyReport, setDailyReport] = useState<AiMarketReport | null>(null);
  const [feedTab, setFeedTab] = useState<'markets' | 'pools'>('markets');
  const [vitalityQuickQuery, setVitalityQuickQuery] = useState('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    let cancelled = false;

    api
      .getSolanaSurvival(false)
      .then((res) => {
        if (!cancelled) setSurvival(res);
      })
      .catch(() => {
        // Non-fatal
      });

    api
      .getSolanaNarratives()
      .then((res) => {
        if (!cancelled) setNarratives(res);
      })
      .catch(() => {
        // Non-fatal
      });

    setPoolsLoading(true);
    api
      .getSolanaPools('trending')
      .then((res) => {
        if (!cancelled) setPools(res.pools || []);
      })
      .catch(() => {
        if (!cancelled) setPools([]);
      })
      .finally(() => {
        if (!cancelled) setPoolsLoading(false);
      });

    api
      .getDailyIntelligence('English')
      .then((res) => {
        if (!cancelled) setDailyReport(res.todayReport || res.recentDaily?.[0] || null);
      })
      .catch(() => {
        // Non-fatal
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function navigateSection(next: 'home' | 'admin', anchorId?: string): void {
    setSection(next);
    onSectionChange?.(next);
    if (next === 'home' && anchorId) {
      setTimeout(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleQuickInspectSubmit(e: React.FormEvent): void {
    e.preventDefault();
    const cleaned = vitalityQuickQuery.trim();
    if (!cleaned) {
      onEnterTerminal('analytics');
      return;
    }
    if (onInspectSolanaToken) {
      onInspectSolanaToken(cleaned);
    } else {
      onEnterTerminal('analytics');
    }
  }

  const featuredCoins = useMemo(() => coins.slice(0, 8), [coins]);
  const featuredPools = useMemo(() => pools.slice(0, 8), [pools]);
  const topNarratives = useMemo(() => narratives?.narratives.slice(0, 3) || [], [narratives]);

  const totalMcap = globalData
    ? (globalData.total_market_cap?.[currency] ?? globalData.total_market_cap_usd)
    : null;
  const totalVol = globalData
    ? (globalData.total_volume?.[currency] ?? globalData.total_volume_usd)
    : null;
  const mcapChange24h = globalData?.market_cap_change_percentage_24h_usd ?? null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-[#F3F5F9] flex flex-col">
      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 px-6 lg:px-10 bg-white/92 dark:bg-[#0B0E14]/92 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-8">
        <a
          href="#vitrine"
          onClick={(e) => {
            e.preventDefault();
            navigateSection('home');
          }}
          className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          CryptoPulse
        </a>

        <nav
          aria-label="Site Vitrine Navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          <a
            href="#capabilities"
            onClick={(e) => {
              e.preventDefault();
              navigateSection('home', 'capabilities');
            }}
            className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-4 ${
              section === 'home' ? 'hover:underline' : ''
            }`}
          >
            Capabilities
          </a>
          <a
            href="#live-markets"
            onClick={(e) => {
              e.preventDefault();
              navigateSection('home', 'live-markets');
            }}
            className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Live Markets
          </a>
          <a
            href="#architecture"
            onClick={(e) => {
              e.preventDefault();
              navigateSection('home', 'architecture');
            }}
            className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Architecture
          </a>
          {onOpenPresentation && (
            <button
              type="button"
              onClick={onOpenPresentation}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              3-Min Video
            </button>
          )}
          <a
            href="#admin"
            onClick={(e) => {
              e.preventDefault();
              navigateSection('admin');
            }}
            className={`transition-colors whitespace-nowrap shrink-0 underline-offset-4 ${
              section === 'admin'
                ? 'text-blue-600 dark:text-blue-400 underline font-semibold'
                : 'hover:text-slate-900 dark:hover:text-white hover:underline'
            }`}
          >
            Administration
          </a>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => onEnterTerminal('dashboard')}
            className="btn-primary h-10 px-4 text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            <span>Open Terminal</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {section === 'admin' ? (
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800/80">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => navigateSection('home')}
                className="font-medium hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                Site Vitrine
              </button>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
                Administration
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigateSection('home')}
              className="btn-secondary px-3.5 py-2 text-xs rounded-xl"
            >
              Back to Showcase
            </button>
          </div>

          <AdminView />
        </main>
      ) : (
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-10 lg:py-16 space-y-20">
          {/* Section 1: Proposition & Live Focal Carrier */}
          <MotionSection>
            <section aria-labelledby="vitrine-hero-title" className="space-y-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-8">
                  <div className="space-y-5">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      CoinGecko Market Data · Solana Mainnet RPC · Gemini AI
                    </p>
                    <h1
                      id="vitrine-hero-title"
                      className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08] text-balance"
                      style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)' }}
                    >
                      Institutional market telemetry and Solana on-chain intelligence.
                    </h1>
                    <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                      CryptoPulse streams live CoinGecko asset pricing, Raydium and Orca DEX
                      liquidity pools, 7-day and 30-day token survival cohorts, read-only Phantom
                      wallet balances, and daily Gemini research briefings in one workspace.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 pt-1">
                    <button
                      type="button"
                      onClick={() => onEnterTerminal('dashboard')}
                      className="btn-primary h-11 px-6 text-sm rounded-xl whitespace-nowrap shrink-0"
                    >
                      <span>Open Analytics Terminal</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEnterTerminal('analytics')}
                      className="text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <span>Inspect Solana Token Vitality</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                    {onOpenPresentation && (
                      <button
                        type="button"
                        onClick={onOpenPresentation}
                        className="btn-secondary h-11 px-4 text-xs rounded-xl whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 text-blue-500" />
                        <span>Watch 3-Min Guide</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="relative h-full min-h-[300px] lg:min-h-[400px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800/90 bg-slate-900">
                    {!heroImageError ? (
                      <img
                        src="/src/assets/images/hero_crypto_showcase_1796159079939.jpg"
                        alt="CryptoPulse institutional crypto and Solana telemetry geometry"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImageError(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-900 via-[#111827] to-blue-950 flex items-center justify-center p-8 text-center">
                        <div className="space-y-2">
                          <div className="text-lg font-display font-bold text-white">
                            CryptoPulse Telemetry
                          </div>
                          <p className="text-xs text-slate-400">
                            Live CoinGecko &amp; Solana Mainnet-Beta Analytics
                          </p>
                        </div>
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
                    />
                    <div className="absolute bottom-0 inset-x-0 p-6 flex flex-wrap items-end justify-between gap-4 text-xs text-slate-200">
                      <div className="space-y-1">
                        <div className="font-semibold text-white">
                          {globalData?.fear_greed_label
                            ? `Market Regime: ${globalData.fear_greed_label} (${globalData.fear_greed_index}/100)`
                            : 'Live Mainnet & Market Telemetry'}
                        </div>
                        {globalData && (
                          <div className="font-mono tabular-nums text-slate-300">
                            BTC {globalData.btc_dominance.toFixed(1)}% · ETH{' '}
                            {globalData.eth_dominance.toFixed(1)}% · SOL{' '}
                            {globalData.sol_dominance.toFixed(2)}%
                          </div>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-slate-200">
                        {solanaSlot ? `Slot #${solanaSlot.toLocaleString()}` : 'Mainnet-Beta'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Full-Width 4-Column Live KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Global Market Cap
                  </div>
                  <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {totalMcap !== null ? formatCompactCurrency(totalMcap, currency) : '—'}
                  </div>
                  <div
                    className={`mt-1 text-xs font-mono tabular-nums ${
                      mcapChange24h === null
                        ? 'text-slate-500'
                        : mcapChange24h >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {mcapChange24h !== null
                      ? `${mcapChange24h >= 0 ? '▲' : '▼'} ${formatPercent(mcapChange24h)} (24h)`
                      : 'CoinGecko live feed'}
                  </div>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">24h Spot Volume</div>
                  <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {totalVol !== null ? formatCompactCurrency(totalVol, currency) : '—'}
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {globalData
                      ? `${globalData.active_cryptocurrencies.toLocaleString()} active assets`
                      : 'Global exchanges'}
                  </div>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Solana Pools Tracked
                  </div>
                  <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {survival ? survival.totalTracked.toLocaleString() : '—'}
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {survival
                      ? `${survival.day7SurvivalRatePct.toFixed(1)}% 7-day survival`
                      : 'GeckoTerminal + DexScreener'}
                  </div>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Solana Mainnet Slot
                  </div>
                  <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {solanaSlot ? solanaSlot.toLocaleString() : '—'}
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {globalData
                      ? `SOL share ${globalData.sol_dominance.toFixed(2)}%`
                      : 'Mainnet RPC stream'}
                  </div>
                </div>
              </div>
            </section>
          </MotionSection>

          {/* Section 2: Core Capabilities & Live System Proof (01 - 04) */}
          <MotionSection delay={0.05}>
            <section id="capabilities" aria-labelledby="capabilities-heading" className="space-y-6">
              <div className="space-y-2">
                <h2
                  id="capabilities-heading"
                  className="text-2xl lg:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance"
                >
                  Built for on-chain Solana verification and global market clarity
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                  Every indicator, liquidity ratio, and briefing below is computed from live API
                  streams and historical cohort tracking.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* 01. Token Vitality + Direct Live Lookup */}
                <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                      01. Solana Token Vitality &amp; Survival Tracker
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                      Inspect any Solana SPL mint address or symbol to verify active pool
                      liquidity, track 7-day and 30-day cohort retention, audit mint and freeze
                      authorities via Mainnet RPC, and inspect OHLCV pool history.
                    </p>
                    {survival && (
                      <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span>
                          {
                            survival.tokens.filter((t) => t.survivalStatus === 'healthy_liquidity')
                              .length
                          }{' '}
                          healthy pools
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{survival.day7SurvivalRatePct.toFixed(1)}% 7-day survival</span>
                        <span aria-hidden="true">·</span>
                        <span>{survival.day30SurvivalRatePct.toFixed(1)}% 30-day retention</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <form
                      onSubmit={handleQuickInspectSubmit}
                      className="flex items-center gap-2 flex-1 max-w-md"
                    >
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={vitalityQuickQuery}
                          onChange={(e) => setVitalityQuickQuery(e.target.value)}
                          placeholder="Paste Solana mint or symbol (e.g. JUP)..."
                          aria-label="Solana token mint or symbol"
                          className="w-full h-9 pl-8 pr-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn-secondary h-9 px-3.5 text-xs rounded-lg"
                      >
                        Inspect
                      </button>
                    </form>
                    <button
                      type="button"
                      onClick={() => onEnterTerminal('analytics')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <span>Open Solana Analytics</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 02. Narrative Sector Rotation */}
                <div className="lg:col-span-1 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                      02. Solana Narrative Rotation
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Track weekly capital rotation across Layer-1 SOL, Solana DeFi DEXs, Liquid
                      Staking, DePIN &amp; AI compute, and Meme liquidity sectors.
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2.5">
                    {topNarratives.length > 0 ? (
                      topNarratives.map((n) => (
                        <div
                          key={n.id}
                          className="flex items-center justify-between text-xs font-mono tabular-nums"
                        >
                          <span className="font-sans text-slate-700 dark:text-slate-200 truncate pr-2">
                            {n.name}
                          </span>
                          <span
                            className={
                              n.weeklyReturnPct >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {n.weeklyReturnPct >= 0 ? '▲' : '▼'} {formatPercent(n.weeklyReturnPct)}{' '}
                            (7d)
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="text-xs text-slate-500">Live sector rotation metrics</div>
                    )}
                    <button
                      type="button"
                      onClick={() => onEnterTerminal('insights')}
                      className="pt-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>View Market Insights</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 03. Read-Only Phantom & SPL Wallet Sync */}
                <div className="lg:col-span-1 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                      03. Read-Only Wallet Inspection
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Connect Phantom, Solflare, or Backpack, or enter any Base58 public address to
                      inspect SOL balances, SPL tokens, live valuations, and mainnet signatures.
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Read-only · No private keys
                    </span>
                    <button
                      type="button"
                      onClick={() => onEnterTerminal('solana')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Inspect Wallet</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 04. Live Today's Gemini AI Market Intelligence */}
                <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                        04. Daily Market Intelligence &amp; AI Reports
                      </h3>
                      {dailyReport && (
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {dailyReport.reportDate || 'Latest'} · {dailyReport.marketRegime}
                        </span>
                      )}
                    </div>
                    {dailyReport ? (
                      <div className="space-y-1.5">
                        <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {dailyReport.title}
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 max-w-2xl">
                          {dailyReport.summary}
                        </p>
                      </div>
                    ) : (
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                        Generate structured 24h, 7d, or 30d market briefings synthesized from live
                        CoinGecko and Solana DEX pool snapshots, saved to your archive.
                      </p>
                    )}
                  </div>
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Automated daily synthesis · English, French &amp; Malagasy briefings
                    </div>
                    <button
                      type="button"
                      onClick={() => onEnterTerminal('reports')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Open AI Reports</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </MotionSection>

          {/* Section 3: Live Market & On-Chain DEX Proof Table */}
          <MotionSection delay={0.08}>
            <section id="live-markets" aria-labelledby="live-markets-heading" className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2
                    id="live-markets-heading"
                    className="text-xl lg:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white"
                  >
                    Live Market &amp; On-Chain DEX Feed
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {feedTab === 'markets'
                      ? 'Real-time spot prices, 7-day trendlines, and liquidity streamed from CoinGecko API'
                      : 'Active Solana liquidity pools streamed from GeckoTerminal & DexScreener'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div
                    role="tablist"
                    aria-label="Live feed dataset"
                    className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#12161F] border border-slate-200 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={feedTab === 'markets'}
                      onClick={() => setFeedTab('markets')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        feedTab === 'markets'
                          ? 'bg-white dark:bg-[#1C2333] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Top Crypto Markets
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={feedTab === 'pools'}
                      onClick={() => setFeedTab('pools')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        feedTab === 'pools'
                          ? 'bg-white dark:bg-[#1C2333] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Solana DEX Pools
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onEnterTerminal(feedTab === 'markets' ? 'markets' : 'analytics')}
                    className="btn-secondary px-4 py-2 text-xs rounded-xl"
                  >
                    <span>
                      {feedTab === 'markets' ? 'Explore All Markets' : 'Open Pool Analytics'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
                {feedTab === 'markets' ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                          <th className="py-3.5 pl-6 pr-3">#</th>
                          <th className="py-3.5 px-3">Asset</th>
                          <th className="py-3.5 px-4 text-right">Price</th>
                          <th className="py-3.5 px-4 text-right">1h</th>
                          <th className="py-3.5 px-4 text-right">24h</th>
                          <th className="py-3.5 px-4 text-right">24h Volume</th>
                          <th className="py-3.5 px-4 text-right">Market Cap</th>
                          <th className="py-3.5 pl-4 pr-6 text-right hidden sm:table-cell">
                            7d Trend
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                        {featuredCoins.length === 0 ? (
                          [0, 1, 2, 3, 4, 5].map((idx) => (
                            <tr key={idx} className="animate-pulse">
                              <td className="py-3.5 pl-6 pr-3"><div className="h-3 w-4 rounded bg-slate-200 dark:bg-slate-800" /></td>
                              <td className="py-3.5 px-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-800" />
                                  <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                                </div>
                              </td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-12 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-12 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 pl-4 pr-6 hidden sm:table-cell"><div className="h-6 w-20 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                            </tr>
                          ))
                        ) : (
                          featuredCoins.map((coin) => {
                            const pct1h = coin.price_change_percentage_1h_in_currency ?? 0;
                            const pct24h = coin.price_change_percentage_24h ?? 0;
                            const pct7d = coin.price_change_percentage_7d_in_currency ?? pct24h;
                            const flash = priceFlashes[coin.id];
                            return (
                              <tr
                                key={coin.id}
                                onClick={() => onEnterTerminal('analytics', coin.id)}
                                className={`hover:bg-slate-50 dark:hover:bg-[#161C29] cursor-pointer transition-colors ${
                                  flash === 'up'
                                    ? 'price-flash-up'
                                    : flash === 'down'
                                      ? 'price-flash-down'
                                      : ''
                                }`}
                              >
                                <td className="py-3.5 pl-6 pr-3 font-mono text-xs tabular-nums text-slate-500">
                                  {coin.market_cap_rank}
                                </td>
                                <td className="py-3.5 px-3">
                                  <div className="flex items-center gap-3">
                                    <CoinLogo
                                      src={coin.image}
                                      symbol={coin.symbol}
                                      name={coin.name}
                                      size="sm"
                                    />
                                    <div className="flex items-baseline gap-2 min-w-0">
                                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                                        {coin.name}
                                      </span>
                                      <span className="text-xs font-mono uppercase text-slate-500">
                                        {coin.symbol}
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td
                                  className={`py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white ${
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
                                  className={`py-3.5 px-4 text-right font-mono text-xs tabular-nums ${
                                    pct1h >= 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {pct1h >= 0 ? '▲' : '▼'} {formatPercent(pct1h)}
                                </td>
                                <td
                                  className={`py-3.5 px-4 text-right font-mono tabular-nums font-medium ${
                                    pct24h >= 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {pct24h >= 0 ? '▲' : '▼'} {formatPercent(pct24h)}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {formatCompactCurrency(coin.total_volume, currency)}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {formatCompactCurrency(coin.market_cap, currency)}
                                </td>
                                <td className="py-3.5 pl-4 pr-6 hidden sm:table-cell">
                                  <div className="flex justify-end">
                                    <MiniSparkline
                                      prices={coin.sparkline_in_7d?.price}
                                      positive={pct7d >= 0}
                                      width={88}
                                      height={26}
                                    />
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                          <th className="py-3.5 pl-6 pr-3">Pool Pair</th>
                          <th className="py-3.5 px-4">DEX Venue</th>
                          <th className="py-3.5 px-4 text-right">Price (USD)</th>
                          <th className="py-3.5 px-4 text-right">24h</th>
                          <th className="py-3.5 px-4 text-right">24h Volume</th>
                          <th className="py-3.5 px-4 text-right">Liquidity</th>
                          <th className="py-3.5 pl-4 pr-6 text-right">24h Txns</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                        {poolsLoading ? (
                          [0, 1, 2, 3, 4, 5].map((idx) => (
                            <tr key={idx} className="animate-pulse">
                              <td className="py-3.5 pl-6 pr-3">
                                <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                                <div className="h-2.5 w-16 rounded bg-slate-100 dark:bg-slate-800/60 mt-1.5" />
                              </td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800" /></td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-12 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 px-4"><div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                              <td className="py-3.5 pl-4 pr-6"><div className="h-3.5 w-20 rounded bg-slate-200 dark:bg-slate-800 ml-auto" /></td>
                            </tr>
                          ))
                        ) : featuredPools.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                              Solana DEX pool feed temporarily unavailable.
                            </td>
                          </tr>
                        ) : (
                          featuredPools.map((pool) => {
                            const pct24 = pool.priceChange24hPct ?? 0;
                            const isUp = pct24 >= 0;
                            return (
                              <tr
                                key={pool.address}
                                onClick={() => {
                                  if (onInspectSolanaToken && pool.baseTokenMint) {
                                    onInspectSolanaToken(pool.baseTokenMint);
                                  } else {
                                    onEnterTerminal('analytics');
                                  }
                                }}
                                className="hover:bg-slate-50 dark:hover:bg-[#161C29] cursor-pointer transition-colors"
                              >
                                <td className="py-3.5 pl-6 pr-3">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {pool.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    {pool.baseTokenSymbol} / {pool.quoteTokenSymbol}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                                  {pool.dex}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                                  {formatCurrency(pool.priceUsd, 'usd')}
                                </td>
                                <td
                                  className={`py-3.5 px-4 text-right font-mono tabular-nums font-medium ${
                                    isUp
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {isUp ? '▲' : '▼'} {formatPercent(pct24)}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {formatCompactCurrency(pool.volume24hUsd, 'usd')}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {formatCompactCurrency(pool.liquidityUsd, 'usd')}
                                </td>
                                <td className="py-3.5 pl-4 pr-6 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                  {pool.txns24h.buys.toLocaleString()}B /{' '}
                                  {pool.txns24h.sells.toLocaleString()}S
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </MotionSection>

          {/* Section 4: Verified Three-Layer Architecture & Administration */}
          <MotionSection delay={0.1}>
            <section
              id="architecture"
              aria-labelledby="architecture-heading"
              className="rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-8 space-y-6"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <h2
                    id="architecture-heading"
                    className="text-xl lg:text-2xl font-display font-bold text-slate-900 dark:text-white"
                  >
                    Verified Production Architecture &amp; Operations
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Every API request runs strictly server-side with deduplication, smart TTL
                    caching, WebSocket tick broadcasting, and persistent cloud
                    storage.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEnterTerminal('dashboard')}
                    className="btn-primary h-11 px-5 text-xs rounded-xl"
                  >
                    <span>Launch Terminal</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('admin')}
                    className="btn-secondary h-11 px-5 text-xs rounded-xl"
                  >
                    <ShieldCheck className="w-4 h-4 text-blue-500" />
                    <span>Open Administration</span>
                  </button>
                </div>
              </div>

              <div className="pt-6 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
                <div className="space-y-1.5">
                  <div className="font-display font-semibold text-slate-900 dark:text-white">
                    01. Market &amp; DEX Proxy
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Server-side CoinGecko v3, GeckoTerminal v2, and DexScreener integration with
                    live 12-second WebSocket price streaming.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="font-display font-semibold text-slate-900 dark:text-white">
                    02. Solana Mainnet-Beta RPC
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Multi-RPC failover inspecting SPL/Token-2022 accounts, mint/freeze authority
                    status, and confirmed mainnet signatures.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="font-display font-semibold text-slate-900 dark:text-white">
                    03. Cloud Sync &amp; Gemini AI
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Synced portfolio, alerts, and cohort history paired with Firebase Google
                    Auth and Gemini daily market briefings.
                  </p>
                </div>
              </div>
            </section>
          </MotionSection>
        </main>
      )}

      {/* Quiet Single-Level Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white/60 dark:bg-[#0D1119]/80">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-display font-semibold text-slate-900 dark:text-white">
              CryptoPulse
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onEnterTerminal('dashboard')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Analytics Terminal
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onEnterTerminal('analytics')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Solana Vitality
            </button>
            {onOpenPresentation && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenPresentation}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  3-Min Video Guide
                </button>
              </>
            )}
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => navigateSection('admin')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Administration
            </button>
          </div>

          <div className="flex items-center gap-4">
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Data by CoinGecko API
            </a>
            <span aria-hidden="true">·</span>
            <span>Solana Mainnet-Beta</span>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
