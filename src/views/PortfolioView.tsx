import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownLeft, Plus, Trash2, Wallet } from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo } from '../components/CoinBadge';
import {
  AnimatedThreeDots,
  EASE_SETTLE,
  MotionSection,
} from '../components/MotionPrimitives';
import { api } from '../services/api';
import {
  CurrencyCode,
  MarketCoin,
  PortfolioActivity,
  PortfolioAsset,
  PortfolioHistoryPoint,
} from '../types/crypto';
import { formatCurrency, formatPercent, formatRelativeTime } from '../utils/formatters';

interface PortfolioViewProps {
  coins: MarketCoin[];
  usdPrices: Record<string, number>;
  assets: PortfolioAsset[];
  activity: PortfolioActivity[];
  currency: CurrencyCode;
  isAuthenticated?: boolean;
  priceFlashes?: Record<string, 'up' | 'down'>;
  onAddAsset: (payload: {
    coinId: string;
    symbol: string;
    name: string;
    quantity: number;
    averageBuyPrice: number;
  }) => Promise<void>;
  onSellAsset?: (payload: {
    coinId: string;
    quantity: number;
    sellPriceUsd: number;
  }) => Promise<void>;
  onDeleteAsset: (id: string) => Promise<void>;
  onSelectCoin: (coinId: string) => void;
  onOpenAuthModal?: () => void;
}

