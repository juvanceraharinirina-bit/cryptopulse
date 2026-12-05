import React, { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BellRing,
  Check,
  Edit3,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo, MiniSparkline } from '../components/CoinBadge';
import { MotionSection } from '../components/MotionPrimitives';
import {
  AlertCondition,
  AlertFrequency,
  CurrencyCode,
  MarketCoin,
  PriceAlert,
  TriggeredNotification,
} from '../types/crypto';
import {
  getBrowserNotificationPermission,
  playAlertChime,
  requestBrowserNotificationPermission,
} from '../utils/alertFeedback';
import { formatCurrency, formatPercent, formatRelativeTime } from '../utils/formatters';

interface WatchlistAlertsViewProps {
  coins: MarketCoin[];
  usdPrices: Record<string, number>;
  watchlist: string[];
  alerts: PriceAlert[];
  notifications: TriggeredNotification[];
  currency: CurrencyCode;
  priceFlashes?: Record<string, 'up' | 'down'>;
  lastTickAt?: number | null;
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
  onToggleWatchlist: (coinId: string) => void;
  onSelectCoin: (coinId: string) => void;
  onCreateAlert: (payload: {
    coinId: string;
    symbol: string;
    name: string;
    targetPrice: number;
    currency: CurrencyCode;
    condition: AlertCondition;
    frequency: AlertFrequency;
  }) => Promise<void>;
  onToggleAlert: (id: string, isActive: boolean) => Promise<void>;
  onUpdateAlertPrice: (id: string, targetPrice: number) => Promise<void>;
  onDeleteAlert: (id: string) => Promise<void>;
  onEvaluateAlertsNow?: () => Promise<void>;
  onMarkNotificationsRead: () => Promise<void>;
  onDeleteNotification?: (id: string) => Promise<void>;
  onClearNotifications?: () => Promise<void>;
}

