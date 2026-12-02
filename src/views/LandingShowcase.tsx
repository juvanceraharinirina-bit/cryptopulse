import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BellRing,
  ChevronRight,
  Layers,
  Lock,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo, MiniSparkline } from '../components/CoinBadge';
import { api } from '../services/api';
import {
  AppTab,
  CurrencyCode,
  GlobalMarketData,
  MarketCoin,
  SolanaWalletPortfolio,
} from '../types/crypto';
import {
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  shortenAddress,
} from '../utils/formatters';

interface LandingShowcaseProps {
  coins: MarketCoin[];
  globalData: GlobalMarketData | null;
  currency: CurrencyCode;
  priceFlashes?: Record<string, 'up' | 'down'>;
  solanaSlot?: number | null;
  isAuthenticated?: boolean;
  onEnterApp: (tab?: AppTab, coinId?: string) => void;
  onOpenConnectModal: () => void;
}

const HERO_IMAGE = '/src/assets/images/hero_crypto_showcase_1796159079939.jpg';
const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface BentoSpotlightCardProps {
  id?: string;
  delay?: number;
  className?: string;
  children: React.ReactNode;
}

const BentoSpotlightCard: React.FC<BentoSpotlightCardProps> = ({
  id,
  delay = 0,
  className = '',
  children,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [spotlight, setSpotlight] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>): void {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSpotlight({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  }

  return (
    <motion.div
      ref={cardRef}
      id={id}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.45, delay, ease: EASE_SETTLE }}
      whileHover={{ y: -3 }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setSpotlight((s) => ({ ...s, active: false }))}
      className={`relative overflow-hidden transition-colors duration-200 hover:border-slate-700/90 ${className}`}
    >
      {/* Subtle pointer-tracking radial sheen (opacity-only transition) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spotlight.active ? 1 : 0,
          background: `radial-gradient(420px circle at ${spotlight.x}px ${spotlight.y}px, rgba(59, 130, 246, 0.08), transparent 60%)`,
        }}
      />
      <div className="relative z-10 h-full flex flex-col justify-between gap-6">{children}</div>
    </motion.div>
  );
};

export const LandingShowcase: React.FC<LandingShowcaseProps> = ({
  coins,
  globalData,
  currency,
  priceFlashes = {},
  solanaSlot = null,
  isAuthenticated = false,
  onEnterApp,
  onOpenConnectModal,
}) => {
  const [previewTab, setPreviewTab] = useState<'markets' | 'solana' | 'architecture'>('markets');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Interactive Solana Mainnet demo probe inside the showcase
  const [probeAddress, setProbeAddress] = useState(
    'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn'
  );
  const [probeData, setProbeData] = useState<SolanaWalletPortfolio | null>(null);
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeError, setProbeError] = useState('');

  // Scroll-linked top progress & subtle hero image parallax (GPU transform-only)
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 30,
    restDelta: 0.001,
  });
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroMediaY = useTransform(heroScroll, [0, 1], ['0%', '10%']);
  const heroMediaScale = useTransform(heroScroll, [0, 1], [1, 1.06]);

  const featuredCoins = coins.slice(0, 4);
  const topMarketRows = coins.slice(0, 6);

  async function handleInspectSolana(e?: React.FormEvent, silent: boolean = false): Promise<void> {
    if (e) e.preventDefault();
    if (!silent) {
      setProbeError('');
      setProbeLoading(true);
    }
    try {
      const data = await api.getSolanaWalletPortfolio(probeAddress.trim());
      setProbeData(data);
    } catch (err) {
      if (!silent) {
        setProbeError(err instanceof Error ? err.message : 'Unable to fetch Solana wallet.');
      }
    } finally {
      if (!silent) setProbeLoading(false);
    }
  }

  useEffect(() => {
    if (previewTab !== 'solana' || !probeData) return;
    const timer = setInterval(() => {
      void handleInspectSolana(undefined, true);
    }, 12_000);
    return () => clearInterval(timer);
  }, [previewTab, probeData?.address]);

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#F3F5F9]">
      {/* Strict 3-Zone Top Bar Contract */}
      <motion.header
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: EASE_SETTLE }}
        className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0B0E14]/90 backdrop-blur-md"
      >
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark (single line, no pills/subtitles) */}
          <a
            href="#top"
            className="flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0 group"
          >
            <span className="w-8 h-8 rounded-xl bg-gradient-to-b from-blue-500 to-blue-600 border border-blue-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] flex items-center justify-center transition-transform duration-200 group-hover:scale-105 group-hover:rotate-[-3deg]">
              <Activity className="w-4 h-4 text-white" />
            </span>
            <span>CryptoPulse</span>
          </a>

          {/* Zone 2: 4 Concise Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            {[
              { href: '#capabilities', label: 'Capabilities' },
              { href: '#live-preview', label: 'Live Preview' },
              { href: '#solana-engine', label: 'Solana RPC' },
              { href: '#architecture', label: 'Architecture' },
            ].map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="relative py-1 hover:text-white transition-colors whitespace-nowrap shrink-0 after:absolute after:bottom-0 after:left-0 after:h-[1.5px] after:w-full after:origin-left after:scale-x-0 hover:after:scale-x-100 after:bg-blue-500 after:transition-transform after:duration-200"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center shrink-0">
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.15, ease: EASE_SETTLE }}
              onClick={() => onEnterApp('dashboard')}
              className="btn-primary px-4 py-2 text-xs rounded-xl group"
            >
              <span>{isAuthenticated ? 'Open Terminal' : 'Sign In'}</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </motion.button>
          </div>
        </div>

        {/* Scroll Progress Hairline (GPU transform scaleX) */}
        <motion.div
          aria-hidden="true"
          className="h-[2px] w-full origin-left bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400"
          style={{ scaleX: smoothProgress }}
        />
      </motion.header>

      <main id="top" className="max-w-[1280px] mx-auto px-6">
        {/* Hero Split Section */}
        <section
          ref={heroRef}
          className="pt-14 pb-12 lg:pt-20 lg:pb-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch"
        >
          {/* Left Copy Column with Orchestrated Stagger */}
          <motion.div
            initial="hidden"
            animate="visible"
            variants={{
              hidden: {},
              visible: {
                transition: { staggerChildren: 0.08 },
              },
            }}
            className="lg:col-span-6 flex flex-col justify-center"
          >
            <motion.div
              variants={{
                hidden: { opacity: 0, y: 10 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE_SETTLE } },
              }}
              className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-5"
            >
              <span>CoinGecko API</span>
              <span aria-hidden="true">·</span>
              <span>Solana Mainnet-Beta</span>
              <span aria-hidden="true">·</span>
              <span>Real-Time WebSocket</span>
            </motion.div>

            <motion.h1
              variants={{
                hidden: { opacity: 0, y: 16 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_SETTLE } },
              }}
              className="font-display font-bold tracking-tight text-white leading-[1.08]"
              style={{
                fontSize: 'clamp(2.25rem, 4vw, 3.6rem)',
                textWrap: 'balance',
              }}
            >
              Real-Time Crypto Analytics and Solana Portfolio Telemetry
            </motion.h1>

            <motion.p
              variants={{
                hidden: { opacity: 0, y: 14 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.48, ease: EASE_SETTLE } },
              }}
              className="mt-5 text-base text-slate-400 leading-relaxed max-w-xl"
            >
              Monitor live global market capitalization, compare multi-asset performance,
              trigger automated server-side price alerts, and value SPL token wallets directly
              against Solana Mainnet-Beta.
            </motion.p>

            <motion.div
              variants={{
                hidden: { opacity: 0, y: 12 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_SETTLE } },
              }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.16, ease: EASE_SETTLE }}
                onClick={() => onEnterApp('dashboard')}
                className="btn-primary px-6 py-3 text-sm rounded-xl group"
              >
                <span>Open Live Terminal</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.16, ease: EASE_SETTLE }}
                onClick={() => onEnterApp('solana')}
                className="btn-secondary px-5 py-3 text-sm rounded-xl"
              >
                <Wallet className="w-4 h-4 text-emerald-400" />
                <span>Inspect Solana Wallet</span>
              </motion.button>
            </motion.div>
          </motion.div>

          {/* Right Focal Visual + Live Market Overlay with Scroll Parallax */}
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.1, ease: EASE_SETTLE }}
            className="lg:col-span-6 relative rounded-2xl border border-slate-800 bg-[#12161F] overflow-hidden min-h-[340px] flex flex-col justify-end group"
          >
            {!heroImgFailed ? (
              <motion.img
                src={HERO_IMAGE}
                alt="CryptoPulse real-time financial telemetry prism"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                initial={{ scale: 1.07, opacity: 0.7 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.85, ease: EASE_SETTLE }}
                style={{ y: heroMediaY, scale: heroMediaScale }}
                className="absolute inset-0 w-full h-full object-cover will-change-transform"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-[#0F172A] to-blue-950/50" />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/55 to-transparent" />

            {/* Live CoinGecko Snapshot Cards anchored inside visual frame */}
            <div className="relative z-10 p-5 sm:p-6">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-3">
                <span>Live CoinGecko Stream</span>
                <button
                  type="button"
                  onClick={() => onEnterApp('markets')}
                  className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 font-medium group/link"
                >
                  <span>Full Market</span>
                  <ChevronRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover/link:translate-x-0.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {featuredCoins.map((coin, idx) => {
                  const pct = coin.price_change_percentage_24h ?? 0;
                  const isUp = pct >= 0;
                  const flash = priceFlashes[coin.id];
                  return (
                    <motion.button
                      key={coin.id}
                      type="button"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.38,
                        delay: 0.24 + idx * 0.055,
                        ease: EASE_SETTLE,
                      }}
                      whileHover={{ y: -3, scale: 1.015 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => onEnterApp('analytics', coin.id)}
                      className={`text-left rounded-lg bg-[#0B0E14]/85 backdrop-blur-md border border-slate-800 hover:border-blue-500/60 p-3 transition-colors ${
                        flash === 'up'
                          ? 'price-flash-up'
                          : flash === 'down'
                            ? 'price-flash-down'
                            : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
                        <span className="text-xs font-mono uppercase font-semibold text-white">
                          {coin.symbol}
                        </span>
                      </div>
                      <div
                        className={`mt-2 font-mono text-sm font-bold tabular-nums text-white ${
                          flash === 'up'
                            ? 'price-text-up'
                            : flash === 'down'
                              ? 'price-text-down'
                              : ''
                        }`}
                      >
                        {formatCurrency(coin.current_price, currency)}
                      </div>
                      <div
                        className={`text-[11px] font-mono tabular-nums ${
                          isUp ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPercent(pct)}
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </section>

        {/* Full-Width 4-Column Quantified Proof Strip */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45, ease: EASE_SETTLE }}
          className="grid grid-cols-2 lg:grid-cols-4 border border-slate-800 rounded-xl bg-[#12161F] divide-y lg:divide-y-0 lg:divide-x divide-slate-800 overflow-hidden"
        >
          {[
            {
              label: 'Global Market Cap',
              value: globalData
                ? formatCompactCurrency(globalData.total_market_cap_usd, currency)
                : '—',
              sub: 'Live CoinGecko aggregation',
              tone: 'text-white',
            },
            {
              label: '24h Trading Volume',
              value: globalData ? formatCompactCurrency(globalData.total_volume_usd, currency) : '—',
              sub: `Across ${globalData ? globalData.markets.toLocaleString() : '1,100+'} exchanges`,
              tone: 'text-white',
            },
            {
              label: 'WebSocket Sync Cadence',
              value: '10s',
              sub: solanaSlot
                ? `Helius Slot #${solanaSlot.toLocaleString()}`
                : 'Live CoinGecko & Solana RPC',
              tone: 'text-white font-mono',
            },
            {
              label: 'Custody Risk',
              value: '0 Keys',
              sub: 'Read-only Solana Mainnet RPC',
              tone: 'text-emerald-400 font-mono',
            },
          ].map((stat, idx) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.38, delay: idx * 0.06, ease: EASE_SETTLE }}
              className="p-5 transition-colors duration-200 hover:bg-white/[0.02]"
            >
              <div className="text-xs text-slate-400">{stat.label}</div>
              <div className={`mt-1.5 text-2xl font-display font-bold tabular-nums ${stat.tone}`}>
                {stat.value}
              </div>
              <div className="mt-1 text-xs text-slate-500">{stat.sub}</div>
            </motion.div>
          ))}
        </motion.section>

        {/* Capabilities Asymmetric Bento Grid */}
        <section id="capabilities" className="py-16 lg:py-20 space-y-8">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, ease: EASE_SETTLE }}
            className="max-w-2xl"
          >
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white">
              Four Integrated Modules Built for Speed and Precision
            </h2>
            <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">
              Every screen connects to live CoinGecko market feeds and Solana Mainnet-Beta RPC
              through a dedicated Node.js proxy and WebSocket engine.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* 01 Wide Card */}
            <BentoSpotlightCard
              delay={0}
              className="lg:col-span-2 rounded-xl border border-slate-800 bg-[#12161F] p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-display font-semibold text-white">
                    01. Real-Time Market Discovery and Trendlines
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-400 max-w-xl">
                    Filter by Solana Ecosystem, Layer 1, DeFi, or Stablecoins with instant currency
                    switching across USD, EUR, and BTC.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEnterApp('markets')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 whitespace-nowrap group"
                >
                  <span>Open Markets</span>
                  <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {coins.slice(0, 3).map((coin, idx) => {
                  const pct = coin.price_change_percentage_24h ?? 0;
                  const flash = priceFlashes[coin.id];
                  return (
                    <motion.button
                      key={coin.id}
                      type="button"
                      initial={{ opacity: 0, y: 10 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.35, delay: 0.08 + idx * 0.05, ease: EASE_SETTLE }}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.985 }}
                      onClick={() => onEnterApp('analytics', coin.id)}
                      className={`text-left rounded-lg border border-slate-800 bg-[#0B0E14] hover:border-slate-700 p-3.5 transition-colors ${
                        flash === 'up'
                          ? 'price-flash-up'
                          : flash === 'down'
                            ? 'price-flash-down'
                            : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-white">{coin.name}</span>
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatPercent(pct)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-2">
                        <span
                          className={`font-mono text-sm font-bold tabular-nums text-white ${
                            flash === 'up'
                              ? 'price-text-up'
                              : flash === 'down'
                                ? 'price-text-down'
                                : ''
                          }`}
                        >
                          {formatCurrency(coin.current_price, currency)}
                        </span>
                        <MiniSparkline
                          prices={coin.sparkline_in_7d?.price}
                          positive={pct >= 0}
                          width={72}
                          height={24}
                        />
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </BentoSpotlightCard>

            {/* 02 Tall Card */}
            <BentoSpotlightCard
              id="solana-engine"
              delay={0.07}
              className="rounded-xl border border-slate-800 bg-[#12161F] p-6"
            >
              <div>
                <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-4">
                  <Wallet className="w-4 h-4" />
                </div>
                <h3 className="text-lg font-display font-semibold text-white">
                  02. Solana SPL Portfolio Reader
                </h3>
                <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                  Connect Phantom, Solflare, or Backpack—or inspect any Base58 public address to
                  read live SOL and SPL token balances priced via CoinGecko.
                </p>
              </div>
              <div className="flex items-center justify-between pt-4 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={onOpenConnectModal}
                  className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 group"
                >
                  <span>Connect Wallet</span>
                  <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </button>
                <span className="text-xs font-mono text-slate-500">Mainnet-Beta</span>
              </div>
            </BentoSpotlightCard>

            {/* 03 Compact Card */}
            <BentoSpotlightCard
              delay={0.12}
              className="rounded-xl border border-slate-800 bg-[#12161F] p-6"
            >
              <div>
                <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-4">
                  <BellRing className="w-4 h-4" />
                </div>
                <h3 className="text-lg font-display font-semibold text-white">
                  03. Automated WebSocket Alerts
                </h3>
                <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                  Arm one-time or repeating target alerts with quick percentage presets. Server
                  workers evaluate conditions and push instant live notifications.
                </p>
              </div>
              <div className="flex items-center justify-between pt-4 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => onEnterApp('watchlist')}
                  className="text-xs font-semibold text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 group"
                >
                  <span>Configure Alerts</span>
                  <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </button>
                <span className="text-xs font-mono text-slate-500">WS Stream</span>
              </div>
            </BentoSpotlightCard>

            {/* 04 Wide Card */}
            <BentoSpotlightCard
              delay={0.16}
              className="lg:col-span-2 rounded-xl border border-slate-800 bg-[#12161F] p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-display font-semibold text-white">
                    04. Multi-Asset Comparison and Portfolio Attribution
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-400 max-w-xl">
                    Compare up to three cryptocurrencies normalized by percentage return over 7D,
                    30D, or 1Y, and track cost basis alongside unrealized portfolio PnL.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEnterApp('analytics', 'solana')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 whitespace-nowrap group"
                >
                  <span>Open Analytics</span>
                  <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80 text-xs">
                <div>
                  <div className="text-slate-400">Chart Modes</div>
                  <div className="mt-1 font-medium text-white">Area, Volume, High/Low Range</div>
                </div>
                <div>
                  <div className="text-slate-400">Historical Windows</div>
                  <div className="mt-1 font-mono text-white">24H · 7D · 30D · 90D · 1Y</div>
                </div>
                <div>
                  <div className="text-slate-400">Portfolio Metrics</div>
                  <div className="mt-1 font-medium text-white">Allocation Donut & Cost Basis</div>
                </div>
              </div>
            </BentoSpotlightCard>
          </div>
        </section>

        {/* Interactive Showcase Preview */}
        <motion.section
          id="live-preview"
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.45, ease: EASE_SETTLE }}
          className="py-12 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-display font-bold text-white">
                Interactive Platform Preview
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Test live CoinGecko data and Solana Mainnet-Beta RPC inspection directly below
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#12161F] border border-slate-800">
              {(
                [
                  { id: 'markets', label: 'Live Market Feed' },
                  { id: 'solana', label: 'Solana RPC Probe' },
                  { id: 'architecture', label: 'Data Pipeline' },
                ] as const
              ).map((tab) => {
                const isTabActive = previewTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewTab(tab.id)}
                    className={`relative px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      isTabActive
                        ? 'rounded-md text-white'
                        : 'rounded-md text-slate-400 hover:text-white'
                    }`}
                  >
                    {isTabActive && (
                      <motion.span
                        layoutId="showcasePreviewTab"
                        transition={{ duration: 0.18, ease: EASE_SETTLE }}
                        className="absolute inset-0 rounded-md bg-blue-600"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#12161F] overflow-hidden">
            <AnimatePresence mode="wait">
              {previewTab === 'markets' && (
                <motion.div
                  key="preview-markets"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: EASE_SETTLE }}
                  className="overflow-x-auto"
                >
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                        <th className="py-3 pl-5 pr-2">#</th>
                        <th className="py-3 px-3">Asset</th>
                        <th className="py-3 px-3 text-right">Price</th>
                        <th className="py-3 px-3 text-right">24h %</th>
                        <th className="py-3 px-3 text-right hidden sm:table-cell">Market Cap</th>
                        <th className="py-3 pl-3 pr-5 text-right">7d Trend</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 text-sm">
                      {topMarketRows.map((coin, idx) => {
                        const pct = coin.price_change_percentage_24h ?? 0;
                        const pct7d = coin.price_change_percentage_7d_in_currency ?? pct;
                        const flash = priceFlashes[coin.id];
                        return (
                          <motion.tr
                            key={coin.id}
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{
                              duration: 0.25,
                              delay: idx * 0.035,
                              ease: EASE_SETTLE,
                            }}
                            onClick={() => onEnterApp('analytics', coin.id)}
                            className={`hover:bg-slate-800/35 cursor-pointer transition-colors ${
                              flash === 'up'
                                ? 'price-flash-up'
                                : flash === 'down'
                                  ? 'price-flash-down'
                                  : ''
                            }`}
                          >
                            <td className="py-3 pl-5 pr-2 font-mono text-xs tabular-nums text-slate-500">
                              {coin.market_cap_rank}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2.5">
                                <CoinLogo
                                  src={coin.image}
                                  symbol={coin.symbol}
                                  name={coin.name}
                                  size="sm"
                                />
                                <span className="font-semibold text-white">{coin.name}</span>
                                <span className="text-xs font-mono uppercase text-slate-500">
                                  {coin.symbol}
                                </span>
                              </div>
                            </td>
                            <td
                              className={`py-3 px-3 text-right font-mono tabular-nums text-white ${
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
                              className={`py-3 px-3 text-right font-mono text-xs font-semibold tabular-nums ${
                                pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {formatPercent(pct)}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-300 hidden sm:table-cell">
                              {formatCompactCurrency(coin.market_cap, currency)}
                            </td>
                            <td className="py-3 pl-3 pr-5">
                              <div className="flex justify-end">
                                <MiniSparkline
                                  prices={coin.sparkline_in_7d?.price}
                                  positive={pct7d >= 0}
                                  width={90}
                                  height={24}
                                />
                              </div>
                            </td>
                          </motion.tr>
                        );
                      })}
                    </tbody>
                  </table>
                </motion.div>
              )}

              {previewTab === 'solana' && (
                <motion.div
                  key="preview-solana"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: EASE_SETTLE }}
                  className="p-6 space-y-5"
                >
                  <form
                    onSubmit={handleInspectSolana}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
                  >
                    <input
                      type="text"
                      value={probeAddress}
                      onChange={(e) => setProbeAddress(e.target.value)}
                      placeholder="Enter any Solana Base58 wallet address..."
                      className="flex-1 px-3.5 py-2.5 text-xs font-mono rounded-lg bg-[#0B0E14] border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                    />
                    <motion.button
                      type="submit"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      disabled={probeLoading}
                      className="btn-emerald px-5 py-2.5 text-xs rounded-xl"
                    >
                      {probeLoading ? 'Querying Mainnet...' : 'Fetch On-Chain Balances'}
                    </motion.button>
                  </form>

                  {probeError && <p className="text-xs text-rose-400">{probeError}</p>}

                  {probeData ? (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, ease: EASE_SETTLE }}
                      className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800"
                    >
                      <div>
                        <div className="text-xs text-slate-400">Wallet Address</div>
                        <div className="mt-1 font-mono text-sm text-white">
                          {shortenAddress(probeData.address, 8, 6)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-400">Native SOL Balance</div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                          {probeData.solBalance.toFixed(4)} SOL
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-400">Total Valued Assets</div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-400">
                          {formatCurrency(
                            currency === 'eur'
                              ? (probeData.totalValueEur ?? probeData.totalValueUsd)
                              : currency === 'btc'
                                ? (probeData.totalValueBtc ?? 0)
                                : probeData.totalValueUsd,
                            currency
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Click &ldquo;Fetch On-Chain Balances&rdquo; to query real SPL token accounts
                      and native SOL from Solana Mainnet-Beta RPC.
                    </p>
                  )}
                </motion.div>
              )}

              {previewTab === 'architecture' && (
                <motion.div
                  key="preview-architecture"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: EASE_SETTLE }}
                  className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6"
                >
                  {[
                    {
                      icon: BarChart3,
                      iconColor: 'text-blue-400',
                      title: '01. React + Motion SPA',
                      desc: 'TypeScript interface with Recharts visualizations, tabular numerals, and standard Solana browser wallet adapter detection.',
                    },
                    {
                      icon: Layers,
                      iconColor: 'text-emerald-400',
                      title: '02. Express + WebSocket Proxy',
                      desc: 'Caches CoinGecko REST requests, broadcasts price diffs every 15 seconds over WebSockets, and evaluates price alerts server-side.',
                    },
                    {
                      icon: ShieldCheck,
                      iconColor: 'text-amber-400',
                      title: '03. Security Boundaries',
                      desc: 'CoinGecko keys stay strictly in server environment variables. User passwords use scrypt hashing and in-memory Bearer tokens.',
                    },
                  ].map((item, idx) => {
                    const Icon = item.icon;
                    return (
                      <motion.div
                        key={item.title}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.28,
                          delay: idx * 0.06,
                          ease: EASE_SETTLE,
                        }}
                        className="space-y-2"
                      >
                        <div className="flex items-center gap-2 text-sm font-semibold text-white">
                          <Icon className={`w-4 h-4 ${item.iconColor}`} />
                          <span>{item.title}</span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
                      </motion.div>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.section>

        {/* Architecture & Security Trust Section */}
        <motion.section
          id="architecture"
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.48, ease: EASE_SETTLE }}
          className="py-12 border-t border-slate-800/80"
        >
          <div className="rounded-2xl border border-slate-800 bg-[#12161F] p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
                <Lock className="w-3.5 h-3.5" />
                <span>Ready for Live Evaluation</span>
              </div>
              <h2 className="text-2xl font-display font-bold text-white">
                Explore the Full CryptoPulse Analytics Workspace
              </h2>
              <p className="text-sm text-slate-400">
                Switch seamlessly between Markets, Multi-Asset Comparison, Portfolio PnL, Price
                Alerts, and Solana Wallet tracking.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.16, ease: EASE_SETTLE }}
                onClick={() => onEnterApp('dashboard')}
                className="btn-primary px-6 py-3 text-sm rounded-xl group"
              >
                <span>Launch Dashboard</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </motion.button>
            </div>
          </div>
        </motion.section>

        {/* Quiet Footer */}
        <div className="pb-10">
          <CoinGeckoAttribution />
        </div>
      </main>
    </div>
  );
};
