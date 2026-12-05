import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Download,
  FileJson,
  FileText,
  LogIn,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CoinGeckoAttribution } from '../components/CoinBadge';
import { AnimatedThreeDots, MotionSection } from '../components/MotionPrimitives';
import { api } from '../services/api';
import { AiMarketReport, AiReportStructuredContent } from '../types/crypto';
import { formatCompactCurrency, formatPercent, formatRelativeTime } from '../utils/formatters';

interface ReportsViewProps {
  isAuthenticated: boolean;
  defaultLanguage: string;
  onOpenAuthModal: () => void;
}

function parseStructured(content: string): AiReportStructuredContent {
  try {
    return JSON.parse(content) as AiReportStructuredContent;
  } catch {
    return {
      executiveAnalysis: content,
      solanaAnalysis: '',
      keyTrends: [],
      riskFactors: [],
      outlook: '',
    };
  }
}

function buildMarkdownReport(report: AiMarketReport, structured: AiReportStructuredContent): string {
  const lines: string[] = [
    `# ${report.title}`,
    '',
    `- **Generated:** ${new Date(report.createdAt).toLocaleString()}`,
    `- **Period:** ${(report.period || '24h').toUpperCase()}`,
    `- **Focus:** ${report.focus}`,
    `- **Market Regime:** ${report.marketRegime}`,
    '',
    '## Executive Summary',
    report.summary,
    '',
    '## Market Structure & Liquidity Analysis',
    structured.executiveAnalysis,
    '',
    '## Solana Ecosystem & On-Chain DEX Activity',
    structured.solanaAnalysis,
    '',
    '## Key Trends',
    ...structured.keyTrends.map((t) => `- **${t.heading} (${t.bias}):** ${t.detail}`),
    '',
    '## Risk Factors',
    ...structured.riskFactors.map((r) => `- ${r}`),
    '',
    '## Analytical Outlook',
    structured.outlook,
  ];
  return lines.join('\n');
}