const PIE_COLORS = ['#3B82F6', '#10B981', '#14F195', '#F59E0B', '#A855F7', '#EC4899'];

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  coins,
  usdPrices,
  assets,
  activity,
  currency,
  isAuthenticated = true,
  priceFlashes = {},
  onAddAsset,
  onSellAsset,
  onDeleteAsset,
  onSelectCoin,
  onOpenAuthModal,
}) => {
  const [range, setRange] = useState<'24H' | '1W' | '1M' | '1Y' | 'ALL'>('1M');
  const [showAddForm, setShowAddForm] = useState(false);
  const [tradeMode, setTradeMode] = useState<'BUY' | 'SELL'>('BUY');
  const [selectedCoinId, setSelectedCoinId] = useState('solana');
  const [qtyInput, setQtyInput] = useState('10');
  const [buyPriceInput, setBuyPriceInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [historyPoints, setHistoryPoints] = useState<PortfolioHistoryPoint[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyReloadTick, setHistoryReloadTick] = useState(0);

  const coinMap = useMemo(() => new Map(coins.map((c) => [c.id, c])), [coins]);

  // Live CoinGecko conversion ratio from USD -> active display currency
  const usdToDisplayRate = useMemo(() => {
    if (currency === 'usd') return 1;
    for (const refId of ['bitcoin', 'solana', 'ethereum']) {
      const refDisplay = coinMap.get(refId)?.current_price;
      const refUsd = usdPrices[refId];
      if (refDisplay && refUsd && refUsd > 0) {
        return refDisplay / refUsd;
      }
    }
    return 0;
  }, [currency, coinMap, usdPrices]);

  const enrichedAssets = useMemo(() => {
    return assets.map((asset) => {
      const market = coinMap.get(asset.coinId);
      const currentPrice = market?.current_price ?? asset.averageBuyPrice * usdToDisplayRate;
      const currentValue = asset.quantity * currentPrice;
      const costBasis = asset.quantity * asset.averageBuyPrice * usdToDisplayRate;
      const pnl = currentValue - costBasis;
      const pnlPct = costBasis > 0 ? (pnl / costBasis) * 100 : 0;
      const change24h = market?.price_change_percentage_24h ?? 0;

      return {
        ...asset,
        image: market?.image,
        currentPrice,
        currentValue,
        costBasis,
        pnlUsd: pnl,
        pnlPct,
        change24h,
        sparkline: market?.sparkline_in_7d?.price,
      };
    });
  }, [assets, coinMap, usdToDisplayRate]);

  const totals = useMemo(() => {
    const totalValue = enrichedAssets.reduce((sum, a) => sum + a.currentValue, 0);
    const totalCost = enrichedAssets.reduce((sum, a) => sum + a.costBasis, 0);
    const totalPnl = totalValue - totalCost;
    const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;
    const weighted24h =
      totalValue > 0
        ? enrichedAssets.reduce((sum, a) => sum + (a.currentValue / totalValue) * a.change24h, 0)
        : 0;
    return { totalValue, totalCost, totalPnl, totalPnlPct, weighted24h };
  }, [enrichedAssets]);

  const allocationData = useMemo(() => {
    if (totals.totalValue <= 0) return [];
    return enrichedAssets.map((a, idx) => ({
      name: a.symbol,
      value: Number(a.currentValue.toFixed(6)),
      pct: (a.currentValue / totals.totalValue) * 100,
      color: PIE_COLORS[idx % PIE_COLORS.length],
    }));
  }, [enrichedAssets, totals.totalValue]);

  const assetsSignature = useMemo(
    () => assets.map((a) => `${a.coinId}:${a.quantity}`).join(','),
    [assets]
  );

  useEffect(() => {
    if (assets.length === 0) {
      setHistoryPoints([]);
      setHistoryError('');
      return;
    }
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError('');

    if (isAuthenticated) {
      api
        .getPortfolioHistory(range, currency)
        .then((res) => {
          if (!cancelled) setHistoryPoints(res.points);
        })
        .catch((err) => {
          if (!cancelled) {
            setHistoryPoints([]);
            setHistoryError(err instanceof Error ? err.message : 'Unable to compute portfolio history.');
          }
        })
        .finally(() => {
          if (!cancelled) setHistoryLoading(false);
        });
    } else {
      const days: '1' | '7' | '30' | '365' | 'max' =
        range === '24H' ? '1' : range === '1W' ? '7' : range === '1M' ? '30' : range === '1Y' ? '365' : 'max';
      const tracked = assets.slice(0, 8);
      Promise.all(
        tracked.map((a) =>
          api
            .getCoinHistory(a.coinId, days, currency)
            .then((res) => ({ asset: a, points: res.points }))
            .catch(() => ({ asset: a, points: [] }))
        )
      )
        .then((seriesList) => {
          if (cancelled) return;
          const valid = seriesList.filter((s) => s.points.length > 0);
          if (valid.length === 0) {
            setHistoryPoints([]);
            return;
          }
          const base = valid[0].points;
          const step = Math.max(1, Math.floor(base.length / 40));
          const points: PortfolioHistoryPoint[] = [];
          for (let i = 0; i < base.length; i += step) {
            const ts = base[i].timestamp;
            let sum = 0;
            for (const s of valid) {
              const idx = Math.min(
                s.points.length - 1,
                Math.round((i / Math.max(1, base.length - 1)) * (s.points.length - 1))
              );
              const price = s.points[idx]?.price ?? 0;
              sum += price * s.asset.quantity;
            }
            const d = new Date(ts);
            const label =
              range === '24H'
                ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            points.push({
              timestamp: ts,
              label,
              value: Number(sum.toFixed(currency === 'btc' ? 6 : 2)),
            });
          }
          setHistoryPoints(points);
        })
        .catch((err) => {
          if (!cancelled) {
            setHistoryPoints([]);
            setHistoryError(err instanceof Error ? err.message : 'Unable to compute portfolio history.');
          }
        })
        .finally(() => {
          if (!cancelled) setHistoryLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [range, currency, assetsSignature, isAuthenticated, historyReloadTick]);

  const performanceSeries = useMemo(() => {
    if (historyPoints.length === 0) return [];
    const cloned = [...historyPoints];
    if (totals.totalValue > 0 && cloned.length > 0) {
      cloned[cloned.length - 1] = {
        ...cloned[cloned.length - 1],
        value: Number(totals.totalValue.toFixed(currency === 'btc' ? 6 : 2)),
      };
    }
    return cloned;
  }, [historyPoints, totals.totalValue, currency]);

  const anyHoldingFlash = useMemo(() => {
    for (const a of assets) {
      if (priceFlashes[a.coinId]) return priceFlashes[a.coinId];
    }
    return undefined;
  }, [assets, priceFlashes]);

  async function handleAddSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const coin = coinMap.get(selectedCoinId);
    if (!coin) return;
    const qty = parseFloat(qtyInput);
    const defaultUsdPrice =
      usdPrices[selectedCoinId] ??
      (currency === 'usd'
        ? coin.current_price
        : usdToDisplayRate > 0
          ? coin.current_price / usdToDisplayRate
          : 0);
    const enteredPrice = buyPriceInput ? parseFloat(buyPriceInput) : defaultUsdPrice;
    if (!qty || qty <= 0 || Number.isNaN(enteredPrice) || enteredPrice < 0) {
      setFormError('Enter a positive quantity and valid unit price.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      if (tradeMode === 'SELL' && onSellAsset) {
        await onSellAsset({
          coinId: coin.id,
          quantity: qty,
          sellPriceUsd: enteredPrice,
        });
      } else {
        await onAddAsset({
          coinId: coin.id,
          symbol: coin.symbol,
          name: coin.name,
          quantity: qty,
          averageBuyPrice: enteredPrice,
        });
      }
      setShowAddForm(false);
      setTradeMode('BUY');
      setQtyInput('10');
      setBuyPriceInput('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save portfolio transaction.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {!isAuthenticated && (
        <div className="rounded-xl bg-blue-500/8 border border-blue-500/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-slate-700 dark:text-slate-200">
            Session Portfolio active — holdings and PnL calculate against live CoinGecko ticks and save in this browser. Sign in with Google to sync to your cloud account.
          </span>
          {onOpenAuthModal && (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="btn-primary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
            >
              Sign In to Sync
            </button>
          )}
        </div>
      )}

      {/* Header Row */}
      <MotionSection>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Portfolio Tracker
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Track manual holdings, cost basis, allocation, and live unrealized PnL
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setShowAddForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Holding
          </button>
        </div>
      </MotionSection>

      {/* Add / Sell Holding Inline Form */}
      <AnimatePresence>
        {showAddForm && (
          <motion.form
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.2, ease: EASE_SETTLE }}
            onSubmit={handleAddSubmit}
            className="rounded-xl bg-white dark:bg-[#12161F] border border-blue-500/40 p-5 space-y-4"
          >
            {onSellAsset && assets.length > 0 && (
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14]">
                {(['BUY', 'SELL'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setTradeMode(mode);
                      if (mode === 'SELL' && !assets.some((a) => a.coinId === selectedCoinId)) {
                        setSelectedCoinId(assets[0].coinId);
                        setQtyInput(String(assets[0].quantity));
                      }
                    }}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                      tradeMode === mode
                        ? mode === 'SELL'
                          ? 'bg-rose-600 text-white'
                          : 'bg-blue-600 text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {mode === 'BUY' ? 'Buy / Add' : 'Sell / Reduce'}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Asset
                </label>
                <select
                  value={selectedCoinId}
                  onChange={(e) => setSelectedCoinId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  {(tradeMode === 'SELL'
                    ? coins.filter((c) => assets.some((a) => a.coinId === c.id))
                    : coins
                  ).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({(c.symbol || '').toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Quantity
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.000001"
                  required
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  {tradeMode === 'SELL' ? 'Sell Price (USD)' : 'Avg Buy Price (USD)'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder={String(
                    usdPrices[selectedCoinId] ?? coinMap.get(selectedCoinId)?.current_price ?? ''
                  )}
                  value={buyPriceInput}
                  onChange={(e) => setBuyPriceInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-medium rounded-lg text-white disabled:opacity-50 ${
                    tradeMode === 'SELL'
                      ? 'bg-rose-600 hover:bg-rose-500'
                      : 'bg-blue-600 hover:bg-blue-500'
                  }`}
                >
                  {submitting ? (
                    <>
                      <span>Saving</span>
                      <AnimatedThreeDots variant="wave" size="sm" />
                    </>
                  ) : tradeMode === 'SELL' ? (
                    'Record Sell'
                  ) : (
                    'Save Asset'
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="py-2 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
            {formError && (
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-500">
                {formError}
              </div>
            )}
          </motion.form>
        )}
      </AnimatePresence>

      {/* Top Grid: Balance & Performance (8 cols) + Asset Allocation (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <MotionSection delay={0.05} className="xl:col-span-8 flex flex-col gap-6">
          {/* Total Balance Card */}
          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 flex flex-wrap items-center justify-between gap-6">
            <div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Portfolio Value
              </span>
              <div className="mt-2 flex items-baseline gap-3">
                <span
                  className={`text-3xl sm:text-4xl font-display font-bold tabular-nums text-slate-900 dark:text-white ${
                    anyHoldingFlash === 'up'
                      ? 'price-text-up'
                      : anyHoldingFlash === 'down'
                        ? 'price-text-down'
                        : ''
                  }`}
                >
                  {formatCurrency(totals.totalValue, currency)}
                </span>
                <span
                  className={`text-sm font-mono font-semibold tabular-nums ${
                    totals.weighted24h >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {formatPercent(totals.weighted24h)} (24h)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-6 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Cost Basis</div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(totals.totalCost, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Unrealized PnL</div>
                <div
                  className={`mt-1 font-mono font-semibold tabular-nums ${
                    totals.totalPnl >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {totals.totalPnl >= 0 ? '+' : ''}
                  {formatCurrency(totals.totalPnl, currency)} ({formatPercent(totals.totalPnlPct)})
                </div>
              </div>
            </div>
          </div>

          {/* Portfolio Performance Chart */}
          <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 flex-1">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Portfolio Performance
              </h2>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14]">
                {(['24H', '1W', '1M', '1Y', 'ALL'] as const).map((tf) => {
                  const active = range === tf;
                  return (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setRange(tf)}
                      className={`relative px-2.5 py-1 text-xs font-mono transition-colors ${
                        active
                          ? 'rounded text-slate-900 dark:text-white font-semibold'
                          : 'rounded text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="portfolioRangeTab"
                          transition={{ duration: 0.18, ease: EASE_SETTLE }}
                          className="absolute inset-0 rounded bg-white dark:bg-slate-800 shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{tf}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-[220px] w-full">
              {historyLoading ? (
                <div className="w-full h-full rounded-lg bg-slate-100/70 dark:bg-slate-800/30 p-4 flex flex-col justify-between animate-pulse">
                  <div className="h-3 w-36 rounded bg-slate-200 dark:bg-slate-700/60" />
                  <div className="flex items-end gap-2 h-32">
                    <div className="flex-1 h-16 rounded bg-slate-200 dark:bg-slate-700/50" />
                    <div className="flex-1 h-24 rounded bg-slate-200 dark:bg-slate-700/50" />
                    <div className="flex-1 h-20 rounded bg-slate-200 dark:bg-slate-700/50" />
                    <div className="flex-1 h-28 rounded bg-slate-200 dark:bg-slate-700/50" />
                    <div className="flex-1 h-32 rounded bg-slate-200 dark:bg-slate-700/50" />
                  </div>
                </div>
              ) : historyError ? (
                <div className="w-full h-full rounded-lg bg-rose-500/5 border border-rose-500/20 flex flex-col items-center justify-center gap-2 text-xs text-rose-500">
                  <span>{historyError}</span>
                  <button
                    type="button"
                    onClick={() => setHistoryReloadTick((v) => v + 1)}
                    className="px-3 py-1 rounded-md border border-rose-500/30 hover:bg-rose-500/10 text-xs font-medium"
                  >
                    Retry Chart
                  </button>
                </div>
              ) : performanceSeries.length === 0 ? (
                <div className="w-full h-full rounded-lg bg-slate-100/40 dark:bg-slate-800/20 flex items-center justify-center text-xs text-slate-500">
                  Add holdings to chart real CoinGecko historical portfolio performance.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={performanceSeries}>
                    <defs>
                      <linearGradient id="portfolioGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tickFormatter={(v) => formatCurrency(v, currency)}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={78}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#1E293B',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                      formatter={(v) => [formatCurrency(Number(v ?? 0), currency), 'Portfolio']}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#10B981"
                      strokeWidth={2}
                      fill="url(#portfolioGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </MotionSection>

        {/* Asset Allocation Donut */}
        <div className="xl:col-span-4 rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Asset Allocation
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Distribution by live {(currency || 'usd').toUpperCase()} value
            </p>
          </div>

          {allocationData.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500">
              Add holdings to view your allocation breakdown.
            </div>
          ) : (
            <>
              <div className="h-[200px] w-full my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={allocationData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {allocationData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#1E293B',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                      formatter={(v) => [formatCurrency(Number(v ?? 0), currency), 'Value']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                {allocationData.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-mono font-medium text-slate-700 dark:text-slate-200 truncate">
                        {item.name}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-500">
                      {item.pct.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Grid: Holdings Table (8 cols) + Recent Activity (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              My Assets
            </h2>
          </div>

          {enrichedAssets.length === 0 ? (
            <div className="p-10 text-center">
              <Wallet className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm text-slate-500">Your portfolio is currently empty.</p>
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="mt-3 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white"
              >
                Add First Holding
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-5 pr-3">Coin</th>
                    <th className="py-3 px-3 text-right">Price</th>
                    <th className="py-3 px-3 text-right">24h</th>
                    <th className="py-3 px-3 text-right">Quantity</th>
                    <th className="py-3 px-3 text-right">PnL</th>
                    <th className="py-3 px-3 text-right">Value</th>
                    <th className="py-3 pl-2 pr-5 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-sm">
                  {enrichedAssets.map((a) => {
                    const flash = priceFlashes[a.coinId];
                    return (
                    <tr
                      key={a.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors ${
                        flash === 'up'
                          ? 'price-flash-up'
                          : flash === 'down'
                            ? 'price-flash-down'
                            : ''
                      }`}
                    >
                      <td className="py-3 pl-5 pr-3">
                        <button
                          type="button"
                          onClick={() => onSelectCoin(a.coinId)}
                          className="flex items-center gap-2.5 text-left group"
                        >
                          <CoinLogo src={a.image} symbol={a.symbol} name={a.name} size="sm" />
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-500">
                              {a.name}
                            </div>
                            <div className="text-xs font-mono text-slate-500">{a.symbol}</div>
                          </div>
                        </button>
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white ${
                          flash === 'up'
                            ? 'price-text-up'
                            : flash === 'down'
                              ? 'price-text-down'
                              : ''
                        }`}
                      >
                        {formatCurrency(a.currentPrice, currency)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono text-xs tabular-nums ${
                          a.change24h >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatPercent(a.change24h)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {a.quantity.toLocaleString('en-US', { maximumFractionDigits: 4 })}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono text-xs tabular-nums ${
                          a.pnlUsd >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatPercent(a.pnlPct)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(a.currentValue, currency)}
                      </td>
                      <td className="py-3 pl-2 pr-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {onSellAsset && (
                            <button
                              type="button"
                              onClick={() => {
                                setTradeMode('SELL');
                                setSelectedCoinId(a.coinId);
                                setQtyInput(String(a.quantity));
                                setBuyPriceInput('');
                                setShowAddForm(true);
                              }}
                              title={`Sell ${a.symbol}`}
                              aria-label={`Sell ${a.symbol}`}
                              className="p-1.5 rounded-md hover:bg-amber-500/10 text-slate-400 hover:text-amber-500 transition-colors"
                            >
                              <ArrowDownLeft className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteAsset(a.id)}
                            aria-label={`Remove ${a.symbol}`}
                            className="p-1.5 rounded-md hover:bg-rose-500/10 text-slate-400 hover:text-rose-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="xl:col-span-4 rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white mb-4">
            Recent Activity
          </h2>
          {activity.length === 0 ? (
            <p className="text-xs text-slate-500">No recent transactions recorded.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {activity.slice(0, 6).map((item) => {
                const isSell = item.type === 'SELL';
                return (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {item.type === 'RECEIVE'
                        ? 'Received'
                        : item.type === 'SELL'
                          ? 'Sold'
                          : 'Added'}{' '}
                      {item.symbol}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatRelativeTime(item.timestamp)}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div
                      className={`text-xs font-semibold ${
                        isSell ? 'text-rose-500' : 'text-emerald-500'
                      }`}
                    >
                      {isSell ? '-' : '+'}
                      {item.amount} {item.symbol}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      @ {formatCurrency(item.priceUsd * usdToDisplayRate, currency)}
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <CoinGeckoAttribution />
    </div>
  );
};
