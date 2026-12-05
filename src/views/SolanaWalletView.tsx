import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Copy,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo } from '../components/CoinBadge';
import {
  EASE_SETTLE,
  MotionSection,
} from '../components/MotionPrimitives';
import { api } from '../services/api';
import {
  CurrencyCode,
  MarketCoin,
  SolanaTokenHolding,
  SolanaWalletPortfolio,
  SolanaWalletRecord,
} from '../types/crypto';
import {
  formatCurrency,
  formatPercent,
  formatRelativeTime,
  shortenAddress,
} from '../utils/formatters';

interface SolanaWalletViewProps {
  wallets: SolanaWalletRecord[];
  coins?: MarketCoin[];
  priceFlashes?: Record<string, 'up' | 'down'>;
  solanaSlot?: number | null;
  currency: CurrencyCode;
  onOpenConnectModal: () => void;
  onRenameWallet: (id: string, label: string) => Promise<void>;
  onRemoveWallet: (id: string) => Promise<void>;
  onSelectCoin: (coinId: string) => void;
}

export const SolanaWalletView: React.FC<SolanaWalletViewProps> = ({
  wallets,
  coins = [],
  priceFlashes = {},
  solanaSlot = null,
  currency,
  onOpenConnectModal,
  onRenameWallet,
  onRemoveWallet,
  onSelectCoin,
}) => {
  const safeWallets = useMemo(
    () => (Array.isArray(wallets) ? wallets : []),
    [wallets]
  );

  const [activeWalletId, setActiveWalletId] = useState<string | null>(
    () => (Array.isArray(wallets) ? wallets[0]?.id || null : null)
  );
  const [portfolio, setPortfolio] = useState<SolanaWalletPortfolio | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showSmallValues, setShowSmallValues] = useState(true);
  const [hiddenMints, setHiddenMints] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [editingLabel, setEditingLabel] = useState(false);
  const [labelDraft, setLabelDraft] = useState('');
  const [renameError, setRenameError] = useState('');
  const [quickAddress, setQuickAddress] = useState('');
  const [quickInspectAddress, setQuickInspectAddress] = useState<string | null>(null);

  useEffect(() => {
    if (safeWallets.length === 0) {
      setActiveWalletId(null);
      setPortfolio(null);
      return;
    }
    if (!activeWalletId || !safeWallets.some((w) => w.id === activeWalletId)) {
      setActiveWalletId(safeWallets[0].id);
    }
  }, [safeWallets, activeWalletId]);

  const activeWallet = useMemo(() => {
    const saved = safeWallets.find((w) => w.id === activeWalletId) || null;
    if (saved) return saved;
    if (quickInspectAddress) {
      return {
        id: 'visitor-inspect',
        label: 'Session Wallet',
        address: quickInspectAddress,
        provider: 'WatchOnly' as const,
        network: 'mainnet-beta' as const,
        connectedAt: new Date().toISOString(),
      };
    }
    return null;
  }, [safeWallets, activeWalletId, quickInspectAddress]);

  async function loadOnChainPortfolio(address: string, silent: boolean = false): Promise<void> {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const data = await api.getSolanaWalletPortfolio(address);
      if (!data || !Array.isArray(data.holdings)) {
        throw new Error('Incomplete Solana RPC wallet payload received.');
      }
      setPortfolio(data);
    } catch (err) {
      if (!silent) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to fetch on-chain Solana balances right now.'
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    if (!activeWallet) return;
    void loadOnChainPortfolio(activeWallet.address, false);
    const timer = setInterval(() => {
      void loadOnChainPortfolio(activeWallet.address, true);
    }, 15_000);
    return () => clearInterval(timer);
  }, [activeWallet?.address]);

  const coinById = useMemo(
    () => new Map((Array.isArray(coins) ? coins : []).map((c) => [c.id, c])),
    [coins]
  );

  // Overlay live WebSocket CoinGecko prices onto cached on-chain token balances
  const liveHoldings = useMemo(() => {
    if (!portfolio || !Array.isArray(portfolio.holdings)) return [];
    return portfolio.holdings.map((h) => {
      const liveCoin = h.coinId ? coinById.get(h.coinId) : undefined;
      if (!liveCoin || liveCoin.current_price <= 0) return h;
      const ratio =
        currency === 'eur' && (h.priceEur ?? 0) > 0
          ? liveCoin.current_price / (h.priceEur as number)
          : currency === 'btc' && (h.priceBtc ?? 0) > 0
            ? liveCoin.current_price / (h.priceBtc as number)
            : currency === 'usd' && h.priceUsd > 0
              ? liveCoin.current_price / h.priceUsd
              : 1;
      if (!Number.isFinite(ratio) || ratio <= 0) return h;
      return {
        ...h,
        priceUsd: currency === 'usd' ? liveCoin.current_price : h.priceUsd * ratio,
        priceEur:
          currency === 'eur'
            ? liveCoin.current_price
            : (h.priceEur ?? h.priceUsd) * ratio,
        priceBtc:
          currency === 'btc'
            ? liveCoin.current_price
            : (h.priceBtc ?? 0) * ratio,
        valueUsd:
          currency === 'usd' ? h.amount * liveCoin.current_price : h.valueUsd * ratio,
        valueEur:
          currency === 'eur'
            ? h.amount * liveCoin.current_price
            : (h.valueEur ?? h.valueUsd) * ratio,
        valueBtc:
          currency === 'btc'
            ? h.amount * liveCoin.current_price
            : (h.valueBtc ?? 0) * ratio,
        change24h: liveCoin.price_change_percentage_24h ?? h.change24h,
      };
    });
  }, [portfolio, coinById, currency]);

  const visibleHoldings = useMemo(() => {
    return liveHoldings.filter((h) => {
      if (hiddenMints.includes(h.mint)) return false;
      if (!showSmallValues && h.valueUsd < 1 && !h.isNativeSol) return false;
      return true;
    });
  }, [liveHoldings, hiddenMints, showSmallValues]);

  const totalDisplayValue = useMemo(() => {
    if (!portfolio) return 0;
    if (currency === 'eur') {
      return liveHoldings.reduce((acc, h) => acc + (h.valueEur ?? h.valueUsd), 0);
    }
    if (currency === 'btc') {
      return liveHoldings.reduce((acc, h) => acc + (h.valueBtc ?? 0), 0);
    }
    return liveHoldings.reduce((acc, h) => acc + h.valueUsd, 0);
  }, [portfolio, liveHoldings, currency]);

  const displaySlot = useMemo(() => {
    const pSlot = portfolio?.slot ?? 0;
    const wSlot = solanaSlot ?? 0;
    return Math.max(pSlot, wSlot);
  }, [portfolio?.slot, solanaSlot]);

  const totalFlash = useMemo(() => {
    for (const h of liveHoldings) {
      if (h.coinId && priceFlashes[h.coinId]) return priceFlashes[h.coinId];
    }
    return undefined;
  }, [liveHoldings, priceFlashes]);

  const getHoldingPrice = (h: SolanaTokenHolding): number => {
    if (currency === 'eur') return h.priceEur ?? h.priceUsd;
    if (currency === 'btc') return h.priceBtc ?? h.priceUsd;
    return h.priceUsd;
  };

  const getHoldingValue = (h: SolanaTokenHolding): number => {
    if (currency === 'eur') return h.valueEur ?? h.valueUsd;
    if (currency === 'btc') return h.valueBtc ?? h.valueUsd;
    return h.valueUsd;
  };

  function handleCopyAddress(): void {
    if (!activeWallet) return;
    navigator.clipboard?.writeText(activeWallet.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleSaveRename(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setRenameError('');
    if (!activeWallet || !labelDraft.trim()) {
      setRenameError('Enter a wallet label.');
      return;
    }
    try {
      await onRenameWallet(activeWallet.id, labelDraft.trim());
      setEditingLabel(false);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : 'Unable to rename wallet.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Wallet Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {safeWallets.map((w) => {
            const active = w.id === activeWalletId;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => setActiveWalletId(w.id)}
                className={`px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap ${
                  active
                    ? 'rounded-lg bg-slate-900 dark:bg-slate-800 text-white border-emerald-500/60'
                    : 'rounded-lg bg-white dark:bg-[#12161F] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                {w.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenConnectModal}
            className="btn-primary px-3.5 py-2 text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add / Connect Wallet</span>
          </button>
        </div>

        {activeWallet && (
          <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span>Wallet: {shortenAddress(activeWallet.address, 6, 5)}</span>
            <button
              type="button"
              onClick={handleCopyAddress}
              title="Copy Solana address"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <a
              href={`https://solscan.io/account/${encodeURIComponent(activeWallet.address)}`}
              target="_blank"
              rel="noopener noreferrer"
              title="View on Solscan"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </div>

      {!activeWallet ? (
        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center">
          <Wallet className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
          <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
            Connect or Inspect Any Solana Wallet
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
            Inspect live SOL balance, SPL tokens, and mainnet transactions directly from Solana Mainnet-Beta RPC.
          </p>
          <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenConnectModal}
              className="btn-primary px-5 py-2.5 text-sm rounded-xl"
            >
              Connect Phantom / Solflare
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (quickAddress.trim()) {
                setQuickInspectAddress(quickAddress.trim());
              }
            }}
            className="mt-6 max-w-md mx-auto flex items-center gap-2"
          >
            <input
              type="text"
              value={quickAddress}
              onChange={(e) => setQuickAddress(e.target.value)}
              placeholder="Paste Base58 Solana public address..."
              className="flex-1 px-3.5 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="btn-secondary px-3.5 py-2 text-xs rounded-xl whitespace-nowrap shrink-0"
            >
              Inspect Live
            </button>
          </form>
        </div>
      ) : (
        <>
          {/* Total Value & Wallet Actions Header */}
          <MotionSection>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{activeWallet.provider}</span>
                  <span aria-hidden="true">·</span>
                  <span>{portfolio?.rpcSource || 'Solana Mainnet-Beta'}</span>
                  {displaySlot > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-emerald-500">
                        Slot #{displaySlot.toLocaleString()}
                      </span>
                    </>
                  )}
                </div>

                <div className="mt-2 flex items-baseline gap-3">
                  <span
                    className={`text-4xl font-display font-bold tabular-nums text-slate-900 dark:text-white ${
                      totalFlash === 'up'
                        ? 'price-text-up'
                        : totalFlash === 'down'
                          ? 'price-text-down'
                          : ''
                    }`}
                  >
                    {portfolio ? formatCurrency(totalDisplayValue, currency) : '—'}
                  </span>
                  <span className="text-xs font-mono text-emerald-500 uppercase font-semibold">
                    Total Value
                  </span>
                </div>

                {portfolio && (
                  <p className="text-xs font-mono tabular-nums text-slate-500 mt-1.5">
                    Native Balance: {Number(portfolio.solBalance ?? 0).toFixed(4)} SOL ·{' '}
                    {Array.isArray(portfolio.holdings) ? portfolio.holdings.length : 0} Token Accounts
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadOnChainPortfolio(activeWallet.address)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh On-Chain
                </button>

                {activeWallet.id !== 'visitor-inspect' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setLabelDraft(activeWallet.label);
                        setRenameError('');
                        setEditingLabel((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Rename
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveWallet(activeWallet.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowSmallValues((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {showSmallValues ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {showSmallValues ? 'Hide Dust (<$1)' : 'Show Small Values'}
                </button>

                {activeWallet.id === 'visitor-inspect' && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickInspectAddress(null);
                      setPortfolio(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            {editingLabel && (
              <div className="mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2 max-w-sm">
                <form onSubmit={handleSaveRename} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={labelDraft}
                    onChange={(e) => setLabelDraft(e.target.value)}
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white whitespace-nowrap shrink-0"
                  >
                    Save
                  </button>
                </form>
                {renameError && (
                  <div className="text-[11px] text-rose-500">{renameError}</div>
                )}
              </div>
            )}
          </section>
          </MotionSection>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-500 dark:text-rose-400">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => activeWallet && loadOnChainPortfolio(activeWallet.address)}
                className="btn-secondary px-2.5 py-1 text-[11px] rounded-lg whitespace-nowrap shrink-0"
              >
                Retry RPC
              </button>
            </div>
          )}

          {/* On-Chain SOL & SPL Token Holdings Table */}
          <MotionSection delay={0.06}>
            <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Solana & SPL Token Balances
              </h2>
              {hiddenMints.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHiddenMints([])}
                  className="text-xs text-blue-500 hover:text-blue-400"
                >
                  Restore {hiddenMints.length} hidden tokens
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-5 pr-3">Value / Token</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3 text-right">Price ({(currency || 'usd').toUpperCase()})</th>
                    <th className="py-3 px-3 text-right hidden sm:table-cell">1H</th>
                    <th className="py-3 px-3 text-right">24H</th>
                    <th className="py-3 pl-2 pr-5 text-right">Visibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-sm">
                  {loading && !portfolio ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={`wsk-${idx}`} className="animate-pulse">
                        <td className="py-3.5 pl-5 pr-3">
                          <div className="flex items-center gap-3">
                            <div className="w-16 h-4 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-800" />
                            <div className="space-y-1.5">
                              <div className="w-20 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                              <div className="w-10 h-2.5 rounded bg-slate-100 dark:bg-slate-800/70" />
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="ml-auto w-14 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="ml-auto w-16 h-3.5 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </td>
                        <td className="py-3.5 px-3 hidden sm:table-cell">
                          <div className="ml-auto w-12 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="ml-auto w-12 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                        </td>
                        <td className="py-3.5 pl-2 pr-5">
                          <div className="ml-auto w-12 h-6 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </td>
                      </tr>
                    ))
                  ) : visibleHoldings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-500">
                        No visible token balances found for this wallet.
                      </td>
                    </tr>
                  ) : (
                    visibleHoldings.map((token, rowIdx) => {
                      const flash = token.coinId ? priceFlashes[token.coinId] : undefined;
                      return (
                      <motion.tr
                        key={token.mint}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.18,
                          delay: Math.min(rowIdx * 0.03, 0.2),
                          ease: EASE_SETTLE,
                        }}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors ${
                          flash === 'up'
                            ? 'price-flash-up'
                            : flash === 'down'
                              ? 'price-flash-down'
                              : ''
                        }`}
                      >
                        <td className="py-3.5 pl-5 pr-3">
                          <div className="flex items-center gap-3.5">
                            <span
                              className={`font-mono font-semibold tabular-nums text-xs text-slate-900 dark:text-white min-w-[72px] ${
                                flash === 'up'
                                  ? 'price-text-up'
                                  : flash === 'down'
                                    ? 'price-text-down'
                                    : ''
                              }`}
                            >
                              {formatCurrency(getHoldingValue(token), currency)}
                            </span>
                            <button
                              type="button"
                              onClick={() => token.coinId && onSelectCoin(token.coinId)}
                              className="flex items-center gap-2.5 text-left group"
                            >
                              <CoinLogo
                                src={token.image}
                                symbol={token.symbol}
                                name={token.name}
                                size="sm"
                              />
                              <div>
                                <div className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-500">
                                  {token.name}
                                </div>
                                <div className="text-xs font-mono text-slate-500">
                                  {token.symbol}
                                </div>
                              </div>
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                          {token.amount.toLocaleString('en-US', {
                            maximumFractionDigits: token.amount >= 1 ? 3 : 6,
                          })}
                        </td>
                        <td
                          className={`py-3.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 ${
                            flash === 'up'
                              ? 'price-text-up'
                              : flash === 'down'
                                ? 'price-text-down'
                                : ''
                          }`}
                        >
                          {token.priceUsd > 0 ? formatCurrency(getHoldingPrice(token), currency) : 'Unlisted'}
                        </td>
                        <td
                          className={`py-3.5 px-3 text-right font-mono text-xs tabular-nums hidden sm:table-cell ${
                            (token.change1h ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {token.change1h !== null ? formatPercent(token.change1h) : '—'}
                        </td>
                        <td
                          className={`py-3.5 px-3 text-right font-mono text-xs font-semibold tabular-nums ${
                            (token.change24h ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {token.change24h !== null ? formatPercent(token.change24h) : '—'}
                        </td>
                        <td className="py-3.5 pl-2 pr-5 text-right">
                          <button
                            type="button"
                            onClick={() => setHiddenMints((prev) => [...prev, token.mint])}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0"
                          >
                            <EyeOff className="w-3 h-3" />
                            Hide
                          </button>
                        </td>
                      </motion.tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
          </MotionSection>
          {/* Recent On-Chain Mainnet Transactions */}
          {Array.isArray(portfolio?.recentTransactions) && portfolio.recentTransactions.length > 0 && (
            <MotionSection delay={0.1}>
              <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
                  <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                    Recent On-Chain Transactions
                  </h2>
                  <span className="text-xs font-mono text-slate-500">
                    Mainnet Signatures ({portfolio.recentTransactions.length})
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {portfolio.recentTransactions.map((tx) => (
                    <div
                      key={tx.signature}
                      className="px-5 py-3 flex items-center justify-between gap-4 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {tx.status === 'confirmed' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-mono font-medium text-slate-900 dark:text-white truncate">
                            {shortenAddress(tx.signature, 10, 8)}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            Slot #{Number(tx.slot ?? 0).toLocaleString()}
                            {tx.blockTime
                              ? ` · ${formatRelativeTime(new Date(tx.blockTime * 1000).toISOString())}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <a
                        href={`https://solscan.io/tx/${encodeURIComponent(tx.signature)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-500 hover:text-blue-400 font-medium shrink-0"
                      >
                        <span>Solscan</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))}
                </div>
              </section>
            </MotionSection>
          )}
        </>
      )}

      <CoinGeckoAttribution />
    </div>
  );
};
