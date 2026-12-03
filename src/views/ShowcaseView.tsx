import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Moon, ShieldCheck, Sun } from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo } from '../components/CoinBadge';
import { MotionSection } from '../components/MotionPrimitives';
import { api } from '../services/api';
import {
  AppTab,
  CurrencyCode,
  GlobalMarketData,
  MarketCoin,
  SolanaNarrativesResponse,
  TokenSurvivalSummary,
} from '../types/crypto';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';
import { AdminView } from './AdminView';

interface ShowcaseViewProps {
  coins: MarketCoin[];
  globalData: GlobalMarketData | null;
  currency: CurrencyCode;
  solanaSlot: number | null;
  theme: 'dark' | 'light';
  initialSection?: 'home' | 'admin';
  onToggleTheme: () => void;
  onEnterTerminal: (tab?: AppTab, coinId?: string) => void;
  onSectionChange?: (section: 'home' | 'admin') => void;
}

export const ShowcaseView: React.FC<ShowcaseViewProps> = ({
  coins,
  globalData,
  currency,
  solanaSlot,
  theme,
  initialSection = 'home',
  onToggleTheme,
  onEnterTerminal,
  onSectionChange,
}) => {
  const [section, setSection] = useState<'home' | 'admin'>(initialSection);
  const [heroImageError, setHeroImageError] = useState(false);
  const [survival, setSurvival] = useState<TokenSurvivalSummary | null>(null);
  const [narratives, setNarratives] = useState<SolanaNarrativesResponse | null>(null);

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

  const featuredCoins = useMemo(() => coins.slice(0, 6), [coins]);
  const topNarratives = useMemo(() => narratives?.narratives.slice(0, 3) || [], [narratives]);

  const totalMcap = globalData
    ? (globalData.total_market_cap?.[currency] ?? globalData.total_market_cap_usd)
    : null;
  const totalVol = globalData
    ? (globalData.total_volume?.[currency] ?? globalData.total_volume_usd)
    : null;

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
          Solana Pulse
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

        <div className="flex items-center gap-3 shrink-0">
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
          {/* Hero Split Section */}
          <MotionSection>
            <section aria-labelledby="vitrine-hero-title" className="space-y-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-6">
                  <div className="space-y-5">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      CoinGecko Market Data · Solana Mainnet RPC · Gemini AI Intelligence
                    </p>
                    <h1
                      id="vitrine-hero-title"
                      className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08] text-balance"
                      style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)' }}
                    >
                      Real-time crypto markets and Solana token vitality in one workspace.
                    </h1>
                    <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                      Solana Pulse centralizes live CoinGecko market capitalization, Solana on-chain DEX
                      pool liquidity tracking, 7-day and 30-day token survival diagnostics, Phantom wallet
                      portfolio inspection, and automated Gemini market briefings.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-2">
                    <button
                      type="button"
                      onClick={() => onEnterTerminal('dashboard')}
                      className="btn-primary h-11 px-6 text-sm rounded-xl"
                    >
                      <span>Open Analytics Terminal</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('admin')}
                      className="btn-secondary h-11 px-5 text-sm rounded-xl"
                    >
                      <ShieldCheck className="w-4 h-4 text-blue-500" />
                      <span>Administration</span>
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="relative h-full min-h-[280px] lg:min-h-[380px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800/90 bg-slate-900">
                    {!heroImageError ? (
                      <img
                        src="/src/assets/images/hero_crypto_showcase_1796159079939.jpg"
                        alt="Solana Pulse institutional crypto and on-chain telemetry geometry"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImageError(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-900 via-[#111827] to-blue-950 flex items-center justify-center p-8 text-center">
                        <div className="space-y-2">
                          <div className="text-lg font-display font-bold text-white">
                            Solana Pulse Telemetry
                          </div>
                          <p className="text-xs text-slate-400">
                            Live CoinGecko &amp; Solana Mainnet-Beta Analytics
                          </p>
                        </div>
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
                    />
                    <div className="absolute bottom-0 inset-x-0 p-5 flex items-center justify-between gap-4 text-xs text-slate-200">
                      <span className="font-medium">
                        {globalData?.fear_greed_label
                          ? `Market Regime: ${globalData.fear_greed_label}`
                          : 'Live Mainnet & Market Telemetry'}
                      </span>
                      <span className="font-mono tabular-nums text-slate-300">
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
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                    {globalData
                      ? `${formatPercent(globalData.market_cap_change_percentage_24h_usd)} (24h)`
                      : 'CoinGecko live feed'}
                  </div>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">24h Spot Volume</div>
                  <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {totalVol !== null ? formatCompactCurrency(totalVol, currency) : '—'}
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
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
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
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
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                    {globalData
                      ? `SOL share ${globalData.sol_dominance.toFixed(2)}%`
                      : 'Mainnet RPC stream'}
                  </div>
                </div>
              </div>
            </section>
          </MotionSection>

          {/* Core Capabilities Bento Grid (01 - 04 Editorial Numbered) */}
          <MotionSection delay={0.05}>
            <section id="capabilities" aria-labelledby="capabilities-heading" className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-2">
                  <h2
                    id="capabilities-heading"
                    className="text-2xl lg:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white"
                  >
                    Built for on-chain Solana conviction and global market clarity
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                    Every indicator and metric across the platform is computed from live API streams
                    and persisted PostgreSQL history.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                      01. Solana Token Vitality &amp; Survival Tracker
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                      Inspect any Solana SPL mint address or symbol to verify whether liquidity is
                      genuinely alive, track 7-day and 30-day cohort retention, audit mint and freeze
                      authorities via Mainnet RPC, and view OHLCV pool history.
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {survival
                        ? `${survival.newLaunchCount} recent launches · ${survival.day30SurvivalRatePct.toFixed(1)}% 30-day liquidity retention`
                        : 'Real-time DEX pool & SPL mint inspection'}
                    </div>
                    <button
                      type="button"
                      onClick={() => onEnterTerminal('analytics')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Open Solana Analytics</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-1 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                      02. Solana Narrative Rotation
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Track weekly market share shifts across Layer-1 SOL, Solana DeFi DEXs, Liquid
                      Staking, DePIN &amp; AI compute, and Meme liquidity sectors.
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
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
                              n.weeklyReturnPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                            }
                          >
                            {formatPercent(n.weeklyReturnPct)} (7d)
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

                <div className="lg:col-span-1 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                      03. Read-Only Phantom &amp; SPL Wallet Sync
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Connect Phantom, Solflare, Backpack, or inspect any Base58 public address to
                      read SOL balances, SPL tokens, live USD/EUR/BTC valuations, and recent mainnet
                      signatures.
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">Zero private keys requested</span>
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

                <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                      04. Daily Market Intelligence &amp; AI Reports
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                      Generate structured 24h, 7d, or 30d executive briefings grounded exclusively in
                      live CoinGecko and Solana DEX pool snapshots, exportable for research review.
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Automated daily synthesis · English &amp; French report output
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

          {/* Live Market Snapshot Proof Table */}
          <MotionSection delay={0.08}>
            <section id="live-markets" aria-labelledby="live-markets-heading" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2
                    id="live-markets-heading"
                    className="text-xl lg:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white"
                  >
                    Live Market Feed
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Real-time prices and 24h liquidity streamed from CoinGecko API
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEnterTerminal('markets')}
                  className="btn-secondary px-4 py-2 text-xs rounded-xl"
                >
                  <span>Explore All Markets</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-3.5 pl-6 pr-3">#</th>
                        <th className="py-3.5 px-3">Asset</th>
                        <th className="py-3.5 px-4 text-right">Price</th>
                        <th className="py-3.5 px-4 text-right">24h Change</th>
                        <th className="py-3.5 px-4 text-right">24h Volume</th>
                        <th className="py-3.5 pl-4 pr-6 text-right">Market Cap</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                      {featuredCoins.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                            Loading live market prices...
                          </td>
                        </tr>
                      ) : (
                        featuredCoins.map((coin) => {
                          const pct = coin.price_change_percentage_24h ?? 0;
                          const isUp = pct >= 0;
                          return (
                            <tr
                              key={coin.id}
                              onClick={() => onEnterTerminal('analytics', coin.id)}
                              className="hover:bg-slate-50 dark:hover:bg-[#161C29] cursor-pointer transition-colors"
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
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                                {formatCurrency(coin.current_price, currency)}
                              </td>
                              <td
                                className={`py-3.5 px-4 text-right font-mono tabular-nums font-medium ${
                                  isUp ? 'text-emerald-500' : 'text-rose-500'
                                }`}
                              >
                                {formatPercent(pct)}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {formatCompactCurrency(coin.total_volume, currency)}
                              </td>
                              <td className="py-3.5 pl-4 pr-6 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {formatCompactCurrency(coin.market_cap, currency)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </MotionSection>

          {/* Platform Architecture & Dedicated Administration Entry */}
          <MotionSection delay={0.1}>
            <section
              id="architecture"
              aria-labelledby="architecture-heading"
              className="rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
            >
              <div className="space-y-2 max-w-2xl">
                <h2
                  id="architecture-heading"
                  className="text-xl font-display font-bold text-slate-900 dark:text-white"
                >
                  Platform Operations &amp; Administration Console
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Monitor CoinGecko, GeckoTerminal, DexScreener, Solana Mainnet RPC, Cloud SQL
                  PostgreSQL, and Gemini AI telemetry, inspect API logs, trigger live WebSocket
                  broadcasts, and manage workspace accounts directly from the showcase portal.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => navigateSection('admin')}
                  className="btn-primary h-11 px-5 text-xs rounded-xl"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Open Administration</span>
                </button>
              </div>
            </section>
          </MotionSection>
        </main>
      )}

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white/60 dark:bg-[#0D1119]/80">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-display font-semibold text-slate-900 dark:text-white">
              Solana Pulse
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
            <CoinGeckoAttribution />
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
