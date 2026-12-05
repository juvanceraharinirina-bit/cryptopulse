import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpDown, BellPlus, LineChart, Search, Star } from 'lucide-react';
import { CoinGeckoAttribution, CoinLogo, MiniSparkline } from '../components/CoinBadge';
import {
  EASE_SETTLE,
  MotionSection,
  ThreeDotActionMenu,
} from '../components/MotionPrimitives';
import { CurrencyCode, MarketCoin } from '../types/crypto';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

interface MarketsViewProps {
  coins: MarketCoin[];
  watchlist: string[];
  currency: CurrencyCode;
  category: string;
  loading: boolean;
  priceFlashes: Record<string, 'up' | 'down'>;
  onChangeCategory: (cat: string) => void;
  onChangeCurrency: (curr: CurrencyCode) => void;
  onToggleWatchlist: (coinId: string) => void;
  onSelectCoin: (coinId: string) => void;
  onOpenAlertModal: (coin: MarketCoin) => void;
}

type SortKey =
  | 'market_cap_rank'
  | 'current_price'
  | 'price_change_percentage_1h_in_currency'
  | 'price_change_percentage_24h'
  | 'price_change_percentage_7d_in_currency'
  | 'total_volume'
  | 'market_cap';

const CATEGORIES = [
  { id: 'all', label: 'All Assets' },
  { id: 'solana-ecosystem', label: 'Solana Ecosystem' },
  { id: 'layer-1', label: 'Layer 1' },
  { id: 'decentralized-finance-defi', label: 'DeFi' },
  { id: 'stablecoins', label: 'Stablecoins' },
];

