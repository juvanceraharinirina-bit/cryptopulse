import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { CoinGeckoAttribution } from '../components/CoinBadge';
import { AnimatedThreeDots, MotionSection } from '../components/MotionPrimitives';
import { api, setAdminToken } from '../services/api';
import { AdminAuthStatus, AdminOverview } from '../types/crypto';
import { formatRelativeTime } from '../utils/formatters';

export const AdminView: React.FC = () => {
  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [actionMessage, setActionMessage] = useState('');
  const [busyAction, setBusyAction] = useState<'cache' | 'ws' | 'refresh' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState<'all' | 'error'>('all');

  const filteredLogs = useMemo(() => {
    const list = overview?.apiLogs || [];
    if (logFilter === 'error') {
      return list.filter((l) => l.status === 'error');
    }
    return list;
  }, [overview?.apiLogs, logFilter]);

  const loadAdminState = useCallback(async () => {
    setLoading(true);
    try {
      const s = await api.getAdminStatus();
      setStatus(s);
      if (s.authenticated) {
        const data = await api.getAdminOverview();
        setOverview(data);
      } else {
        setOverview(null);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to load administration state.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminState();
  }, [loadAdminState]);

  async function handleClaim(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setAuthError('');
    if (passcode.length < 8) {
      setAuthError('Passcode must be at least 8 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.claimAdminPasscode(passcode);
      setAdminToken(res.adminToken);
      setPasscode('');
      setConfirmPasscode('');
      await loadAdminState();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to initialize admin passcode.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setAuthError('');
    if (!passcode) {
      setAuthError('Enter your administrator passcode.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.loginAdmin(passcode);
      setAdminToken(res.adminToken);
      setPasscode('');
      await loadAdminState();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid administrator passcode.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleLockConsole(): void {
    setAdminToken(null);
    setOverview(null);
    setActionMessage('');
    loadAdminState();
  }

  async function handleClearCache(): Promise<void> {
    setBusyAction('cache');
    setActionMessage('');
    try {
      const res = await api.clearAdminCache();
      setActionMessage(`Cleared ${res.cleared} cached CoinGecko responses.`);
      const data = await api.getAdminOverview();
      setOverview(data);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Cache clear failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleWsRefresh(): Promise<void> {
    setBusyAction('ws');
    setActionMessage('');
    try {
      const res = await api.refreshAdminWs();
      setActionMessage(`Broadcasted live price cycle to ${res.clients} WebSocket client(s).`);
      const data = await api.getAdminOverview();
      setOverview(data);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Broadcast failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteUser(id: string): Promise<void> {
    try {
      const res = await api.deleteAdminUser(id);
      setConfirmDeleteId(null);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              stats: { ...prev.stats, totalUsers: res.users.length },
              users: res.users,
            }
          : prev
      );
      setActionMessage('Removed workspace account.');
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Failed to remove account.');
    }
  }

  if (loading && !status) {
    return (
      <MotionSection>
        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-8 flex items-center justify-center gap-2.5 text-sm text-slate-500">
          <span>Checking administrator console status</span>
          <AnimatedThreeDots variant="wave" size="sm" dotClassName="bg-blue-500" />
        </div>
      </MotionSection>
    );
  }

  // First-Run Setup or Unlock Gate
  if (!status?.authenticated || !overview) {
    const needsFirstRunClaim = !status?.configuredViaEnv && !status?.claimed;

    return (
      <div className="space-y-6">
        <div className="max-w-lg mx-auto mt-6 rounded-2xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-b from-blue-500 to-blue-600 text-white flex items-center justify-center shrink-0">
              {needsFirstRunClaim ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </span>
            <div>
              <h1 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                {needsFirstRunClaim ? 'Initialize Administrator Access' : 'Administrator Console'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {needsFirstRunClaim
                  ? 'Set a one-time server-hashed passcode to lock and unlock the Site Vitrine Administration console.'
                  : 'Enter your administrator passcode to manage market cache, WebSocket broadcasts, and accounts.'}
              </p>
            </div>
          </div>

          <form
            onSubmit={needsFirstRunClaim ? handleClaim : handleLogin}
            className="space-y-4 mt-5"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {needsFirstRunClaim ? 'Choose Admin Passcode (min 8 chars)' : 'Admin Passcode'}
              </label>
              <div className="relative">
                <input
                  type={showPasscode ? 'text' : 'password'}
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter passcode..."
                  className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((v) => !v)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsFirstRunClaim && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Confirm Admin Passcode
                </label>
                <input
                  type={showPasscode ? 'text' : 'password'}
                  required
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Repeat passcode..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            )}

            {authError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-500 dark:text-rose-400">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-2.5 px-4 text-sm rounded-xl"
            >
              <Lock className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Verifying...'
                  : needsFirstRunClaim
                    ? 'Claim Admin Access'
                    : 'Unlock Console'}
              </span>
            </button>
          </form>
        </div>

        <CoinGeckoAttribution />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
            Administration Console
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Manage CoinGecko rate-limit caching, live WebSocket broadcasts, and workspace accounts.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={busyAction === 'refresh'}
            onClick={async () => {
              setBusyAction('refresh');
              await loadAdminState();
              setBusyAction(null);
            }}
            className="btn-secondary px-3.5 py-2 text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'refresh' ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleLockConsole}
            className="btn-secondary px-3.5 py-2 text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock Console</span>
          </button>
        </div>
      </div>

      {actionMessage && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-400">
          {actionMessage}
        </div>
      )}

      {/* 4 Quantified Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Workspace Accounts</div>
          <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.stats.totalUsers}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Registered workspace users</div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Alerts &amp; Wallets</div>
          <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.stats.totalAlerts}
            <span className="text-sm font-normal text-slate-400"> / {overview.stats.totalWallets}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Armed rules / tracked wallets</div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Generated AI Reports</div>
          <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.stats.totalReports ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Persisted market syntheses</div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Cached API Endpoints</div>
          <div className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.cache.activeEntries}{' '}
            <span className="text-sm font-normal text-slate-400">/ {overview.cache.entryCount}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            CoinGecko tier: {overview.cache.tier}
          </div>
        </div>
      </div>

      {/* External Services Status Monitor */}
      {overview.services && overview.services.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-blue-500" />
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                External Services &amp; Infrastructure Health
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500">Live diagnostics</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80">
            {overview.services.map((svc) => (
              <div key={svc.name} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {svc.name}
                  </span>
                  {svc.status === 'operational' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  )}
                </div>
                <div className="mt-1.5 text-[11px] font-mono tabular-nums">
                  <span
                    className={
                      svc.status === 'operational'
                        ? 'text-emerald-500'
                        : svc.status === 'degraded'
                          ? 'text-rose-500'
                          : 'text-amber-500'
                    }
                  >
                    {(svc.status || 'unknown').toUpperCase()}
                  </span>
                  {svc.latencyMs !== null && (
                    <span className="text-slate-500"> · {svc.latencyMs}ms</span>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 truncate" title={svc.detail}>
                  {svc.detail}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Operational Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                CoinGecko Rate-Limit Cache
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {overview.cache.hasApiKey
                  ? 'Authenticated backend API key active.'
                  : 'Public CoinGecko tier with response caching.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyAction === 'cache'}
            onClick={handleClearCache}
            className="btn-secondary px-3.5 py-2 text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            {busyAction === 'cache' ? 'Clearing...' : 'Clear Cache'}
          </button>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                WebSocket Stream Engine
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                {overview.websocket.connectedClients} connected ·{' '}
                {overview.websocket.lastBroadcastAt
                  ? `Last tick ${formatRelativeTime(overview.websocket.lastBroadcastAt)}`
                  : 'Waiting for first cycle'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyAction === 'ws'}
            onClick={handleWsRefresh}
            className="btn-primary px-3.5 py-2 text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            {busyAction === 'ws' ? 'Broadcasting...' : 'Broadcast Tick'}
          </button>
        </div>
      </div>

      {/* Users & Workspaces Table */}
      <div className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Registered Users & Workspaces
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {overview.users.length} total
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Account</th>
                <th className="py-3 px-4 text-right">Watchlist</th>
                <th className="py-3 px-4 text-right">Alerts</th>
                <th className="py-3 px-4 text-right">Portfolio</th>
                <th className="py-3 px-4 text-right">Wallets</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {overview.users.map((u) => (
                <tr
                  key={u.id}
                  className="hover:bg-slate-50 dark:hover:bg-[#151B27] transition-colors"
                >
                  <td className="py-3 px-5">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {u.fullName || 'Workspace User'}
                    </div>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {u.watchlistCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {u.alertsCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {u.portfolioCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {u.walletsCount}
                  </td>
                  <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                    {formatRelativeTime(u.createdAt)}
                  </td>
                  <td className="py-3 px-5 text-right">
                    {confirmDeleteId === u.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-medium"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white text-[11px]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(u.id)}
                        aria-label={`Remove ${u.email}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* API Connection Logs & Errors + Generated Reports Audit */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                API Telemetry &amp; Error Logs
              </h2>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
              {(['all', 'error'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setLogFilter(mode)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                    logFilter === mode
                      ? 'bg-white dark:bg-[#171E2E] text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {mode === 'all' ? 'All Calls' : 'Errors Only'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-5 pr-2">Service</th>
                  <th className="py-2.5 px-2">Endpoint</th>
                  <th className="py-2.5 px-2 text-right">Status</th>
                  <th className="py-2.5 px-2 text-right">Latency</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                      {logFilter === 'error'
                        ? 'Zero API errors logged recently.'
                        : 'No API logs recorded yet.'}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-[#151B27]">
                      <td className="py-2 pl-5 pr-2 font-mono font-medium text-slate-900 dark:text-white">
                        {log.service}
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] text-slate-500 max-w-[180px] truncate">
                        {log.endpoint}
                        {log.errorMessage ? ` — ${log.errorMessage}` : ''}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono font-semibold ${
                          log.status === 'error' ? 'text-rose-500' : 'text-emerald-500'
                        }`}
                      >
                        {log.statusCode ?? (log.status || 'ok').toUpperCase()}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-500">
                        {log.latencyMs}ms
                      </td>
                      <td className="py-2 pl-2 pr-5 text-right text-[11px] text-slate-400 whitespace-nowrap">
                        {formatRelativeTime(log.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-500" />
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Recent Generated Reports
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500">
              {overview.recentReports?.length ?? 0} latest
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-80 overflow-y-auto">
            {!overview.recentReports || overview.recentReports.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                No AI market reports persisted yet.
              </div>
            ) : (
              overview.recentReports.map((rep) => (
                <div key={rep.id} className="px-5 py-3 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {rep.title}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono text-slate-500 flex items-center justify-between gap-2">
                    <span>
                      {(rep.period || '24h').toUpperCase()} · {rep.focus || 'global'} · {rep.marketRegime || 'Neutral'}
                    </span>
                    <span className="text-slate-400">{formatRelativeTime(rep.createdAt)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <CoinGeckoAttribution />
    </div>
  );
};