function downloadBlob(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function resolveUiLanguage(lang?: string): 'English' | 'French' | 'Malagasy' {
  const lower = (lang || '').trim().toLowerCase();
  if (lower.startsWith('fr')) return 'French';
  if (lower.startsWith('mg') || lower.includes('malagasy')) return 'Malagasy';
  return 'English';
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  isAuthenticated,
  defaultLanguage,
  onOpenAuthModal,
}) => {
  const [period, setPeriod] = useState<'24h' | '7d' | '30d'>('24h');
  const [focus, setFocus] = useState<'global' | 'solana' | 'trending' | 'watchlist'>('global');
  const [language, setLanguage] = useState<'English' | 'French' | 'Malagasy'>(() =>
    resolveUiLanguage(defaultLanguage)
  );

  useEffect(() => {
    setLanguage(resolveUiLanguage(defaultLanguage));
  }, [defaultLanguage]);

  const [reports, setReports] = useState<AiMarketReport[]>([]);
  const [dailyReports, setDailyReports] = useState<AiMarketReport[]>([]);
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean>(true);
  const [activeReport, setActiveReport] = useState<AiMarketReport | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDaily, setLoadingDaily] = useState(true);
  const [dailyError, setDailyError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  const loadDaily = useCallback(async () => {
    setLoadingDaily(true);
    setDailyError('');
    try {
      const res = await api.getDailyIntelligence(language);
      setHasGeminiKey(res.hasGeminiKey);
      setDailyReports(res.recentDaily);
      if (res.todayReport) {
        setActiveReport(res.todayReport);
      } else if (res.recentDaily.length > 0) {
        setActiveReport((prev) => prev || res.recentDaily[0]);
      }
    } catch (err) {
      setDailyError(err instanceof Error ? err.message : 'Unable to load daily briefing.');
    } finally {
      setLoadingDaily(false);
    }
  }, [language]);

  const loadReports = useCallback(async () => {
    if (!isAuthenticated) {
      setReports([]);
      return;
    }
    setLoadingList(true);
    try {
      const res = await api.getReports();
      setReports(res.reports);
      if (res.reports.length > 0) {
        setActiveReport((prev) => prev || res.reports[0]);
      }
    } catch {
      // Keep UI responsive
    } finally {
      setLoadingList(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadDaily();
  }, [loadDaily]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function handleRefreshDaily(): Promise<void> {
    setError('');
    setStatusNotice('');
    setGenerating(true);
    try {
      const res = await api.refreshDailyIntelligence(language);
      setDailyReports(res.recentDaily);
      if (res.todayReport) {
        setActiveReport(res.todayReport);
        setStatusNotice(
          "Today's Daily Market Intelligence briefing refreshed from live CoinGecko, Solana DEX, and Narrative data."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to refresh Daily Market Intelligence right now.'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleGenerate(): Promise<void> {
    setError('');
    setStatusNotice('');
    setGenerating(true);
    try {
      const res = await api.generateReport({ period, focus, language });
      setActiveReport(res.report);
      if (res.saved) {
        setReports((prev) => [res.report, ...prev.filter((r) => r.id !== res.report.id)]);
        setStatusNotice('Report generated from live CoinGecko + Solana data and saved to your archive.');
      } else {
        setStatusNotice(
          'Live report generated in preview mode. Sign in to save reports to your workspace history.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate market report right now.'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleDelete(id: string): Promise<void> {
    if (!isAuthenticated) return;
    try {
      const res = await api.deleteReport(id);
      setReports(res.reports);
      if (activeReport?.id === id) {
        setActiveReport(res.reports[0] || null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete report.');
    }
  }

  const structured = useMemo(
    () => (activeReport ? parseStructured(activeReport.content) : null),
    [activeReport]
  );

  const snapshotMetrics = useMemo(() => {
    if (!activeReport) return null;
    try {
      return JSON.parse(activeReport.metricsJson) as {
        generatedAt?: string;
        isDailyAuto?: boolean;
        global?: {
          totalMarketCapUsd?: number;
          totalVolumeUsd?: number;
          marketCapChange24hPct?: number;
          btcDominancePct?: number;
          solDominancePct?: number;
          sentimentIndex?: number;
          sentimentLabel?: string;
        };
        gainers?: Array<{ symbol: string; name: string; priceUsd: number; change24hPct: number }>;
        losers?: Array<{ symbol: string; name: string; priceUsd: number; change24hPct: number }>;
        volumeLeaders?: Array<{
          symbol: string;
          name: string;
          volume24h: number;
          turnoverPct: number;
          change24hPct: number;
        }>;
        narratives?: Array<{
          name: string;
          sharePct: number;
          weeklyReturnPct: number;
          weeklyShareDeltaBps: number;
        }>;
      };
    } catch {
      return null;
    }
  }, [activeReport]);

  return (
    <div className="space-y-6">
      {/* Generator Controls */}
      <MotionSection>
        <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-blue-500" />
                <span>AI Market Intelligence Reports</span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Synthesizes live CoinGecko market metrics, sector rotation, and Solana DEX pool liquidity into structured institutional reports
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleRefreshDaily()}
                className="btn-secondary px-3.5 py-2 text-xs rounded-xl"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                <span>Refresh Daily Brief</span>
              </button>

              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="btn-secondary px-3.5 py-2 text-xs rounded-xl"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In to Save History</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Analysis Horizon
              </label>
              <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                {(['24h', '7d', '30d'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`flex-1 py-1.5 text-xs font-mono uppercase rounded-md transition-colors ${
                      period === p
                        ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white font-semibold shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Report Focus
              </label>
              <select
                value={focus}
                onChange={(e) => setFocus(e.target.value as typeof focus)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              >
                <option value="global">Global Market &amp; Sectors</option>
                <option value="solana">Solana Ecosystem &amp; On-Chain DEX</option>
                <option value="trending">Trending Tokens &amp; Momentum</option>
                <option value="watchlist">Personal Watchlist Focus</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Report Language
              </label>
              <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                {(['English', 'French', 'Malagasy'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguage(lang)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      language === lang
                        ? 'bg-white dark:bg-[#171E2E] text-slate-900 dark:text-white font-semibold shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerate}
                className="btn-primary w-full py-2.5 px-4 text-xs rounded-xl whitespace-nowrap shrink-0"
              >
                <Sparkles className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                <span>{generating ? 'Synthesizing Live Data...' : 'Generate AI Report'}</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-500 dark:text-rose-400 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusNotice && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-400">
              {statusNotice}
            </div>
          )}
        </section>
      </MotionSection>

      {/* Main Split: Saved History (Left) + Report Viewer (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Reports List + Automated Daily Market Intelligence */}
        <MotionSection delay={0.06} className="lg:col-span-4 space-y-4">
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-emerald-500" />
                <span>Daily Market Intelligence</span>
              </h2>
              <span className="text-[11px] font-mono text-emerald-500">Auto Daily</span>
            </div>

            {loadingDaily ? (
              <div className="p-4 space-y-3 animate-pulse">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="h-2.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3.5 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
                  </div>
                ))}
              </div>
            ) : dailyError ? (
              <div className="p-4 text-xs text-rose-500 space-y-2">
                <p>{dailyError}</p>
                <button
                  type="button"
                  onClick={() => void loadDaily()}
                  className="btn-secondary px-3 py-1 text-xs rounded-lg"
                >
                  Retry Daily Brief
                </button>
              </div>
            ) : dailyReports.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 space-y-2">
                <p>
                  {hasGeminiKey
                    ? 'Click "Refresh Daily Brief" above to synthesize today’s automated report.'
                    : 'Configure GEMINI_API_KEY in Settings > Secrets to enable automatic Daily Market Intelligence briefings.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {dailyReports.map((rep) => {
                  const isActive = activeReport?.id === rep.id;
                  return (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => setActiveReport(rep)}
                      className={`w-full text-left p-3.5 transition-colors ${
                        isActive
                          ? 'bg-emerald-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-[#151B27]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-semibold text-emerald-500 uppercase">
                          {rep.reportDate || rep.createdAt.slice(0, 10)} · {rep.marketRegime}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                        {rep.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Custom Report Archive
              </h2>
              <span className="text-xs font-mono text-slate-500">
                {reports.length} saved
              </span>
            </div>

            {!isAuthenticated ? (
              <div className="p-5 text-xs text-slate-500 space-y-3">
                <p>
                  You can generate and export live AI market reports immediately. Sign in with Google to archive custom reports across sessions in your account.
                </p>
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="btn-secondary w-full py-2 px-3 rounded-lg text-xs"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              </div>
            ) : loadingList ? (
              <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                <span>Loading archive</span>
                <AnimatedThreeDots variant="wave" size="sm" dotClassName="bg-blue-500" />
              </div>
            ) : reports.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No saved reports yet. Click &ldquo;Generate AI Report&rdquo; above to create your first analysis.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-[540px] overflow-y-auto">
                {reports.map((rep) => {
                  const isActive = activeReport?.id === rep.id;
                  return (
                    <div
                      key={rep.id}
                      className={`p-3.5 flex items-start justify-between gap-2 transition-colors ${
                        isActive
                          ? 'bg-blue-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-[#151B27]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveReport(rep)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                          {rep.title}
                        </div>
                        <div className="mt-1 text-[11px] font-mono text-slate-500">
                          {(rep.period || '24h').toUpperCase()} · {rep.focus || 'global'} · {rep.marketRegime || 'Neutral'}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          {formatRelativeTime(rep.createdAt)}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDelete(rep.id)}
                        aria-label="Delete report"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </MotionSection>

        {/* Report Document Viewer */}
        <MotionSection delay={0.1} className="lg:col-span-8">
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6">
            {generating ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
                <AnimatedThreeDots variant="wave" size="md" dotClassName="bg-blue-500" />
                <span>
                  Collecting live CoinGecko &amp; Solana DEX metrics and synthesizing AI intelligence...
                </span>
              </div>
            ) : !activeReport || !structured ? (
              <div className="py-16 text-center space-y-3">
                <FileText className="w-10 h-10 text-blue-500/80 mx-auto" />
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Ready to Synthesize Live Market Intelligence
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  Choose an analysis horizon and focus above, then click Generate AI Report to produce an automated synthesis grounded in live CoinGecko and Solana on-chain metrics.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Report Header + Export Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                  <div>
                    <div className="text-[11px] font-mono text-blue-500 uppercase font-semibold">
                      {activeReport.period} · {activeReport.focus} · {activeReport.marketRegime}
                    </div>
                    <h2 className="mt-1 text-lg font-display font-bold text-slate-900 dark:text-white">
                      {activeReport.title}
                    </h2>
                    <div className="mt-1 text-[11px] text-slate-500 font-mono">
                      Generated {new Date(activeReport.createdAt).toLocaleString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        downloadBlob(
                          `cryptopulse-report-${activeReport.period}.md`,
                          buildMarkdownReport(activeReport, structured),
                          'text/markdown;charset=utf-8'
                        )
                      }
                      className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export .MD</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadBlob(
                          `cryptopulse-report-${activeReport.period}.json`,
                          JSON.stringify(
                            {
                              report: activeReport,
                              structured,
                              verifiedSnapshot: snapshotMetrics,
                            },
                            null,
                            2
                          ),
                          'application/json;charset=utf-8'
                        )
                      }
                      className="btn-secondary px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
                    >
                      <FileJson className="w-3.5 h-3.5" />
                      <span>Export .JSON</span>
                    </button>
                  </div>
                </div>

                {/* Verified Snapshot Strip (flat hairline dividers, single elevation) */}
                {snapshotMetrics?.global && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80 border-y border-slate-200/80 dark:border-slate-800/80 py-3 text-xs">
                    <div className="py-1 sm:pr-4">
                      <div className="text-[11px] text-slate-500">Global Cap</div>
                      <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5">
                        ${((snapshotMetrics.global.totalMarketCapUsd ?? 0) / 1e12).toFixed(2)}T
                      </div>
                    </div>
                    <div className="py-1 sm:px-4">
                      <div className="text-[11px] text-slate-500">24h Volume</div>
                      <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5">
                        ${((snapshotMetrics.global.totalVolumeUsd ?? 0) / 1e9).toFixed(1)}B
                      </div>
                    </div>
                    <div className="py-1 sm:px-4">
                      <div className="text-[11px] text-slate-500">BTC / SOL Share</div>
                      <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {snapshotMetrics.global.btcDominancePct}% / {snapshotMetrics.global.solDominancePct}%
                      </div>
                    </div>
                    <div className="py-1 sm:pl-4">
                      <div className="text-[11px] text-slate-500">Sentiment</div>
                      <div className="font-mono font-semibold tabular-nums text-blue-500 mt-0.5">
                        {snapshotMetrics.global.sentimentIndex}/100 ({snapshotMetrics.global.sentimentLabel})
                      </div>
                    </div>
                  </div>
                )}

                {/* Underlying Market Movements & Data Drivers */}
                {(snapshotMetrics?.gainers?.length || snapshotMetrics?.volumeLeaders?.length) && (
                  <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-slate-800/80 border-b border-slate-200/80 dark:border-slate-800/80 pb-5 text-xs">
                    {snapshotMetrics.gainers && snapshotMetrics.gainers.length > 0 && (
                      <div className="py-2 md:py-0 md:pr-5 space-y-1.5">
                        <div className="text-[11px] font-mono uppercase text-emerald-500 font-semibold">
                          Top 24h Gainers
                        </div>
                        {snapshotMetrics.gainers.slice(0, 3).map((g) => (
                          <div key={g.symbol} className="flex items-center justify-between font-mono tabular-nums">
                            <span className="text-slate-800 dark:text-slate-200 font-semibold">
                              {g.symbol}
                            </span>
                            <span className="text-emerald-500">
                              {formatPercent(g.change24hPct)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {snapshotMetrics.losers && snapshotMetrics.losers.length > 0 && (
                      <div className="py-2 md:py-0 md:px-5 space-y-1.5">
                        <div className="text-[11px] font-mono uppercase text-rose-500 font-semibold">
                          Top 24h Drawdowns
                        </div>
                        {snapshotMetrics.losers.slice(0, 3).map((l) => (
                          <div key={l.symbol} className="flex items-center justify-between font-mono tabular-nums">
                            <span className="text-slate-800 dark:text-slate-200 font-semibold">
                              {l.symbol}
                            </span>
                            <span className="text-rose-500">
                              {formatPercent(l.change24hPct)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {snapshotMetrics.volumeLeaders && snapshotMetrics.volumeLeaders.length > 0 && (
                      <div className="py-2 md:py-0 md:pl-5 space-y-1.5">
                        <div className="text-[11px] font-mono uppercase text-blue-500 font-semibold">
                          Volume Turnover Drivers
                        </div>
                        {snapshotMetrics.volumeLeaders.slice(0, 3).map((v) => (
                          <div key={v.symbol} className="flex items-center justify-between font-mono tabular-nums">
                            <span className="text-slate-800 dark:text-slate-200 font-semibold">
                              {v.symbol}
                            </span>
                            <span className="text-slate-500 dark:text-slate-300">
                              {formatCompactCurrency(v.volume24h, 'usd')} ({v.turnoverPct}%)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Executive Summary */}
                <div>
                  <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5">
                    Executive Summary
                  </h3>
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    {activeReport.summary}
                  </p>
                </div>

                {/* Market Structure Analysis */}
                {structured.executiveAnalysis && (
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5">
                      Market Variations &amp; Liquidity Structure
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {structured.executiveAnalysis}
                    </p>
                  </div>
                )}

                {/* Solana Analysis */}
                {structured.solanaAnalysis && (
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-500 mb-1.5">
                      Solana Ecosystem &amp; On-Chain DEX Activity
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {structured.solanaAnalysis}
                    </p>
                  </div>
                )}

                {/* Key Trends */}
                {structured.keyTrends.length > 0 && (
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">
                      Key Trends Identified
                    </h3>
                    <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 border-t border-slate-200/80 dark:border-slate-800/80">
                      {structured.keyTrends.map((t, idx) => (
                        <div key={`${t.heading}-${idx}`} className="py-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">
                              {t.heading}
                            </span>
                            <span
                              className={`text-[11px] font-mono font-semibold ${
                                (t.bias || '').toLowerCase().includes('bull')
                                  ? 'text-emerald-500'
                                  : (t.bias || '').toLowerCase().includes('bear')
                                    ? 'text-rose-500'
                                    : 'text-slate-500'
                              }`}
                            >
                              {t.bias}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {t.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Risk Factors & Outlook */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  {structured.riskFactors.length > 0 && (
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-rose-500 mb-2">
                        Key Risk Factors
                      </h3>
                      <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                        {structured.riskFactors.map((rf, i) => (
                          <li key={i}>{rf}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {structured.outlook && (
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-blue-500 mb-2">
                        Analytical Outlook
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {structured.outlook}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </MotionSection>
      </div>

      <CoinGeckoAttribution />
    </div>
  );
};
