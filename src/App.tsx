/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bell,
  Briefcase,
  ChevronDown,
  ChevronsLeft,
  Compass,
  FileText,
  Flame,
  Film,
  Globe,
  LayoutDashboard,
  LogIn,
  LogOut,
  Moon,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  Star,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { CoinLogo } from './components/CoinBadge';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  AnimatedThreeDots,
  ClickFeedbackOverlay,
  ThreeDotActionMenu,
} from './components/MotionPrimitives';
import { PresentationVideoModal } from './components/PresentationVideoModal';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { QuickAlertModal } from './components/QuickAlertModal';
import { SolanaConnectModal } from './components/SolanaConnectModal';
import { useCryptoSocket } from './hooks/useCryptoSocket';
import { auth } from './lib/firebase';
import { api, setAdminToken, setAuthToken } from './services/api';
import {
  AlertCondition,
  AlertFrequency,
  AppTab,
  CurrencyCode,
  GlobalMarketData,
  LivePriceTick,
  MarketCoin,
  PortfolioActivity,
  PortfolioAsset,
  PriceAlert,
  SolanaWalletRecord,
  TrendingCoin,
  TriggeredNotification,
  UserProfile,
} from './types/crypto';
import { playAlertChime, showBrowserNotification } from './utils/alertFeedback';
import { formatCurrency, formatRelativeTime, shortenAddress } from './utils/formatters';
import {
  buildGuestProfile,
  evaluateGuestAlerts,
  loadGuestWorkspace,
  saveGuestWorkspace,
} from './utils/guestWorkspace';
import { sanitizeMediaUrl } from './utils/safeUrl';
import { AnalyticsView } from './views/AnalyticsView';
import { DashboardView } from './views/DashboardView';
import { MarketInsightsView } from './views/MarketInsightsView';
import { MarketsView } from './views/MarketsView';
import { PortfolioView } from './views/PortfolioView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { ShowcaseView } from './views/ShowcaseView';
import { SolanaWalletView } from './views/SolanaWalletView';
import { TrendingTokensView } from './views/TrendingTokensView';
import { WatchlistAlertsView } from './views/WatchlistAlertsView';

type NavGroup = 'MAIN MENU' | 'SYSTEM';

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  group: NavGroup;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', group: 'MAIN MENU', icon: LayoutDashboard },
  { id: 'markets', label: 'Market Explorer', group: 'MAIN MENU', icon: Globe },
  { id: 'analytics', label: 'Solana Analytics', group: 'MAIN MENU', icon: BarChart3 },
  { id: 'trending', label: 'Trending Tokens', group: 'MAIN MENU', icon: Flame },
  { id: 'insights', label: 'Market Insights', group: 'MAIN MENU', icon: Compass },
  { id: 'watchlist', label: 'My Watchlist', group: 'MAIN MENU', icon: Star },
  { id: 'solana', label: 'My Wallet', group: 'MAIN MENU', icon: Wallet },
  { id: 'reports', label: 'Reports', group: 'MAIN MENU', icon: FileText },
  { id: 'portfolio', label: 'Portfolio', group: 'SYSTEM', icon: Briefcase },
  { id: 'settings', label: 'Settings', group: 'SYSTEM', icon: Settings },
];

const NAV_GROUPS: NavGroup[] = ['MAIN MENU', 'SYSTEM'];

const CURRENCY_OPTIONS: Array<{ code: CurrencyCode; symbol: string; label: string }> = [
  { code: 'usd', symbol: '$', label: 'USD' },
  { code: 'eur', symbol: '€', label: 'EUR' },
  { code: 'btc', symbol: '₿', label: 'BTC' },
];