export const WatchlistAlertsView: React.FC<WatchlistAlertsViewProps> = ({
  coins,
  usdPrices,
  watchlist,
  alerts,
  notifications,
  currency,
  priceFlashes = {},
  lastTickAt = null,
  soundEnabled = false,
  onToggleSound,
  onToggleWatchlist,
  onSelectCoin,
  onCreateAlert,
  onToggleAlert,
  onUpdateAlertPrice,
  onDeleteAlert,
  onEvaluateAlertsNow,
  onMarkNotificationsRead,
  onDeleteNotification,
  onClearNotifications,
}) => {
  const [addWatchCoinId, setAddWatchCoinId] = useState('bitcoin');
  const [alertCoinId, setAlertCoinId] = useState('bitcoin');
  const [targetPrice, setTargetPrice] = useState('');
  const [condition, setCondition] = useState<AlertCondition>('ABOVE');
  const [frequency, setFrequency] = useState<AlertFrequency>('ONE_TIME');
  const [savingAlert, setSavingAlert] = useState(false);
  const [alertError, setAlertError] = useState('');
  const [checkingLive, setCheckingLive] = useState(false);
  const [desktopPermission, setDesktopPermission] = useState(() =>
    getBrowserNotificationPermission()
  );

  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [editingPrice, setEditingPrice] = useState('');

  const targetInputRef = useRef<HTMLInputElement>(null);

  const coinMap = useMemo(() => new Map(coins.map((c) => [c.id, c])), [coins]);

  const watchlistedCoins = useMemo(
    () => watchlist.map((id) => coinMap.get(id)).filter((c): c is MarketCoin => Boolean(c)),
    [watchlist, coinMap]
  );

  const watchlistPerfData = useMemo(
    () =>
      watchlistedCoins.map((c) => ({
        symbol: (c.symbol || '').toUpperCase(),
        change24h: Number((c.price_change_percentage_24h ?? 0).toFixed(2)),
        change7d: Number(
          (c.price_change_percentage_7d_in_currency ?? c.price_change_percentage_24h ?? 0).toFixed(2)
        ),
      })),
    [watchlistedCoins]
  );

  const availableToWatch = useMemo(
    () => coins.filter((c) => !watchlist.includes(c.id)),
    [coins, watchlist]
  );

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

  const getCoinPriceInCurrency = (coinId: string, targetCurr: CurrencyCode): number | undefined => {
    const coin = coinMap.get(coinId);
    if (targetCurr === currency && coin) return coin.current_price;
    if (targetCurr === 'usd') {
      return usdPrices[coinId] ?? (currency === 'usd' ? coin?.current_price : undefined);
    }
    const usdVal = usdPrices[coinId];
    if (usdVal && usdVal > 0 && currency === targetCurr && usdToDisplayRate > 0) {
      return usdVal * usdToDisplayRate;
    }
    return coin?.current_price;
  };

  const formatTargetDraft = (val: number): string => {
    if (currency === 'btc') return val.toFixed(6);
    return val >= 1 ? val.toFixed(2) : val.toFixed(5);
  };

  const selectedAlertCoin = coinMap.get(alertCoinId) || coins[0];
  const currentLivePrice = selectedAlertCoin?.current_price ?? 0;
  const effectiveTarget = parseFloat(targetPrice || String(currentLivePrice));

  function applyPercentPreset(pctDelta: number, overrideCoin?: MarketCoin): void {
    const targetCoin = overrideCoin || selectedAlertCoin;
    if (!targetCoin) return;
    if (overrideCoin) {
      setAlertCoinId(overrideCoin.id);
    }
    const basePrice = targetCoin.current_price;
    const computed = basePrice * (1 + pctDelta / 100);
    setTargetPrice(formatTargetDraft(computed));
    setCondition(pctDelta >= 0 ? 'ABOVE' : 'BELOW');
    targetInputRef.current?.focus();
  }

  async function handleCreateAlert(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!selectedAlertCoin) return;
    const num = parseFloat(targetPrice || String(currentLivePrice));
    if (!num || num <= 0) {
      setAlertError('Enter a valid target price greater than 0.');
      return;
    }

    setSavingAlert(true);
    setAlertError('');
    try {
      await onCreateAlert({
        coinId: selectedAlertCoin.id,
        symbol: (selectedAlertCoin.symbol || '').toUpperCase(),
        name: selectedAlertCoin.name,
        targetPrice: num,
        currency,
        condition,
        frequency,
      });
      setTargetPrice('');
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : 'Unable to create price alert.');
    } finally {
      setSavingAlert(false);
    }
  }

  async function handleSaveInlineEdit(alertId: string): Promise<void> {
    const num = parseFloat(editingPrice);
    if (!num || num <= 0) {
      setAlertError('Target price must be greater than 0.');
      return;
    }
    setAlertError('');
    try {
      await onUpdateAlertPrice(alertId, num);
      setEditingAlertId(null);
      setEditingPrice('');
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : 'Unable to update alert target price.');
    }
  }

  const selectedCoinPct = selectedAlertCoin?.price_change_percentage_24h ?? 0;
  const selectedCoinUp = selectedCoinPct >= 0;

  return (
    <div className="space-y-6">
      {/* Watchlist Section with 1-Click Set Price Alert Presets */}
      <MotionSection>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Watchlist ({watchlistedCoins.length})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Monitored assets synced in real time via WebSocket
            </p>
          </div>

          {availableToWatch.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                value={
                  availableToWatch.some((c) => c.id === addWatchCoinId)
                    ? addWatchCoinId
                    : availableToWatch[0].id
                }
                onChange={(e) => setAddWatchCoinId(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              >
                {availableToWatch.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({(c.symbol || '').toUpperCase()})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const target = availableToWatch.some((c) => c.id === addWatchCoinId)
                    ? addWatchCoinId
                    : availableToWatch[0].id;
                  onToggleWatchlist(target);
                }}
                className="btn-primary px-3.5 py-1.5 text-xs rounded-xl"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Watch</span>
              </button>
            </div>
          )}
        </div>

        {watchlistedCoins.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No coins in your watchlist yet. Select an asset above to begin tracking.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-5 pr-3">Asset</th>
                  <th className="py-3 px-3 text-right">Live Price</th>
                  <th className="py-3 px-3 text-right">24h %</th>
                  <th className="py-3 px-3 text-right hidden md:table-cell">7d Trend</th>
                  <th className="py-3 px-3 hidden lg:table-cell">Set Price Alert</th>
                  <th className="py-3 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-sm">
                {watchlistedCoins.map((coin) => {
                  const pct24 = coin.price_change_percentage_24h ?? 0;
                  const pct7d = coin.price_change_percentage_7d_in_currency ?? pct24;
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
                      <td className="py-3 pl-5 pr-3">
                        <button
                          type="button"
                          onClick={() => onSelectCoin(coin.id)}
                          className="flex items-center gap-2.5 text-left group"
                        >
                          <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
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
                      <td
                        className={`py-3 px-3 text-right text-xs font-mono font-medium tabular-nums text-slate-900 dark:text-white ${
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
                          pct24 >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatPercent(pct24)}
                      </td>
                      <td className="py-3 px-3 hidden md:table-cell">
                        <div className="flex justify-end">
                          <MiniSparkline
                            prices={coin.sparkline_in_7d?.price}
                            positive={pct7d >= 0}
                            area
                            tone="blue"
                            width={88}
                            height={26}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3 hidden lg:table-cell">
                        <div className="inline-flex items-center gap-1.5">
                          {[-10, -5, 5, 10].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => applyPercentPreset(pct, coin)}
                              className={`px-2 py-1 text-[11px] font-mono rounded-lg border transition-colors ${
                                pct > 0
                                  ? 'border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10'
                                  : 'border-rose-500/30 text-rose-500 hover:bg-rose-500/10'
                              }`}
                            >
                              {pct > 0 ? `+${pct}%` : `${pct}%`}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setAlertCoinId(coin.id);
                              setTargetPrice(formatTargetDraft(coin.current_price));
                              targetInputRef.current?.focus();
                            }}
                            className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-500 transition-colors"
                          >
                            Custom
                          </button>
                        </div>
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAlertCoinId(coin.id);
                              setTargetPrice(formatTargetDraft(coin.current_price));
                              targetInputRef.current?.focus();
                            }}
                            className="lg:hidden btn-secondary px-2.5 py-1 text-xs rounded-lg"
                          >
                            Alert
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleWatchlist(coin.id)}
                            aria-label={`Remove ${coin.name} from watchlist`}
                            className="p-1.5 rounded-lg hover:bg-amber-500/10 text-amber-400 transition-colors"
                          >
                            <Star className="w-4 h-4 fill-amber-400" />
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
      </MotionSection>

      {/* Watchlist Performance Comparison */}
      {watchlistedCoins.length > 0 && (
        <MotionSection delay={0.04}>
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-500" />
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Watchlist Performance Comparison (24h vs 7d %)
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {watchlistedCoins.length} tracked asset(s)
              </span>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={watchlistPerfData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                  <XAxis
                    dataKey="symbol"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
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
                    formatter={(val, name) => [
                      `${Number(val ?? 0) >= 0 ? '+' : ''}${val}%`,
                      name === 'change24h' ? '24h %' : '7d %',
                    ]}
                  />
                  <Bar dataKey="change24h" name="change24h" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="change7d" name="change7d" fill="#10B981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </MotionSection>
      )}

      {/* Price Alerts Builder + Active Alerts / Notification History */}
      <MotionSection delay={0.06}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Alert Builder Card (Inspired by Reference Right Screen) */}
        <form
          onSubmit={handleCreateAlert}
          className="lg:col-span-5 rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-5"
        >
          {/* Selected Coin Live Banner */}
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            {selectedAlertCoin ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <CoinLogo
                  src={selectedAlertCoin.image}
                  symbol={selectedAlertCoin.symbol}
                  name={selectedAlertCoin.name}
                  size="sm"
                />
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-sm font-display font-bold uppercase text-slate-900 dark:text-white">
                    {selectedAlertCoin.symbol}
                  </span>
                  <span className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatCurrency(currentLivePrice, currency)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 text-xs font-mono font-semibold tabular-nums ${
                      selectedCoinUp ? 'text-emerald-500' : 'text-rose-500'
                    }`}
                  >
                    {selectedCoinUp ? (
                      <ArrowUpRight className="w-3 h-3" />
                    ) : (
                      <ArrowDownRight className="w-3 h-3" />
                    )}
                    {Math.abs(selectedCoinPct).toFixed(2)}%
                  </span>
                </div>
              </div>
            ) : (
              <span className="text-sm font-display font-semibold">Set Price Alert</span>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Cryptocurrency
            </label>
            <select
              value={alertCoinId}
              onChange={(e) => {
                setAlertCoinId(e.target.value);
                const c = coinMap.get(e.target.value);
                if (c) setTargetPrice(formatTargetDraft(c.current_price));
              }}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            >
              {coins.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({(c.symbol || '').toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Target Price ({(currency || 'usd').toUpperCase()})
            </label>
            <div className="relative">
              <input
                ref={targetInputRef}
                type="number"
                step="any"
                min="0.00000001"
                required
                placeholder={formatTargetDraft(currentLivePrice)}
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                className="w-full pl-3.5 pr-14 py-2.5 text-base font-mono font-semibold rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-400 pointer-events-none">
                {(currency || 'usd').toUpperCase()}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5 mt-2.5">
              {[-10, -5, 1, 5, 10].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => applyPercentPreset(pct)}
                  className={`py-1.5 text-xs font-mono font-medium rounded-lg border transition-colors ${
                    pct > 0
                      ? 'border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10'
                      : 'border-rose-500/30 text-rose-500 hover:bg-rose-500/10'
                  }`}
                >
                  {pct > 0 ? `+${pct}%` : `${pct}%`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Condition
              </label>
              <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                {(['ABOVE', 'BELOW'] as AlertCondition[]).map((cond) => (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => setCondition(cond)}
                    className={`flex-1 py-1.5 text-xs font-medium transition-colors ${
                      condition === cond
                        ? 'rounded-lg bg-white dark:bg-[#171E2E] text-slate-900 dark:text-white shadow-xs'
                        : 'rounded-lg text-slate-500'
                    }`}
                  >
                    {cond === 'ABOVE' ? 'Above' : 'Below'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Frequency
              </label>
              <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                {(['ONE_TIME', 'REPEAT'] as AlertFrequency[]).map((freq) => (
                  <button
                    key={freq}
                    type="button"
                    onClick={() => setFrequency(freq)}
                    className={`flex-1 py-1.5 text-xs font-medium transition-colors ${
                      frequency === freq
                        ? 'rounded-lg bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'rounded-lg text-slate-500'
                    }`}
                  >
                    {freq === 'ONE_TIME' ? 'One-Time' : 'Repeat'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {selectedAlertCoin && effectiveTarget > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              You will receive a{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {frequency === 'ONE_TIME' ? 'one-time' : 'repeat'}
              </span>{' '}
              notification when the price of 1 {(selectedAlertCoin.symbol || '').toUpperCase()}{' '}
              {condition === 'ABOVE' ? 'rises above' : 'drops below'}{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                {formatCurrency(effectiveTarget, currency)}
              </span>
              .
            </p>
          )}

          {alertError && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-500">
              {alertError}
            </div>
          )}

          <button
            type="submit"
            disabled={savingAlert}
            className="btn-emerald w-full py-2.5 px-4 text-sm rounded-xl whitespace-nowrap shrink-0"
          >
            <BellRing className="w-4 h-4" />
            <span>{savingAlert ? 'Creating Alert...' : '+ Add Price Alert'}</span>
          </button>
        </form>

        {/* Active Alerts + Triggered Log */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Active Alerts
                </h2>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {alerts.filter((a) => a.isActive).length} armed · {alerts.length} total
                  {lastTickAt
                    ? ` · Checked ${new Date(lastTickAt).toLocaleTimeString('en-US', { hour12: false })}`
                    : ''}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {onToggleSound && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundEnabled;
                      if (next) playAlertChime();
                      onToggleSound(next);
                    }}
                    title={soundEnabled ? 'Mute alert chime' : 'Enable alert sound chime'}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors ${
                      soundEnabled
                        ? 'border-blue-500/40 bg-blue-500/10 text-blue-500'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span>{soundEnabled ? 'Sound On' : 'Sound Off'}</span>
                  </button>
                )}

                {desktopPermission === 'default' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const perm = await requestBrowserNotificationPermission();
                      setDesktopPermission(perm);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 transition-colors"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Enable Push</span>
                  </button>
                )}

                {onEvaluateAlertsNow && (
                  <button
                    type="button"
                    disabled={checkingLive}
                    onClick={async () => {
                      setCheckingLive(true);
                      try {
                        await onEvaluateAlertsNow();
                      } finally {
                        setCheckingLive(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingLive ? 'animate-spin' : ''}`} />
                    <span>{checkingLive ? 'Checking...' : 'Check Now'}</span>
                  </button>
                )}
              </div>
            </div>

            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No price alerts configured. Use the builder on the left to add one.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {alerts.map((alert) => {
                  const isEditing = editingAlertId === alert.id;
                  const alertCurr: CurrencyCode = alert.currency || 'usd';
                  const livePrice = getCoinPriceInCurrency(alert.coinId, alertCurr);
                  const gapPct =
                    livePrice && livePrice > 0
                      ? ((alert.targetPrice - livePrice) / livePrice) * 100
                      : null;
                  const flash = priceFlashes[alert.coinId];
                  return (
                    <div
                      key={alert.id}
                      className={`py-3.5 px-1 flex items-center justify-between gap-4 transition-colors ${
                        flash === 'up'
                          ? 'price-flash-up'
                          : flash === 'down'
                            ? 'price-flash-down'
                            : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white flex-wrap">
                          <span
                            className={
                              alert.condition === 'ABOVE' ? 'text-emerald-500' : 'text-rose-500'
                            }
                          >
                            {alert.condition === 'ABOVE' ? '▲' : '▼'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectCoin(alert.coinId)}
                            className="hover:text-blue-500 transition-colors"
                          >
                            {alert.symbol}{' '}
                            {alert.condition === 'ABOVE' ? 'Price above' : 'Price below'}
                          </button>
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0.00000001"
                                value={editingPrice}
                                onChange={(e) => setEditingPrice(e.target.value)}
                                className="w-28 px-2 py-0.5 text-xs font-mono rounded-lg bg-white dark:bg-[#12161F] border border-blue-500 text-slate-900 dark:text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveInlineEdit(alert.id)}
                                aria-label="Save target price"
                                className="p-1 rounded-md bg-emerald-600 text-white hover:bg-emerald-500"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAlertId(null)}
                                aria-label="Cancel price edit"
                                className="p-1 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono tabular-nums">
                              {formatCurrency(alert.targetPrice, alertCurr)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>
                            {alert.frequency === 'ONE_TIME' ? 'One-Time' : 'Repeat'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={alert.isActive ? 'text-emerald-500' : 'text-slate-400'}>
                            {alert.isActive ? 'Armed' : 'Paused'}
                          </span>
                          {livePrice && livePrice > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Now {formatCurrency(livePrice, alertCurr)}
                                {gapPct !== null ? ` (${gapPct >= 0 ? '+' : ''}${gapPct.toFixed(1)}%)` : ''}
                              </span>
                            </>
                          )}
                          {alert.triggeredCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-500 font-medium">
                                Fired {alert.triggeredCount}x
                                {alert.lastTriggeredAt
                                  ? ` (${formatRelativeTime(alert.lastTriggeredAt)})`
                                  : ''}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAlertId(alert.id);
                            setEditingPrice(String(alert.targetPrice));
                          }}
                          title="Edit target price"
                          aria-label={`Edit target price for ${alert.symbol}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-500 hover:bg-blue-500/10 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleAlert(alert.id, !alert.isActive)}
                          title={alert.isActive ? 'Pause alert' : 'Re-arm alert'}
                          aria-label={alert.isActive ? 'Pause alert' : 'Re-arm alert'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-500 hover:bg-blue-500/10 transition-colors"
                        >
                          {alert.isActive ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAlert(alert.id)}
                          title="Delete alert"
                          aria-label={`Delete ${alert.symbol} alert`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-blue-500" />
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Triggered Notifications
                </h2>
              </div>
              <div className="flex items-center gap-3">
                {notifications.some((n) => !n.isRead) && (
                  <button
                    type="button"
                    onClick={onMarkNotificationsRead}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-500 hover:text-blue-400"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Mark all read
                  </button>
                )}
                {notifications.length > 0 && onClearNotifications && (
                  <button
                    type="button"
                    onClick={onClearNotifications}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-rose-500 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No alerts have triggered yet. Live WebSocket ticks evaluate your armed alerts
                automatically every 10 seconds against CoinGecko prices.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {notifications.slice(0, 12).map((n) => (
                  <div
                    key={n.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCoin(n.coinId)}
                      className={`text-left hover:text-blue-500 transition-colors ${
                        n.isRead
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'font-semibold text-slate-900 dark:text-white'
                      }`}
                    >
                      {n.message}
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-slate-500">
                        {formatRelativeTime(n.createdAt)}
                      </span>
                      {onDeleteNotification && (
                        <button
                          type="button"
                          onClick={() => onDeleteNotification(n.id)}
                          aria-label="Delete notification"
                          className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      </MotionSection>

      <CoinGeckoAttribution />
    </div>
  );
};