export const MarketsView: React.FC<MarketsViewProps> = ({
  coins,
  watchlist,
  currency,
  category,
  loading,
  priceFlashes,
  onChangeCategory,
  onChangeCurrency,
  onToggleWatchlist,
  onSelectCoin,
  onOpenAlertModal,
}) => {
  const [query, setQuery] = useState('');
  const [perfFilter, setPerfFilter] = useState<'all' | 'gainers' | 'losers'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('market_cap_rank');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    let filtered = q
      ? coins.filter(
          (c) =>
            (c.name || '').toLowerCase().includes(q) ||
            (c.symbol || '').toLowerCase().includes(q) ||
            (c.id || '').toLowerCase().includes(q)
        )
      : coins;

    if (perfFilter === 'gainers') {
      filtered = filtered.filter((c) => (c.price_change_percentage_24h ?? 0) > 0);
    } else if (perfFilter === 'losers') {
      filtered = filtered.filter((c) => (c.price_change_percentage_24h ?? 0) < 0);
    }

    return [...filtered].sort((a, b) => {
      const av = (a[sortKey] as number | null | undefined) ?? 0;
      const bv = (b[sortKey] as number | null | undefined) ?? 0;
      return sortAsc ? av - bv : bv - av;
    });
  }, [coins, query, perfFilter, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedCoins = filteredAndSorted.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  function handleSort(key: SortKey): void {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key === 'market_cap_rank');
    }
  }

  return (
    <div className="space-y-6">
      {/* Filter & Controls Toolbar */}
      <MotionSection>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#12161F] border border-slate-200 dark:border-slate-800">
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    onChangeCategory(cat.id);
                  }}
                  className={`relative px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'rounded-md text-slate-900 dark:text-white'
                      : 'rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="marketsCategoryTab"
                      transition={{ duration: 0.18, ease: EASE_SETTLE }}
                      className="absolute inset-0 rounded-md bg-white dark:bg-blue-600 shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#12161F] border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'gainers', label: 'Gainers' },
                  { id: 'losers', label: 'Losers' },
                ] as const
              ).map((pf) => (
                <button
                  key={pf.id}
                  type="button"
                  onClick={() => {
                    setPerfFilter(pf.id);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                    perfFilter === pf.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {pf.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter coin or ticker..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500 transition-colors"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#12161F] border border-slate-200 dark:border-slate-800">
              {(['usd', 'eur', 'btc'] as CurrencyCode[]).map((curr) => {
                const active = currency === curr;
                return (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => onChangeCurrency(curr)}
                    className={`relative px-2.5 py-1 text-xs font-mono uppercase transition-colors ${
                      active
                        ? 'rounded text-slate-900 dark:text-white font-semibold'
                        : 'rounded text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="marketsCurrencyTab"
                        transition={{ duration: 0.18, ease: EASE_SETTLE }}
                        className="absolute inset-0 rounded bg-white dark:bg-slate-800 shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{curr}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </MotionSection>

      {/* Markets Table */}
      <MotionSection delay={0.05}>
        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3.5 pl-5 pr-2 w-10"></th>
                <th className="py-3.5 px-2">
                  <button
                    type="button"
                    onClick={() => handleSort('market_cap_rank')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    #
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-3">Cryptocurrency</th>
                <th className="py-3.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('current_price')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                  >
                    Price
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-3 text-right hidden md:table-cell">
                  <button
                    type="button"
                    onClick={() => handleSort('price_change_percentage_1h_in_currency')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                  >
                    1h %
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('price_change_percentage_24h')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                  >
                    24h %
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-3 text-right hidden lg:table-cell">
                  <button
                    type="button"
                    onClick={() => handleSort('price_change_percentage_7d_in_currency')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                  >
                    7d %
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-3 text-right hidden xl:table-cell">
                  <button
                    type="button"
                    onClick={() => handleSort('total_volume')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                  >
                    24h Volume
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-3 text-right hidden sm:table-cell">
                  <button
                    type="button"
                    onClick={() => handleSort('market_cap')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                  >
                    Market Cap
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-3 text-right hidden lg:table-cell">7d Trend</th>
                <th className="py-3.5 pl-2 pr-5 text-right">Tools</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-sm">
              {loading && pagedCoins.length === 0 ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={`sk-${idx}`} className="animate-pulse">
                    <td className="py-3.5 pl-5 pr-2">
                      <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-2">
                      <div className="w-5 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-800" />
                        <div className="space-y-1.5">
                          <div className="w-24 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          <div className="w-12 h-2.5 rounded bg-slate-100 dark:bg-slate-800/70" />
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="ml-auto w-20 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-3 hidden md:table-cell">
                      <div className="ml-auto w-12 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="ml-auto w-14 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-3 hidden lg:table-cell">
                      <div className="ml-auto w-12 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                    </td>
                    <td className="py-3.5 px-3 hidden xl:table-cell">
                      <div className="ml-auto w-16 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                    </td>
                    <td className="py-3.5 px-3 hidden sm:table-cell">
                      <div className="ml-auto w-20 h-3 rounded bg-slate-100 dark:bg-slate-800/70" />
                    </td>
                    <td className="py-3.5 px-3 hidden lg:table-cell">
                      <div className="ml-auto w-20 h-5 rounded bg-slate-100 dark:bg-slate-800/70" />
                    </td>
                    <td className="py-3.5 pl-2 pr-5">
                      <div className="ml-auto w-12 h-6 rounded bg-slate-100 dark:bg-slate-800/70" />
                    </td>
                  </tr>
                ))
              ) : pagedCoins.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-5 py-12 text-center text-sm text-slate-500">
                    <div className="flex flex-col items-center gap-2.5">
                      <span>No cryptocurrencies matched your current filter.</span>
                      {(query || perfFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setPerfFilter('all');
                            setPage(1);
                          }}
                          className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                pagedCoins.map((coin, rowIdx) => {
                  const inWatchlist = watchlist.includes(coin.id);
                  const pct1h = coin.price_change_percentage_1h_in_currency ?? 0;
                  const pct24 = coin.price_change_percentage_24h ?? 0;
                  const pct7d = coin.price_change_percentage_7d_in_currency ?? 0;
                  const flash = priceFlashes[coin.id];

                  return (
                    <motion.tr
                      key={coin.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.18,
                        delay: Math.min(rowIdx * 0.02, 0.22),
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
                      <td className="py-3 pl-5 pr-2">
                        <button
                          type="button"
                          onClick={() => onToggleWatchlist(coin.id)}
                          aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                          className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              inWatchlist
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-400 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      </td>
                      <td className="py-3 px-2 font-mono text-xs tabular-nums text-slate-500">
                        {coin.market_cap_rank || '—'}
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => onSelectCoin(coin.id)}
                          className="flex items-center gap-2.5 text-left group"
                        >
                          <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-500 transition-colors">
                              {coin.name}
                            </div>
                            <div className="text-xs font-mono uppercase text-slate-500">
                              {coin.symbol}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-white ${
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
                        className={`py-3 px-3 text-right font-mono text-xs tabular-nums hidden md:table-cell ${
                          pct1h >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatPercent(pct1h)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono text-xs font-semibold tabular-nums ${
                          pct24 >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatPercent(pct24)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono text-xs tabular-nums hidden lg:table-cell ${
                          pct7d >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatPercent(pct7d)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 hidden xl:table-cell">
                        {formatCompactCurrency(coin.total_volume, currency)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                        {formatCompactCurrency(coin.market_cap, currency)}
                      </td>
                      <td className="py-3 px-3 hidden lg:table-cell">
                        <div className="flex justify-end">
                          <MiniSparkline
                            prices={coin.sparkline_in_7d?.price}
                            positive={pct7d >= 0}
                            width={92}
                            height={26}
                          />
                        </div>
                      </td>
                      <td className="py-3 pl-2 pr-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectCoin(coin.id)}
                            title="Open analytics chart"
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:text-blue-500 hover:border-blue-500/50 transition-colors"
                          >
                            <LineChart className="w-3.5 h-3.5" />
                          </button>
                          <ThreeDotActionMenu
                            ariaLabel={`More tools for ${coin.name}`}
                            items={[
                              {
                                label: 'Open Analytics',
                                icon: <LineChart className="w-3.5 h-3.5" />,
                                onClick: () => onSelectCoin(coin.id),
                                tone: 'accent',
                              },
                              {
                                label: 'Create Price Alert',
                                icon: <BellPlus className="w-3.5 h-3.5" />,
                                onClick: () => onOpenAlertModal(coin),
                              },
                              {
                                label: inWatchlist ? 'Remove Watchlist' : 'Add to Watchlist',
                                icon: <Star className="w-3.5 h-3.5" />,
                                onClick: () => onToggleWatchlist(coin.id),
                              },
                            ]}
                          />
                        </div>
                      </td>
                    </motion.tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Showing {pagedCoins.length} of {filteredAndSorted.length} assets
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Previous
            </button>
            <span className="font-mono tabular-nums whitespace-nowrap">
              {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Next
            </button>
          </div>
        </div>
        </div>
      </MotionSection>

      <CoinGeckoAttribution />
    </div>
  );
};