const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export default function App() {
  const [appMode, setAppMode] = useState<'showcase' | 'terminal'>(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#terminal') {
      return 'terminal';
    }
    return 'showcase';
  });
  const [showcaseSection, setShowcaseSection] = useState<'home' | 'admin'>(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#admin') {
      return 'admin';
    }
    return 'home';
  });
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWatchlistOpen, setSidebarWatchlistOpen] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    function syncFromHash(): void {
      const h = window.location.hash;
      if (h === '#admin') {
        setAppMode('showcase');
        setShowcaseSection('admin');
      } else if (h === '#terminal') {
        setAppMode('terminal');
      } else if (h === '#vitrine') {
        setAppMode('showcase');
        setShowcaseSection('home');
      }
    }
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const enterTerminal = useCallback((tab: AppTab = 'dashboard', coinId?: string) => {
    if (coinId) setSelectedCoinId(coinId);
    setActiveTab(tab);
    setAppMode('terminal');
    window.history.replaceState(null, '', '#terminal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openShowcase = useCallback((section: 'home' | 'admin' = 'home') => {
    setShowcaseSection(section);
    setAppMode('showcase');
    window.history.replaceState(null, '', section === 'admin' ? '#admin' : '#vitrine');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Market State
  const [coins, setCoins] = useState<MarketCoin[]>([]);
  const [extraCoins, setExtraCoins] = useState<MarketCoin[]>([]);
  const [usdPrices, setUsdPrices] = useState<Record<string, number>>({});
  const [trending, setTrending] = useState<TrendingCoin[]>([]);
  const [globalData, setGlobalData] = useState<GlobalMarketData | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketError, setMarketError] = useState('');
  const [category, setCategory] = useState('all');
  const [currency, setCurrency] = useState<CurrencyCode>('usd');
  const [selectedCoinId, setSelectedCoinId] = useState('solana');
  const [inspectedTokenQuery, setInspectedTokenQuery] = useState('');
  const [priceFlashes, setPriceFlashes] = useState<Record<string, 'up' | 'down'>>({});

  // User Workspace State
  const [profile, setProfile] = useState<UserProfile>(() =>
    buildGuestProfile(loadGuestWorkspace().preferences)
  );
  const [authKey, setAuthKey] = useState('guest');
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [notifications, setNotifications] = useState<TriggeredNotification[]>([]);
  const [portfolioAssets, setPortfolioAssets] = useState<PortfolioAsset[]>([]);
  const [portfolioActivity, setPortfolioActivity] = useState<PortfolioActivity[]>([]);
  const [wallets, setWallets] = useState<SolanaWalletRecord[]>([]);

  // Modals & Popovers
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchActiveIndex, setSearchActiveIndex] = useState(0);
  const [remoteSearchCoins, setRemoteSearchCoins] = useState<
    Array<{
      id: string;
      name: string;
      symbol: string;
      market_cap_rank: number | null;
      thumb: string;
    }>
  >([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [solanaModalOpen, setSolanaModalOpen] = useState(false);
  const [presentationOpen, setPresentationOpen] = useState(() =>
    typeof window !== 'undefined' && window.location.hash === '#video'
  );
  const [alertModalCoin, setAlertModalCoin] = useState<MarketCoin | null>(null);
  const [pendingAction, setPendingAction] = useState<
    { tab: AppTab; coinId?: string } | 'solanaModal' | null
  >(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, durationMs: number = 5000) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Close popovers on outside click & wire Cmd+K / '/' search shortcut
  useEffect(() => {
    function handleOutside(e: MouseEvent): void {
      const target = e.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent): void {
      const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
      const isSlash =
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA';

      if (isCmdK || isSlash) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchFocused(true);
      } else if (e.key === 'Escape') {
        setSearchFocused(false);
        setNotifOpen(false);
        setAccountMenuOpen(false);
        searchInputRef.current?.blur();
      }
    }

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Load market data (with silent background refresh every 45s)
  const loadMarkets = useCallback(
    async (silent: boolean = false) => {
      if (!silent) {
        setMarketLoading(true);
        setMarketError('');
      }
      try {
        const [mRes, tRes, gRes] = await Promise.all([
          api.getMarkets({ vsCurrency: currency, perPage: 100, page: 1, category }),
          api.getTrending(),
          api.getGlobal(),
        ]);
        setCoins(mRes.coins);
        setTrending(tRes.coins);
        setGlobalData(gRes);
        setMarketError('');
        if (currency === 'usd') {
          setUsdPrices((prev) => {
            const next = { ...prev };
            mRes.coins.forEach((c) => {
              next[c.id] = c.current_price;
            });
            return next;
          });
        }
      } catch (err) {
        console.error('Market load failed:', err);
        if (!silent) {
          setMarketError(
            err instanceof Error ? err.message : 'Unable to reach live market data feeds.'
          );
        }
      } finally {
        if (!silent) setMarketLoading(false);
      }
    },
    [currency, category]
  );

  useEffect(() => {
    void loadMarkets(false);
    const interval = setInterval(() => {
      void loadMarkets(true);
    }, 45_000);
    return () => clearInterval(interval);
  }, [loadMarkets]);

  // Ensure watched / alerted / selected coins missing from active category are still hydrated from CoinGecko
  useEffect(() => {
    const present = new Set(coins.map((c) => c.id));
    const neededIds = Array.from(
      new Set([...watchlist, ...alerts.map((a) => a.coinId), selectedCoinId])
    ).filter((id) => id && !present.has(id));

    if (neededIds.length === 0) {
      setExtraCoins([]);
      return;
    }

    let cancelled = false;
    api
      .getMarkets({ vsCurrency: currency, perPage: 50, page: 1, ids: neededIds.slice(0, 40).join(',') })
      .then((res) => {
        if (cancelled) return;
        setExtraCoins(res.coins);
        if (currency === 'usd') {
          setUsdPrices((prev) => {
            const next = { ...prev };
            res.coins.forEach((c) => {
              next[c.id] = c.current_price;
            });
            return next;
          });
        }
      })
      .catch(() => {
        // Keep existing state on transient errors
      });

    return () => {
      cancelled = true;
    };
  }, [coins, watchlist, alerts, selectedCoinId, currency]);

  // Keep true USD reference prices available even when UI display currency is EUR or BTC
  useEffect(() => {
    if (currency === 'usd') return;
    const needed = Array.from(
      new Set([...watchlist, ...alerts.map((a) => a.coinId), 'bitcoin', 'ethereum', 'solana'])
    ).filter((id) => !usdPrices[id]);
    if (needed.length === 0) return;

    let cancelled = false;
    api
      .getSimplePrices(needed)
      .then((res) => {
        if (cancelled) return;
        setUsdPrices((prev) => {
          const next = { ...prev };
          Object.values(res.prices).forEach((t) => {
            next[t.coinId] = t.priceUsd;
          });
          return next;
        });
      })
      .catch(() => {
        // WS ticks also keep usdPrices populated
      });
    return () => {
      cancelled = true;
    };
  }, [currency, watchlist, alerts, usdPrices]);

  // Debounced CoinGecko /search fallback for topbar query outside top 100
  useEffect(() => {
    const q = searchQuery.trim();
    if (!searchFocused || q.length < 2) {
      setRemoteSearchCoins([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .searchCoins(q)
        .then((res) => setRemoteSearchCoins(res.coins))
        .catch(() => setRemoteSearchCoins([]));
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQuery, searchFocused]);

  // Listen to Firebase Auth state and keep ID token in memory
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          setAuthToken(token);
          setAuthKey(fbUser.uid);
        } catch {
          setAuthToken(null);
          setAuthKey('guest');
        }
      } else {
        setAuthToken(null);
        setAuthKey('guest');
      }
    });
    return () => unsubscribe();
  }, []);

  // Load user workspace state when authenticated, or hydrate local session workspace for guests
  const loadWorkspace = useCallback(async () => {
    if (authKey === 'guest') {
      const guest = loadGuestWorkspace();
      setProfile(buildGuestProfile(guest.preferences));
      setCurrency(guest.preferences.defaultCurrency || 'usd');
      setWatchlist(guest.watchlist);
      setAlerts(guest.alerts);
      setNotifications(guest.notifications);
      setPortfolioAssets(guest.portfolioAssets);
      setPortfolioActivity(guest.portfolioActivity);
      setWallets(guest.wallets);
      return;
    }

    try {
      const meRes = await api.getMe();
      setProfile(meRes.user);
      if (!meRes.user.isAuthenticated) {
        const guest = loadGuestWorkspace();
        setWatchlist(guest.watchlist);
        setAlerts(guest.alerts);
        setNotifications(guest.notifications);
        setPortfolioAssets(guest.portfolioAssets);
        setPortfolioActivity(guest.portfolioActivity);
        setWallets(guest.wallets);
        return;
      }
      setCurrency(meRes.user.defaultCurrency || 'usd');
      const [wlRes, alRes, noRes, pfRes, wRes] = await Promise.all([
        api.getWatchlist(),
        api.getAlerts(),
        api.getNotifications(),
        api.getPortfolio(),
        api.getWallets(),
      ]);
      setWatchlist(Array.isArray(wlRes.watchlist) ? wlRes.watchlist : []);
      setAlerts(Array.isArray(alRes.alerts) ? alRes.alerts : []);
      setNotifications(Array.isArray(noRes.notifications) ? noRes.notifications : []);
      setPortfolioAssets(Array.isArray(pfRes.assets) ? pfRes.assets : []);
      setPortfolioActivity(Array.isArray(pfRes.activity) ? pfRes.activity : []);
      setWallets(Array.isArray(wRes.wallets) ? wRes.wallets : []);
    } catch (err) {
      console.error('Workspace load failed:', err);
      showToast('Unable to sync cloud workspace right now.', 4500);
    }
  }, [authKey, showToast]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Keep refs for live WebSocket alert evaluation in guest sessions
  const guestAlertCtxRef = useRef({
    isAuthenticated: false,
    alerts: [] as PriceAlert[],
    coins: [] as MarketCoin[],
    usdPrices: {} as Record<string, number>,
    currency: 'usd' as CurrencyCode,
  });

  useEffect(() => {
    guestAlertCtxRef.current = {
      isAuthenticated: profile.isAuthenticated,
      alerts,
      coins: [...coins, ...extraCoins],
      usdPrices,
      currency,
    };
  }, [profile.isAuthenticated, alerts, coins, extraCoins, usdPrices, currency]);

  const handleTriggeredNotificationFeedback = useCallback(
    (notification: TriggeredNotification) => {
      setNotifications((prev) =>
        [notification, ...prev.filter((n) => n.id !== notification.id)].slice(0, 40)
      );
      if (profile.notificationsEnabled) {
        showToast(notification.message, 6000);
        showBrowserNotification('CryptoPulse Price Alert', notification.message);
      }
      if (profile.soundEnabled) {
        playAlertChime();
      }
    },
    [profile.notificationsEnabled, profile.soundEnabled, showToast]
  );

  // WebSocket Live Updates (all currencies: USD, EUR, BTC)
  const handleWsTicks = useCallback(
    (ticks: Record<string, LivePriceTick>) => {
      const mergedUsd = { ...guestAlertCtxRef.current.usdPrices };
      let usdChanged = false;
      for (const tick of Object.values(ticks)) {
        if (mergedUsd[tick.coinId] !== tick.priceUsd) {
          mergedUsd[tick.coinId] = tick.priceUsd;
          usdChanged = true;
        }
      }
      if (usdChanged) {
        setUsdPrices(mergedUsd);
      }

      const pickTickPrice = (tick: LivePriceTick): number | undefined => {
        if (currency === 'eur') return tick.priceEur;
        if (currency === 'btc') return tick.priceBtc;
        return tick.priceUsd;
      };

      const applyTicks = (prev: MarketCoin[], recordFlash: boolean): MarketCoin[] => {
        const flashes: Record<string, 'up' | 'down'> = {};
        const next = prev.map((coin) => {
          const tick = ticks[coin.id];
          if (!tick) return coin;
          const nextPrice = pickTickPrice(tick);
          if (typeof nextPrice !== 'number' || nextPrice <= 0) return coin;
          if (recordFlash) {
            if (nextPrice > coin.current_price) flashes[coin.id] = 'up';
            else if (nextPrice < coin.current_price) flashes[coin.id] = 'down';
          }
          return {
            ...coin,
            current_price: nextPrice,
            price_change_percentage_24h: tick.change24hPct,
          };
        });
        if (recordFlash && Object.keys(flashes).length > 0) {
          setPriceFlashes(flashes);
          if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
          flashTimerRef.current = setTimeout(() => setPriceFlashes({}), 1250);
        }
        return next;
      };

      setCoins((prev) => applyTicks(prev, true));
      setExtraCoins((prev) => (prev.length > 0 ? applyTicks(prev, false) : prev));

      const ctx = guestAlertCtxRef.current;
      if (!ctx.isAuthenticated && ctx.alerts.some((a) => a.isActive)) {
        const evaluated = evaluateGuestAlerts({
          alerts: ctx.alerts,
          coins: ctx.coins,
          usdPrices: mergedUsd,
          displayCurrency: ctx.currency,
          manualCheck: false,
        });
        if (evaluated.newlyTriggered.length > 0) {
          setAlerts(evaluated.alerts);
          const guest = loadGuestWorkspace();
          const mergedNotifs = [...evaluated.newlyTriggered, ...guest.notifications].slice(0, 40);
          saveGuestWorkspace({
            ...guest,
            alerts: evaluated.alerts,
            notifications: mergedNotifs,
          });
          evaluated.newlyTriggered.forEach((n) => handleTriggeredNotificationFeedback(n));
        }
      }
    },
    [currency, handleTriggeredNotificationFeedback]
  );

  const handleWsAlert = useCallback(
    (notification: TriggeredNotification, updatedAlert: PriceAlert) => {
      handleTriggeredNotificationFeedback(notification);
      setAlerts((prev) => prev.map((a) => (a.id === updatedAlert.id ? updatedAlert : a)));
    },
    [handleTriggeredNotificationFeedback]
  );

  const { status: wsStatus, lastTickAt, solanaSlot } = useCryptoSocket({
    onTicks: handleWsTicks,
    onAlertTriggered: handleWsAlert,
    authKey,
  });

  // Persist guest workspace helper
  const syncGuest = useCallback((updater: (prev: ReturnType<typeof loadGuestWorkspace>) => ReturnType<typeof loadGuestWorkspace>) => {
    const next = updater(loadGuestWorkspace());
    saveGuestWorkspace(next);
    return next;
  }, []);

  // Action Handlers
  async function handleToggleWatchlist(coinId: string): Promise<void> {
    if (!profile.isAuthenticated) {
      const exists = watchlist.includes(coinId);
      const next = exists ? watchlist.filter((id) => id !== coinId) : [...watchlist, coinId];
      setWatchlist(next);
      syncGuest((g) => ({ ...g, watchlist: next }));
      showToast(exists ? 'Removed from session watchlist.' : 'Added to session watchlist.', 2600);
      return;
    }
    try {
      const exists = watchlist.includes(coinId);
      const res = exists ? await api.removeWatchlist(coinId) : await api.addWatchlist(coinId);
      setWatchlist(res.watchlist);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update watchlist.', 4000);
    }
  }

  function handleSelectCoin(coinId: string): void {
    setSelectedCoinId(coinId);
    setActiveTab('analytics');
    setSearchFocused(false);
    setSearchQuery('');
  }

  function handleRequestAlertModal(coin: MarketCoin): void {
    setAlertModalCoin(coin);
  }

  async function handleCreateAlert(payload: {
    coinId: string;
    symbol: string;
    name: string;
    targetPrice: number;
    currency?: CurrencyCode;
    condition: AlertCondition;
    frequency: AlertFrequency;
  }): Promise<void> {
    const alertCurrency = payload.currency ?? currency;
    if (!profile.isAuthenticated) {
      const newAlert: PriceAlert = {
        id: `galert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        coinId: payload.coinId,
        symbol: payload.symbol.toUpperCase(),
        name: payload.name,
        targetPrice: payload.targetPrice,
        currency: alertCurrency,
        condition: payload.condition,
        frequency: payload.frequency,
        isActive: true,
        triggeredCount: 0,
        lastTriggeredAt: undefined,
        createdAt: new Date().toISOString(),
      };
      const evaluated = evaluateGuestAlerts({
        alerts: [newAlert, ...alerts],
        coins: [...coins, ...extraCoins],
        usdPrices,
        displayCurrency: currency,
        manualCheck: true,
      });
      setAlerts(evaluated.alerts);
      const guest = syncGuest((g) => ({
        ...g,
        alerts: evaluated.alerts,
        notifications: [...evaluated.newlyTriggered, ...g.notifications].slice(0, 40),
      }));
      if (evaluated.newlyTriggered.length > 0) {
        setNotifications(guest.notifications);
        handleTriggeredNotificationFeedback(evaluated.newlyTriggered[0]);
      } else {
        showToast(
          `Price alert set for ${payload.symbol} at ${formatCurrency(payload.targetPrice, alertCurrency)}`,
          4000
        );
      }
      return;
    }

    const res = await api.createAlert({
      ...payload,
      currency: alertCurrency,
    });
    setAlerts(res.alerts);
    if (res.triggeredNotification) {
      handleTriggeredNotificationFeedback(res.triggeredNotification);
    } else {
      showToast(
        `Price alert set for ${payload.symbol} at ${formatCurrency(payload.targetPrice, alertCurrency)}`,
        4000
      );
    }
  }

  async function handleToggleAlert(id: string, isActive: boolean): Promise<void> {
    if (!profile.isAuthenticated) {
      const next = alerts.map((a) => (a.id === id ? { ...a, isActive } : a));
      const evaluated = isActive
        ? evaluateGuestAlerts({
            alerts: next,
            coins: [...coins, ...extraCoins],
            usdPrices,
            displayCurrency: currency,
            manualCheck: true,
          })
        : { alerts: next, newlyTriggered: [] };
      setAlerts(evaluated.alerts);
      const guest = syncGuest((g) => ({
        ...g,
        alerts: evaluated.alerts,
        notifications: [...evaluated.newlyTriggered, ...g.notifications].slice(0, 40),
      }));
      if (evaluated.newlyTriggered.length > 0) {
        setNotifications(guest.notifications);
        handleTriggeredNotificationFeedback(evaluated.newlyTriggered[0]);
      }
      return;
    }
    try {
      const res = await api.toggleAlert(id, isActive);
      setAlerts(res.alerts);
      if (res.triggeredNotification) {
        handleTriggeredNotificationFeedback(res.triggeredNotification);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update alert.', 4000);
    }
  }

  async function handleUpdateAlertPrice(id: string, targetPrice: number): Promise<void> {
    if (!profile.isAuthenticated) {
      const next = alerts.map((a) => (a.id === id ? { ...a, targetPrice } : a));
      const evaluated = evaluateGuestAlerts({
        alerts: next,
        coins: [...coins, ...extraCoins],
        usdPrices,
        displayCurrency: currency,
        manualCheck: true,
      });
      setAlerts(evaluated.alerts);
      const guest = syncGuest((g) => ({
        ...g,
        alerts: evaluated.alerts,
        notifications: [...evaluated.newlyTriggered, ...g.notifications].slice(0, 40),
      }));
      if (evaluated.newlyTriggered.length > 0) {
        setNotifications(guest.notifications);
        handleTriggeredNotificationFeedback(evaluated.newlyTriggered[0]);
      }
      return;
    }
    const res = await api.updateAlert(id, { targetPrice });
    setAlerts(res.alerts);
    if (res.triggeredNotification) {
      handleTriggeredNotificationFeedback(res.triggeredNotification);
    }
  }

  async function handleDeleteAlert(id: string): Promise<void> {
    if (!profile.isAuthenticated) {
      const next = alerts.filter((a) => a.id !== id);
      setAlerts(next);
      syncGuest((g) => ({ ...g, alerts: next }));
      return;
    }
    try {
      const res = await api.deleteAlert(id);
      setAlerts(res.alerts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete alert.', 4000);
    }
  }

  async function handleEvaluateAlertsNow(): Promise<void> {
    if (!profile.isAuthenticated) {
      const evaluated = evaluateGuestAlerts({
        alerts,
        coins: [...coins, ...extraCoins],
        usdPrices,
        displayCurrency: currency,
        manualCheck: true,
      });
      setAlerts(evaluated.alerts);
      const guest = syncGuest((g) => ({
        ...g,
        alerts: evaluated.alerts,
        notifications: [...evaluated.newlyTriggered, ...g.notifications].slice(0, 40),
      }));
      setNotifications(guest.notifications);
      if (evaluated.newlyTriggered.length > 0) {
        evaluated.newlyTriggered.forEach((n) => handleTriggeredNotificationFeedback(n));
      } else {
        showToast('All active alerts checked against live prices.', 3000);
      }
      return;
    }

    try {
      const res = await api.evaluateAlertsNow();
      setAlerts(res.alerts);
      setNotifications(res.notifications);
      if (res.newlyTriggered.length > 0) {
        if (profile.notificationsEnabled) {
          const latest = res.newlyTriggered[0];
          showToast(latest.message, 6000);
          showBrowserNotification('CryptoPulse Price Alert', latest.message);
        }
        if (profile.soundEnabled) {
          playAlertChime();
        }
      } else {
        showToast('All active alerts checked against live prices.', 3000);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to check live alerts.', 4000);
    }
  }

  async function handleMarkNotificationsRead(): Promise<void> {
    if (!profile.isAuthenticated) {
      const next = notifications.map((n) => ({ ...n, isRead: true }));
      setNotifications(next);
      syncGuest((g) => ({ ...g, notifications: next }));
      return;
    }
    try {
      const res = await api.markNotificationsRead();
      setNotifications(res.notifications);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to mark notifications read.', 3500);
    }
  }

  async function handleDeleteNotification(id: string): Promise<void> {
    if (!profile.isAuthenticated) {
      const next = notifications.filter((n) => n.id !== id);
      setNotifications(next);
      syncGuest((g) => ({ ...g, notifications: next }));
      return;
    }
    try {
      const res = await api.deleteNotification(id);
      setNotifications(res.notifications);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete notification.', 3500);
    }
  }

  async function handleClearNotifications(): Promise<void> {
    if (!profile.isAuthenticated) {
      setNotifications([]);
      syncGuest((g) => ({ ...g, notifications: [] }));
      return;
    }
    try {
      const res = await api.clearNotifications();
      setNotifications(res.notifications);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to clear notifications.', 3500);
    }
  }

  async function handleAddPortfolioAsset(payload: {
    coinId: string;
    symbol: string;
    name: string;
    quantity: number;
    averageBuyPrice: number;
  }): Promise<void> {
    if (!profile.isAuthenticated) {
      const existing = portfolioAssets.find((a) => a.coinId === payload.coinId);
      const nextAssets = existing
        ? portfolioAssets.map((a) => {
            if (a.coinId !== payload.coinId) return a;
            const totalQty = a.quantity + payload.quantity;
            const weightedAvg =
              totalQty > 0
                ? (a.quantity * a.averageBuyPrice + payload.quantity * payload.averageBuyPrice) /
                  totalQty
                : payload.averageBuyPrice;
            return { ...a, quantity: totalQty, averageBuyPrice: weightedAvg };
          })
        : [
            {
              id: `gpf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              coinId: payload.coinId,
              symbol: payload.symbol.toUpperCase(),
              name: payload.name,
              quantity: payload.quantity,
              averageBuyPrice: payload.averageBuyPrice,
              addedAt: new Date().toISOString(),
            },
            ...portfolioAssets,
          ];
      const newActivityItem: PortfolioActivity = {
        id: `gact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'BUY',
        coinId: payload.coinId,
        symbol: payload.symbol.toUpperCase(),
        amount: payload.quantity,
        priceUsd: payload.averageBuyPrice,
        timestamp: new Date().toISOString(),
      };
      const nextActivity: PortfolioActivity[] = [newActivityItem, ...portfolioActivity].slice(0, 40);
      setPortfolioAssets(nextAssets);
      setPortfolioActivity(nextActivity);
      syncGuest((g) => ({ ...g, portfolioAssets: nextAssets, portfolioActivity: nextActivity }));
      showToast(`Added ${payload.quantity} ${payload.symbol.toUpperCase()} to session portfolio.`, 3000);
      return;
    }

    const res = await api.addPortfolioAsset(payload);
    setPortfolioAssets(res.assets);
    setPortfolioActivity(res.activity);
  }

  async function handleSellPortfolioAsset(payload: {
    coinId: string;
    quantity: number;
    sellPriceUsd: number;
  }): Promise<void> {
    if (!profile.isAuthenticated) {
      const existing = portfolioAssets.find((a) => a.coinId === payload.coinId);
      if (!existing) throw new Error('Asset not found in portfolio.');
      if (payload.quantity > existing.quantity + 1e-9) {
        throw new Error(`Cannot sell more than ${existing.quantity} ${existing.symbol}.`);
      }
      const remaining = existing.quantity - payload.quantity;
      const nextAssets =
        remaining <= 1e-9
          ? portfolioAssets.filter((a) => a.coinId !== payload.coinId)
          : portfolioAssets.map((a) =>
              a.coinId === payload.coinId ? { ...a, quantity: remaining } : a
            );
      const nextActivity: PortfolioActivity[] = [
        {
          id: `gact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'SELL' as const,
          coinId: payload.coinId,
          symbol: existing.symbol,
          amount: payload.quantity,
          priceUsd: payload.sellPriceUsd,
          timestamp: new Date().toISOString(),
        },
        ...portfolioActivity,
      ].slice(0, 40);
      setPortfolioAssets(nextAssets);
      setPortfolioActivity(nextActivity);
      syncGuest((g) => ({ ...g, portfolioAssets: nextAssets, portfolioActivity: nextActivity }));
      showToast(`Recorded sell of ${payload.quantity} ${existing.symbol}.`, 3000);
      return;
    }

    const res = await api.sellPortfolioAsset(payload);
    setPortfolioAssets(res.assets);
    setPortfolioActivity(res.activity);
  }

  async function handleDeletePortfolioAsset(id: string): Promise<void> {
    if (!profile.isAuthenticated) {
      const nextAssets = portfolioAssets.filter((a) => a.id !== id);
      setPortfolioAssets(nextAssets);
      syncGuest((g) => ({ ...g, portfolioAssets: nextAssets }));
      return;
    }
    try {
      const res = await api.deletePortfolioAsset(id);
      setPortfolioAssets(res.assets);
      setPortfolioActivity(res.activity);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove asset.', 4000);
    }
  }

  async function handleConnectWallet(payload: {
    address: string;
    label: string;
    provider: 'Phantom' | 'Solflare' | 'Backpack' | 'WatchOnly';
  }): Promise<void> {
    if (!profile.isAuthenticated) {
      // Allow live visitor wallet inspection in session without requiring sign-in first
      await api.getSolanaWalletPortfolio(payload.address);
      const sessionWallet: SolanaWalletRecord = {
        id: `session-${payload.address.slice(0, 8)}`,
        label: payload.label,
        address: payload.address,
        provider: payload.provider,
        network: 'mainnet-beta',
        connectedAt: new Date().toISOString(),
      };
      const nextWallets = [
        sessionWallet,
        ...wallets.filter((w) => w.address !== payload.address),
      ];
      setWallets(nextWallets);
      syncGuest((g) => ({ ...g, wallets: nextWallets }));
      setActiveTab('solana');
      showToast('Wallet connected in live session. Sign in anytime to sync permanently.', 4500);
      return;
    }
    const res = await api.connectWallet(payload);
    setWallets(Array.isArray(res.wallets) ? res.wallets : []);
    setActiveTab('solana');
  }

  async function handleRenameWallet(id: string, label: string): Promise<void> {
    if (!profile.isAuthenticated) {
      const nextWallets = wallets.map((w) => (w.id === id ? { ...w, label } : w));
      setWallets(nextWallets);
      syncGuest((g) => ({ ...g, wallets: nextWallets }));
      return;
    }
    const res = await api.renameWallet(id, label);
    setWallets(Array.isArray(res.wallets) ? res.wallets : []);
  }

  async function handleRemoveWallet(id: string): Promise<void> {
    if (!profile.isAuthenticated) {
      const nextWallets = wallets.filter((w) => w.id !== id);
      setWallets(nextWallets);
      syncGuest((g) => ({ ...g, wallets: nextWallets }));
      return;
    }
    const res = await api.removeWallet(id);
    setWallets(Array.isArray(res.wallets) ? res.wallets : []);
  }

  async function handleSaveProfile(updates: Partial<UserProfile>): Promise<void> {
    if (!profile.isAuthenticated) {
      const guest = syncGuest((g) => ({
        ...g,
        preferences: {
          ...g.preferences,
          ...(updates.firstName !== undefined ? { firstName: updates.firstName } : {}),
          ...(updates.lastName !== undefined ? { lastName: updates.lastName } : {}),
          ...(updates.phone !== undefined ? { phone: updates.phone } : {}),
          ...(updates.defaultCurrency !== undefined
            ? { defaultCurrency: updates.defaultCurrency }
            : {}),
          ...(updates.defaultLanguage !== undefined
            ? { defaultLanguage: updates.defaultLanguage }
            : {}),
          ...(updates.xHandle !== undefined ? { xHandle: updates.xHandle } : {}),
          ...(updates.githubUrl !== undefined ? { githubUrl: updates.githubUrl } : {}),
          ...(updates.superteamUrl !== undefined ? { superteamUrl: updates.superteamUrl } : {}),
          ...(updates.bio !== undefined ? { bio: updates.bio } : {}),
          ...(updates.notificationsEnabled !== undefined
            ? { notificationsEnabled: updates.notificationsEnabled }
            : {}),
          ...(updates.soundEnabled !== undefined ? { soundEnabled: updates.soundEnabled } : {}),
        },
      }));
      setProfile(buildGuestProfile(guest.preferences));
      if (updates.defaultCurrency) {
        setCurrency(updates.defaultCurrency);
      }
      return;
    }
    const res = await api.updateProfile(updates);
    setProfile(res.profile);
    if (updates.defaultCurrency) {
      setCurrency(updates.defaultCurrency);
    }
  }

  async function handleSignOut(): Promise<void> {
    try {
      await signOut(auth);
      await api.logout();
    } catch {
      // Proceed with local sign-out even if server request fails
    }
    setAuthToken(null);
    setAdminToken(null);
    setAccountMenuOpen(false);
    setNotifOpen(false);
    setSearchFocused(false);
    setAuthModalOpen(false);
    setSolanaModalOpen(false);
    setAlertModalCoin(null);
    setPendingAction(null);
    setToastMessage(null);
    const guest = loadGuestWorkspace();
    setWatchlist(guest.watchlist);
    setAlerts(guest.alerts);
    setNotifications(guest.notifications);
    setPortfolioAssets(guest.portfolioAssets);
    setPortfolioActivity(guest.portfolioActivity);
    setWallets(guest.wallets);
    setProfile(buildGuestProfile(guest.preferences));
    setCurrency(guest.preferences.defaultCurrency || 'usd');
    setAuthKey('guest');
    setActiveTab('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const allKnownCoins = useMemo(() => {
    const map = new Map<string, MarketCoin>();
    coins.forEach((c) => map.set(c.id, c));
    extraCoins.forEach((c) => {
      if (!map.has(c.id)) map.set(c.id, c);
    });
    return Array.from(map.values());
  }, [coins, extraCoins]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return allKnownCoins.slice(0, 5).map((c) => ({
        id: c.id,
        name: c.name,
        symbol: c.symbol,
        image: c.image,
        rank: c.market_cap_rank,
        price: c.current_price as number | null,
        pct24: c.price_change_percentage_24h as number | null,
      }));
    }
    const local = allKnownCoins
      .filter(
        (c) =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.symbol || '').toLowerCase().includes(q)
      )
      .slice(0, 6)
      .map((c) => ({
        id: c.id,
        name: c.name,
        symbol: c.symbol,
        image: c.image,
        rank: c.market_cap_rank,
        price: c.current_price as number | null,
        pct24: c.price_change_percentage_24h as number | null,
      }));

    const seen = new Set(local.map((c) => c.id));
    const extras = remoteSearchCoins
      .filter((r) => !seen.has(r.id))
      .slice(0, Math.max(0, 6 - local.length))
      .map((r) => ({
        id: r.id,
        name: r.name,
        symbol: r.symbol,
        image: r.thumb,
        rank: r.market_cap_rank,
        price: null,
        pct24: null,
      }));

    return [...local, ...extras];
  }, [allKnownCoins, remoteSearchCoins, searchQuery]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const watchedCoins = useMemo(
    () => allKnownCoins.filter((c) => watchlist.includes(c.id)).slice(0, 4),
    [allKnownCoins, watchlist]
  );

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
      <ClickFeedbackOverlay />
      <AnimatePresence mode="wait">
        {appMode === 'showcase' ? (
          <motion.div
            key="showcase-mode"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_SETTLE }}
          >
            <ShowcaseView
              coins={coins}
              globalData={globalData}
              currency={currency}
              solanaSlot={solanaSlot}
              priceFlashes={priceFlashes}
              theme={theme}
              initialSection={showcaseSection}
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              onEnterTerminal={enterTerminal}
              onInspectSolanaToken={(queryOrMint) => {
                setInspectedTokenQuery(queryOrMint);
                enterTerminal('analytics');
              }}
              onSectionChange={(next) => {
                setShowcaseSection(next);
                window.history.replaceState(null, '', next === 'admin' ? '#admin' : '#vitrine');
              }}
              onOpenPresentation={() => setPresentationOpen(true)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="terminal-mode"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_SETTLE }}
            className="min-h-screen bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-[#F3F5F9] flex"
          >
            {/* Left Sidebar Navigation */}
            <aside
              className={`hidden md:flex md:sticky top-0 left-0 z-40 h-screen shrink-0 bg-white dark:bg-[#0D1119] border-r border-slate-200 dark:border-slate-800/80 flex-col transition-[width] duration-200 ease-out ${
                sidebarCollapsed ? 'w-[76px]' : 'w-[260px]'
              }`}
            >
              {/* Sidebar Brand Header */}
              <div className="h-16 shrink-0 px-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    if (sidebarCollapsed) {
                      setSidebarCollapsed(false);
                    } else {
                      setActiveTab('dashboard');
                    }
                  }}
                  title={sidebarCollapsed ? 'Expand CryptoPulse Sidebar' : 'CryptoPulse Dashboard'}
                  className={`flex items-center gap-2.5 text-left group ${
                    sidebarCollapsed ? 'mx-auto' : ''
                  }`}
                >
                  <span className="w-8 h-8 rounded-xl bg-gradient-to-b from-blue-500 to-blue-600 border border-blue-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] flex items-center justify-center text-white shrink-0 transition-transform duration-150 group-hover:scale-105">
                    <Activity className="w-4 h-4" />
                  </span>
                  {!sidebarCollapsed && (
                    <div className="min-w-0">
                      <div className="text-sm font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap leading-tight">
                        CRYPTOPULSE
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        Solana & Market Terminal
                      </div>
                    </div>
                  )}
                </button>

                {!sidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed(true)}
                    aria-label="Collapse sidebar"
                    title="Collapse sidebar"
                    className="inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Scrollable Navigation + Live Watchlist */}
              <div className="flex-1 overflow-y-auto px-3 pt-2 pb-4 space-y-5">
                <nav aria-label="Primary Workspace Navigation" className="space-y-4">
                  {NAV_GROUPS.map((group, groupIdx) => {
                    const items = NAV_ITEMS.filter((i) => i.group === group);
                    return (
                      <div
                        key={group}
                        className={`space-y-1 ${
                          sidebarCollapsed && groupIdx > 0
                            ? 'pt-3 border-t border-slate-200/70 dark:border-slate-800/70'
                            : ''
                        }`}
                      >
                        {!sidebarCollapsed && (
                          <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                            {group}
                          </div>
                        )}
                        {items.map((item) => {
                          const Icon = item.icon;
                          const isActive = activeTab === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-current={isActive ? 'page' : undefined}
                              title={sidebarCollapsed ? item.label : undefined}
                              onClick={() => {
                                setActiveTab(item.id);
                              }}
                              className={`group relative w-full min-h-[40px] flex items-center ${
                                sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                              } py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap rounded-xl ${
                                isActive
                                  ? 'text-slate-900 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-[#141A26] hover:text-slate-900 dark:hover:text-slate-100'
                              }`}
                            >
                              {isActive && (
                                <motion.span
                                  layoutId="sidebarActivePill"
                                  transition={{ duration: 0.18, ease: EASE_SETTLE }}
                                  className="absolute inset-0 rounded-xl bg-slate-100 dark:bg-[#171E2E] border border-slate-200/90 dark:border-slate-700/70 shadow-xs"
                                />
                              )}
                              <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-7 h-7 flex items-center justify-center shrink-0 transition-colors ${
                                    isActive
                                      ? 'rounded-lg bg-blue-600 text-white shadow-[0_2px_8px_rgba(37,99,235,0.45)]'
                                      : 'rounded-lg text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white'
                                  }`}
                                >
                                  <Icon className="w-4 h-4" />
                                </span>
                                {!sidebarCollapsed && (
                                  <span className="truncate">{item.label}</span>
                                )}
                              </span>

                              {!sidebarCollapsed && item.id === 'watchlist' && unreadCount > 0 && (
                                <span className="relative z-10 font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md bg-rose-500 text-white">
                                  {unreadCount}
                                </span>
                              )}

                              {!sidebarCollapsed &&
                                item.id === 'watchlist' &&
                                unreadCount === 0 &&
                                watchlist.length > 0 && (
                                  <span className="relative z-10 font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500 pr-1">
                                    {watchlist.length}
                                  </span>
                                )}

                              {!sidebarCollapsed && item.id === 'solana' && wallets.length > 0 && (
                                <span className="relative z-10 font-mono text-[11px] tabular-nums text-emerald-500 pr-1">
                                  {wallets.length}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </nav>

                {/* Live Watchlist Quick-Jump Section */}
                {!sidebarCollapsed && (
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => setSidebarWatchlistOpen((v) => !v)}
                      className="w-full px-2.5 pb-2 flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                    >
                      <span className="flex items-center gap-1.5">
                        <span>Watchlist</span>
                        <span className="font-mono tabular-nums text-slate-400/80">
                          {watchlist.length}
                        </span>
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-150 ${
                          sidebarWatchlistOpen ? 'rotate-0' : '-rotate-90'
                        }`}
                      />
                    </button>

                    {sidebarWatchlistOpen && (
                      <div className="space-y-1">
                        {watchedCoins.length > 0 ? (
                          watchedCoins.map((coin) => {
                            const pct = coin.price_change_percentage_24h ?? 0;
                            const isUp = pct >= 0;
                            return (
                              <button
                                key={coin.id}
                                type="button"
                                onClick={() => {
                                  handleSelectCoin(coin.id);
                                }}
                                className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#141A26] flex items-center justify-between gap-2 text-left transition-colors"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <CoinLogo
                                    src={coin.image}
                                    symbol={coin.symbol}
                                    name={coin.name}
                                    size="sm"
                                  />
                                  <span className="text-xs font-mono font-semibold uppercase text-slate-800 dark:text-slate-200 truncate">
                                    {coin.symbol}
                                  </span>
                                </div>
                                <div className="text-right font-mono tabular-nums shrink-0">
                                  <div className="text-[11px] text-slate-900 dark:text-slate-200">
                                    {formatCurrency(coin.current_price, currency)}
                                  </div>
                                  <div
                                    className={`text-[10px] ${
                                      isUp ? 'text-emerald-500' : 'text-rose-500'
                                    }`}
                                  >
                                    {isUp ? '+' : ''}
                                    {pct.toFixed(2)}%
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('markets');
                            }}
                            className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#141A26] transition-colors"
                          >
                            Star coins in Markets to pin here
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Bottom Solana Dock */}
              <div className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2 bg-white/80 dark:bg-[#0D1119]/95">
                {sidebarCollapsed ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setSolanaModalOpen(true)}
                      title="Connect Solana Wallet"
                      aria-label="Connect Solana Wallet"
                      className="btn-primary w-full h-10 rounded-xl"
                    >
                      <Wallet className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openShowcase('home')}
                      title="Showcase"
                      aria-label="Showcase"
                      className="w-full h-9 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#141A26] transition-colors"
                    >
                      <Globe className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <div className="px-1 py-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Solana Wallet
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Mainnet
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1 truncate">
                      {wallets[0] ? shortenAddress(wallets[0].address, 6, 4) : 'No wallet connected'}
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSolanaModalOpen(true)}
                        className="btn-primary flex-1 py-1.5 px-3 text-xs rounded-lg whitespace-nowrap shrink-0"
                      >
                        {wallets[0] ? 'Add Wallet' : 'Connect'}
                      </button>
                      {wallets[0] && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('solana');
                          }}
                          className="btn-secondary py-1.5 px-2.5 text-xs rounded-lg whitespace-nowrap shrink-0"
                        >
                          View
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPresentationOpen(true)}
                        aria-label="3-Min Video Guide"
                        title="3-Min Video Guide"
                        className="btn-secondary h-8 w-8 p-0 rounded-lg shrink-0"
                      >
                        <Film className="w-3.5 h-3.5 text-blue-500" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openShowcase('home')}
                        aria-label="Showcase"
                        title="Showcase"
                        className="btn-secondary h-8 w-8 p-0 rounded-lg shrink-0"
                      >
                        <Globe className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </aside>

            {/* Main Content Area */}
            <div className="flex-1 min-w-0 flex flex-col">
              {/* Executive Top Bar */}
              <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/95 dark:bg-[#0B0E14]/92 backdrop-blur-xl border-b border-slate-200/90 dark:border-slate-800/80 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  {/* Desktop Expand Button (shown only when sidebar is collapsed) */}
                  {sidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => setSidebarCollapsed(false)}
                      aria-label="Expand sidebar"
                      title="Expand sidebar"
                      className="btn-secondary hidden md:inline-flex h-10 w-10 p-0 rounded-xl"
                    >
                      <PanelLeftOpen className="w-4 h-4" />
                    </button>
                  )}

                  {/* Contextual Breadcrumb */}
                  <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 pr-1">
                    <span>CryptoPulse</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">/</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {NAV_ITEMS.find((i) => i.id === activeTab)?.label}
                    </span>
                  </div>

                  {/* Command Search Bar (Cmd+K / '/') */}
                  <div ref={searchContainerRef} className="relative w-full max-w-sm">
                    <div className="group relative h-8 flex items-center bg-transparent">
                      <Search
                        className={`w-3.5 h-3.5 ml-1 shrink-0 pointer-events-none transition-colors duration-150 ${
                          searchFocused
                            ? 'text-blue-500'
                            : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                        }`}
                      />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        aria-label="Search cryptocurrency assets"
                        onFocus={() => {
                          setSearchFocused(true);
                          setSearchActiveIndex(0);
                        }}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setSearchActiveIndex(0);
                          setSearchFocused(true);
                        }}
                        onKeyDown={(e) => {
                          if (!searchMatches.length) return;
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setSearchActiveIndex((prev) => (prev + 1) % searchMatches.length);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setSearchActiveIndex(
                              (prev) => (prev - 1 + searchMatches.length) % searchMatches.length
                            );
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            const chosen = searchMatches[searchActiveIndex] ?? searchMatches[0];
                            if (chosen) {
                              handleSelectCoin(chosen.id);
                              searchInputRef.current?.blur();
                            }
                          }
                        }}
                        placeholder="Search assets, symbols..."
                        className="w-full h-full px-2 bg-transparent text-xs font-normal text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                      />

                      {searchQuery ? (
                        <div className="pr-1 flex items-center shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setSearchActiveIndex(0);
                              searchInputRef.current?.focus();
                            }}
                            aria-label="Clear search"
                            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : null}
                    </div>

                    <AnimatePresence>
                      {searchFocused && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.99 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.99 }}
                          transition={{ duration: 0.14, ease: EASE_SETTLE }}
                          className="absolute left-0 right-0 mt-2 rounded-xl bg-white dark:bg-[#141A26] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-50"
                        >
                          <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500">
                            <span>
                              {searchQuery.trim() ? 'Matching Assets' : 'Top Market Cap Assets'}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums">
                              ↑↓ navigate · ↵ open
                            </span>
                          </div>

                          {searchMatches.length === 0 ? (
                            <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                              No assets match &ldquo;{searchQuery.trim()}&rdquo;
                            </div>
                          ) : (
                            <div className="py-1">
                              {searchMatches.map((coin, idx) => {
                                const pct = coin.pct24 ?? 0;
                                const isUp = pct >= 0;
                                const isHighlighted = idx === searchActiveIndex;
                                return (
                                  <button
                                    key={coin.id}
                                    type="button"
                                    onMouseEnter={() => setSearchActiveIndex(idx)}
                                    onClick={() => handleSelectCoin(coin.id)}
                                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                                      isHighlighted
                                        ? 'bg-slate-100 dark:bg-[#1C2434]'
                                        : 'hover:bg-slate-50 dark:hover:bg-[#18202F]'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <span className="w-6 text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                                        {coin.rank ? `#${coin.rank}` : '—'}
                                      </span>
                                      <CoinLogo
                                        src={coin.image}
                                        symbol={coin.symbol}
                                        name={coin.name}
                                        size="sm"
                                      />
                                      <div className="flex items-baseline gap-1.5 min-w-0">
                                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                          {coin.name}
                                        </span>
                                        <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400 shrink-0">
                                          {coin.symbol}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                                      {coin.pct24 !== null ? (
                                        <span
                                          className={`text-[11px] ${
                                            isUp ? 'text-emerald-500' : 'text-rose-500'
                                          }`}
                                        >
                                          {isUp ? '+' : ''}
                                          {pct.toFixed(2)}%
                                        </span>
                                      ) : null}
                                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 min-w-[72px] text-right">
                                        {coin.price !== null
                                          ? formatCurrency(coin.price, currency)
                                          : 'Analyze →'}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* Right Controls */}
                <div className="flex items-center gap-2 shrink-0">
                  {/* Pro Borderless Currency Switcher (USD / EUR / BTC) */}
                  <div
                    role="radiogroup"
                    aria-label="Display currency"
                    className="hidden sm:inline-flex items-center gap-1 h-8"
                  >
                    {CURRENCY_OPTIONS.map((opt) => {
                      const active = currency === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setCurrency(opt.code)}
                          className={`relative h-7 px-2 inline-flex items-center gap-1 text-[11px] font-mono font-normal tracking-tight transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 rounded-md ${
                            active
                              ? 'text-slate-900 dark:text-white font-medium'
                              : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`text-[11px] transition-colors ${
                              active
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {opt.symbol}
                          </span>
                          <span>{opt.label}</span>
                          {active && (
                            <motion.span
                              layoutId="topbarCurrencyUnderline"
                              transition={{ duration: 0.18, ease: EASE_SETTLE }}
                              className="absolute bottom-0 inset-x-1.5 h-[1.5px] rounded-full bg-blue-600 dark:bg-blue-400"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Compact Mobile Currency Cycle Button */}
                  <button
                    type="button"
                    onClick={() => {
                      const order: CurrencyCode[] = ['usd', 'eur', 'btc'];
                      const next = order[(order.indexOf(currency) + 1) % order.length];
                      setCurrency(next);
                    }}
                    aria-label="Switch display currency"
                    className="sm:hidden h-8 px-1.5 text-xs font-mono font-medium uppercase text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    {CURRENCY_OPTIONS.find((o) => o.code === currency)?.symbol}{' '}
                    {(currency || 'usd').toUpperCase()}
                  </button>

                  {/* Real WebSocket Streaming Status + Animated 3-Dot Sync Indicator */}
                  <div className="hidden lg:flex items-center gap-1.5 h-10 px-2.5 rounded-xl text-xs text-slate-500 dark:text-slate-400">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        wsStatus === 'live'
                          ? 'bg-emerald-500'
                          : wsStatus === 'connecting'
                            ? 'bg-amber-400'
                            : 'bg-rose-500'
                      }`}
                    />
                    <span className="whitespace-nowrap font-medium">
                      {marketLoading
                        ? 'Syncing'
                        : wsStatus === 'live'
                          ? 'WS Live'
                          : wsStatus === 'connecting'
                            ? 'Connecting'
                            : 'Reconnecting'}
                    </span>
                    {(marketLoading || wsStatus === 'connecting') && (
                      <AnimatedThreeDots
                        variant="wave"
                        size="sm"
                        dotClassName="bg-blue-500 dark:bg-blue-400"
                      />
                    )}
                  </div>

                  <span
                    aria-hidden="true"
                    className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-800/90 mx-0.5"
                  />

                  {/* Animated Three-Dot Quick Actions Menu */}
                  <ThreeDotActionMenu
                    size="md"
                    ariaLabel="Workspace quick actions"
                    items={[
                      {
                        label: 'Refresh Live Markets',
                        icon: <RefreshCw className="w-3.5 h-3.5" />,
                        onClick: () => {
                          void loadMarkets();
                        },
                        tone: 'accent',
                      },
                      {
                        label: 'Connect Solana Wallet',
                        icon: <Wallet className="w-3.5 h-3.5 text-emerald-500" />,
                        onClick: () => setSolanaModalOpen(true),
                      },
                      {
                        label: 'AI Market Reports',
                        icon: <FileText className="w-3.5 h-3.5 text-blue-500" />,
                        onClick: () => setActiveTab('reports'),
                      },
                      {
                        label: 'My Watchlist',
                        icon: <Star className="w-3.5 h-3.5 text-amber-500" />,
                        onClick: () => setActiveTab('watchlist'),
                      },
                      {
                        label: '3-Min Video Guide',
                        icon: <Film className="w-3.5 h-3.5 text-blue-500" />,
                        onClick: () => setPresentationOpen(true),
                      },
                      {
                        label: 'Site Vitrine',
                        icon: <Globe className="w-3.5 h-3.5 text-slate-500" />,
                        onClick: () => openShowcase('home'),
                      },
                      ...(profile.isAuthenticated
                        ? [
                            {
                              label: 'Sign Out',
                              icon: <LogOut className="w-3.5 h-3.5 text-rose-500" />,
                              onClick: () => {
                                void handleSignOut();
                              },
                            },
                          ]
                        : []),
                    ]}
                  />

                  <button
                    type="button"
                    onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                    aria-label="Toggle theme"
                    className="h-10 w-10 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#151B27] active:scale-[0.95] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
                  >
                    {theme === 'dark' ? (
                      <Sun className="w-4 h-4" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                  </button>

                  {/* Notifications Bell */}
                  <div ref={notifRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setNotifOpen((v) => !v)}
                      aria-label="Notifications"
                      className="relative h-10 w-10 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#151B27] active:scale-[0.95] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
                    >
                      <Bell className="w-4 h-4" />
                      {unreadCount > 0 && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-mono flex items-center justify-center">
                          {unreadCount}
                        </span>
                      )}
                    </button>

                    <AnimatePresence>
                      {notifOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.98 }}
                          transition={{ duration: 0.16, ease: EASE_SETTLE }}
                          className="absolute right-0 mt-2 w-80 rounded-xl bg-white dark:bg-[#151B27] border border-slate-200 dark:border-slate-800 shadow-2xl p-4 z-50"
                        >
                          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">
                              Price Alert Notifications
                            </span>
                            <div className="flex items-center gap-2.5">
                              {unreadCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => void handleMarkNotificationsRead()}
                                  className="text-[11px] font-medium text-blue-500 hover:text-blue-400"
                                >
                                  Mark read
                                </button>
                              )}
                              {notifications.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => void handleClearNotifications()}
                                  className="text-[11px] font-medium text-slate-400 hover:text-rose-500"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          </div>
                          {notifications.length === 0 ? (
                            <p className="py-6 text-center text-xs text-slate-500">
                              No triggered alerts yet.
                            </p>
                          ) : (
                            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                              {notifications.slice(0, 8).map((n) => (
                                <div
                                  key={n.id}
                                  className="py-2.5 flex items-start justify-between gap-2 text-xs group"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectCoin(n.coinId);
                                      setNotifOpen(false);
                                    }}
                                    className="text-left flex-1 min-w-0"
                                  >
                                    <div
                                      className={`${
                                        n.isRead
                                          ? 'text-slate-600 dark:text-slate-400'
                                          : 'font-medium text-slate-900 dark:text-white'
                                      } group-hover:text-blue-500 transition-colors`}
                                    >
                                      {n.message}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      {formatRelativeTime(n.createdAt)}
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Delete notification"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleDeleteNotification(n.id);
                                    }}
                                    className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 shrink-0 transition-colors"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Executive Auth / Account Menu */}
                  {profile.isAuthenticated ? (
                    <div ref={accountMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setAccountMenuOpen((v) => !v)}
                        className="btn-secondary h-10 pl-2 pr-3 rounded-xl"
                      >
                        {sanitizeMediaUrl(profile.avatarUrl) ? (
                          <img
                            src={sanitizeMediaUrl(profile.avatarUrl)}
                            alt={profile.firstName}
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded-lg object-cover"
                          />
                        ) : (
                          <span className="w-6 h-6 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-[11px] font-bold text-blue-500">
                            {(profile.firstName?.[0] || profile.email?.[0] || 'U').toUpperCase()}
                          </span>
                        )}
                        <span className="hidden sm:inline text-xs font-semibold text-slate-900 dark:text-white">
                          {profile.firstName}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      </button>

                      <AnimatePresence>
                        {accountMenuOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: 6, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.98 }}
                            transition={{ duration: 0.16, ease: EASE_SETTLE }}
                            className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-[#151B27] border border-slate-200 dark:border-slate-800 shadow-2xl p-1.5 z-50"
                          >
                            <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {profile.firstName} {profile.lastName}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {profile.email}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab('settings');
                                setAccountMenuOpen(false);
                              }}
                              className="w-full mt-1 px-3 py-2 text-xs text-left rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-2"
                            >
                              <Settings className="w-3.5 h-3.5" />
                              <span>Account Settings</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab('solana');
                                setAccountMenuOpen(false);
                              }}
                              className="w-full px-3 py-2 text-xs text-left rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-2"
                            >
                              <Wallet className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Solana Wallets</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAccountMenuOpen(false);
                                handleSignOut();
                              }}
                              className="w-full px-3 py-2 text-xs text-left rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center gap-2"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>Sign Out</span>
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="btn-primary h-10 px-4 text-xs rounded-xl"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In</span>
                    </button>
                  )}
                </div>
              </header>

              {/* Active View Viewport with Smooth Motion Transitions */}
              <main className="flex-1 p-4 pb-20 sm:p-6 md:pb-6 max-w-[1440px] w-full mx-auto">
                {marketError && (
                  <div className="mb-5 rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      Live market feed interrupted: {marketError}
                    </span>
                    <button
                      type="button"
                      onClick={() => void loadMarkets(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 font-medium whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry Feed
                    </button>
                  </div>
                )}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 10, scale: 0.996 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.996 }}
                    transition={{ duration: 0.2, ease: EASE_SETTLE }}
                  >
                    {activeTab === 'dashboard' && (
                      <DashboardView
                        coins={coins}
                        trending={trending}
                        globalData={globalData}
                        watchlist={watchlist}
                        currency={currency}
                        priceFlashes={priceFlashes}
                        loading={marketLoading}
                        defaultLanguage={profile.defaultLanguage}
                        onToggleWatchlist={handleToggleWatchlist}
                        onSelectCoin={handleSelectCoin}
                        onOpenAlertModal={handleRequestAlertModal}
                        onNavigateMarkets={() => setActiveTab('markets')}
                        onNavigateAnalytics={() => setActiveTab('analytics')}
                        onNavigateInsights={() => setActiveTab('insights')}
                        onNavigateReports={() => setActiveTab('reports')}
                        onInspectSolanaToken={(queryOrMint) => {
                          setInspectedTokenQuery(queryOrMint);
                          setActiveTab('analytics');
                        }}
                      />
                    )}

                    {activeTab === 'markets' && (
                      <MarketsView
                        coins={coins}
                        watchlist={watchlist}
                        currency={currency}
                        category={category}
                        loading={marketLoading}
                        priceFlashes={priceFlashes}
                        onChangeCategory={setCategory}
                        onChangeCurrency={setCurrency}
                        onToggleWatchlist={handleToggleWatchlist}
                        onSelectCoin={handleSelectCoin}
                        onOpenAlertModal={handleRequestAlertModal}
                      />
                    )}

                    {activeTab === 'analytics' && (
                      <AnalyticsView
                        coins={allKnownCoins}
                        selectedCoinId={selectedCoinId}
                        inspectedTokenQuery={inspectedTokenQuery}
                        defaultLanguage={profile.defaultLanguage}
                        watchlist={watchlist}
                        currency={currency}
                        onSelectCoin={setSelectedCoinId}
                        onChangeInspectedTokenQuery={setInspectedTokenQuery}
                        onToggleWatchlist={handleToggleWatchlist}
                        onOpenAlertModal={handleRequestAlertModal}
                      />
                    )}

                    {activeTab === 'trending' && (
                      <TrendingTokensView
                        coins={allKnownCoins}
                        trending={trending}
                        watchlist={watchlist}
                        currency={currency}
                        priceFlashes={priceFlashes}
                        onSelectCoin={handleSelectCoin}
                        onToggleWatchlist={handleToggleWatchlist}
                        onOpenSolanaAnalytics={(queryOrMint) => {
                          if (queryOrMint) setInspectedTokenQuery(queryOrMint);
                          setActiveTab('analytics');
                        }}
                      />
                    )}

                    {activeTab === 'insights' && (
                      <MarketInsightsView
                        coins={allKnownCoins}
                        globalData={globalData}
                        currency={currency}
                        onSelectCoin={handleSelectCoin}
                        onOpenReports={() => setActiveTab('reports')}
                      />
                    )}

                    {activeTab === 'reports' && (
                      <ReportsView
                        isAuthenticated={profile.isAuthenticated}
                        defaultLanguage={profile.defaultLanguage}
                        onOpenAuthModal={() => setAuthModalOpen(true)}
                      />
                    )}

                    {activeTab === 'portfolio' && (
                      <PortfolioView
                        coins={allKnownCoins}
                        usdPrices={usdPrices}
                        assets={portfolioAssets}
                        activity={portfolioActivity}
                        currency={currency}
                        isAuthenticated={profile.isAuthenticated}
                        priceFlashes={priceFlashes}
                        onAddAsset={handleAddPortfolioAsset}
                        onSellAsset={handleSellPortfolioAsset}
                        onDeleteAsset={handleDeletePortfolioAsset}
                        onSelectCoin={handleSelectCoin}
                        onOpenAuthModal={() => setAuthModalOpen(true)}
                      />
                    )}

                    {activeTab === 'watchlist' && (
                      <div className="space-y-4">
                        {!profile.isAuthenticated && (
                          <div className="rounded-xl bg-blue-500/8 border border-blue-500/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                            <span className="text-slate-700 dark:text-slate-200">
                              Session Watchlist &amp; Live Alert Engine active — changes save locally in this browser. Sign in with Google to sync across devices.
                            </span>
                            <button
                              type="button"
                              onClick={() => setAuthModalOpen(true)}
                              className="btn-primary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
                            >
                              Sign In to Sync
                            </button>
                          </div>
                        )}
                        <WatchlistAlertsView
                          coins={allKnownCoins}
                          usdPrices={usdPrices}
                          watchlist={watchlist}
                          alerts={alerts}
                          notifications={notifications}
                          currency={currency}
                          priceFlashes={priceFlashes}
                          lastTickAt={lastTickAt}
                          soundEnabled={profile.soundEnabled}
                          onToggleSound={(enabled) => {
                            void handleSaveProfile({ soundEnabled: enabled });
                          }}
                          onToggleWatchlist={handleToggleWatchlist}
                          onSelectCoin={handleSelectCoin}
                          onCreateAlert={handleCreateAlert}
                          onToggleAlert={handleToggleAlert}
                          onUpdateAlertPrice={handleUpdateAlertPrice}
                          onDeleteAlert={handleDeleteAlert}
                          onEvaluateAlertsNow={handleEvaluateAlertsNow}
                          onMarkNotificationsRead={handleMarkNotificationsRead}
                          onDeleteNotification={handleDeleteNotification}
                          onClearNotifications={handleClearNotifications}
                        />
                      </div>
                    )}

                    {activeTab === 'solana' && (
                      <SolanaWalletView
                        wallets={wallets}
                        coins={allKnownCoins}
                        priceFlashes={priceFlashes}
                        solanaSlot={solanaSlot}
                        currency={currency}
                        onOpenConnectModal={() => setSolanaModalOpen(true)}
                        onRenameWallet={handleRenameWallet}
                        onRemoveWallet={handleRemoveWallet}
                        onSelectCoin={handleSelectCoin}
                      />
                    )}

                    {activeTab === 'settings' && (
                      <SettingsView
                        profile={profile}
                        theme={theme}
                        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                        onSaveProfile={handleSaveProfile}
                        onOpenAuthModal={() => setAuthModalOpen(true)}
                        onSignOut={() => {
                          void handleSignOut();
                        }}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              </main>

              {/* Compact Bottom Navigation for Small Mobile Viewports */}
              <nav
                aria-label="Mobile Navigation"
                className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 px-2 bg-white/95 dark:bg-[#0D1119]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800/80 flex items-center gap-1 overflow-x-auto"
              >
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.label}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => setActiveTab(item.id)}
                      className={`p-2.5 shrink-0 transition-colors ${
                        isActive
                          ? 'rounded-xl text-blue-600 dark:text-blue-400 bg-blue-500/10'
                          : 'rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  );
                })}
              </nav>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="fixed bottom-16 md:bottom-5 right-5 z-50 max-w-sm rounded-xl bg-slate-900 border border-emerald-500/50 text-white px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <span className="text-xs font-medium">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modals */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingAction(null);
        }}
        onAuthenticated={(user) => {
          setProfile(user);
          setAuthKey(user.id);
          if (pendingAction === 'solanaModal') {
            setActiveTab('solana');
            setSolanaModalOpen(true);
          } else if (pendingAction) {
            if (pendingAction.coinId) setSelectedCoinId(pendingAction.coinId);
            setActiveTab(pendingAction.tab);
          }
          setPendingAction(null);
        }}
        onSwitchToSolanaWallet={() => setSolanaModalOpen(true)}
      />

      <SolanaConnectModal
        isOpen={solanaModalOpen}
        onClose={() => setSolanaModalOpen(false)}
        onConnect={handleConnectWallet}
      />

      <QuickAlertModal
        coin={alertModalCoin}
        currency={currency}
        onClose={() => setAlertModalCoin(null)}
        onCreateAlert={handleCreateAlert}
      />

      <PresentationVideoModal
        isOpen={presentationOpen}
        onClose={() => setPresentationOpen(false)}
        onOpenTab={(tab) => enterTerminal(tab)}
        coins={allKnownCoins}
        globalData={globalData}
        currency={currency}
        solanaSlot={solanaSlot}
        defaultLang={
          profile.defaultLanguage?.toLowerCase().startsWith('fr') ? 'fr' : 'en'
        }
      />
    </MotionConfig>
    </ErrorBoundary>
  );
}
