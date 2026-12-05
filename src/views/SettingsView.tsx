import React, { useEffect, useState } from 'react';
import { Bell, BellRing, Check, Lock, LogOut, Moon, ShieldCheck, Sun, UserCheck, Volume2 } from 'lucide-react';
import { CoinGeckoAttribution } from '../components/CoinBadge';
import { AnimatedThreeDots, MotionSection } from '../components/MotionPrimitives';
import { CurrencyCode, UserProfile } from '../types/crypto';
import {
  getBrowserNotificationPermission,
  playAlertChime,
  requestBrowserNotificationPermission,
} from '../utils/alertFeedback';
import { sanitizeHrefUrl, sanitizeMediaUrl } from '../utils/safeUrl';

interface SettingsViewProps {
  profile: UserProfile;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSaveProfile: (updates: Partial<UserProfile>) => Promise<void>;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  theme,
  onToggleTheme,
  onSaveProfile,
  onOpenAuthModal,
  onSignOut,
}) => {
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [phone, setPhone] = useState(profile.phone);
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>(profile.defaultCurrency);
  const [defaultLanguage, setDefaultLanguage] = useState(profile.defaultLanguage);
  const [xHandle, setXHandle] = useState(profile.xHandle);
  const [githubUrl, setGithubUrl] = useState(profile.githubUrl);
  const [superteamUrl, setSuperteamUrl] = useState(profile.superteamUrl);
  const [bio, setBio] = useState(profile.bio);
  const [notificationsEnabled, setNotificationsEnabled] = useState(profile.notificationsEnabled);
  const [soundEnabled, setSoundEnabled] = useState(profile.soundEnabled);

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [saveError, setSaveError] = useState('');
  const [desktopPermission, setDesktopPermission] = useState(() =>
    getBrowserNotificationPermission()
  );
  const safeAvatarUrl = sanitizeMediaUrl(profile.avatarUrl);

  useEffect(() => {
    setFirstName(profile.firstName);
    setLastName(profile.lastName);
    setPhone(profile.phone);
    setDefaultCurrency(profile.defaultCurrency);
    setDefaultLanguage(profile.defaultLanguage);
    setXHandle(profile.xHandle);
    setGithubUrl(profile.githubUrl);
    setSuperteamUrl(profile.superteamUrl);
    setBio(profile.bio);
    setNotificationsEnabled(profile.notificationsEnabled);
    setSoundEnabled(profile.soundEnabled);
  }, [profile]);

  async function handleSaveAll(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const cleanGithub = githubUrl.trim();
    const cleanSuperteam = superteamUrl.trim();
    if (cleanGithub && (!cleanGithub.startsWith('https://') || !sanitizeHrefUrl(cleanGithub))) {
      setSaveError('GitHub URL must be a valid https:// link.');
      return;
    }
    if (cleanSuperteam && (!cleanSuperteam.startsWith('https://') || !sanitizeHrefUrl(cleanSuperteam))) {
      setSaveError('Superteam Earn URL must be a valid https:// link.');
      return;
    }

    setSaving(true);
    setSavedMsg('');
    setSaveError('');
    try {
      await onSaveProfile({
        firstName,
        lastName,
        phone,
        defaultCurrency,
        defaultLanguage,
        xHandle,
        githubUrl: cleanGithub,
        superteamUrl: cleanSuperteam,
        bio,
        notificationsEnabled,
        soundEnabled,
      });
      setSavedMsg(
        profile.isAuthenticated
          ? 'Profile preferences saved.'
          : 'Session preferences saved locally.'
      );
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile preferences.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* General Information (8 cols) */}
        <MotionSection className="xl:col-span-8">
          <form
            onSubmit={handleSaveAll}
            className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-6 space-y-6"
          >
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center gap-4">
              {safeAvatarUrl ? (
                <img
                  src={safeAvatarUrl}
                  alt={`${profile.firstName} ${profile.lastName}`.trim()}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-slate-700 bg-slate-800"
                />
              ) : (
                <div className="w-16 h-16 rounded-full border border-slate-200 dark:border-slate-700 bg-blue-600/15 flex items-center justify-center text-lg font-display font-bold text-blue-500">
                  {(profile.firstName?.[0] || profile.email?.[0] || 'U').toUpperCase()}
                </div>
              )}
              <div>
                <h1 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  General Information
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {profile.isAuthenticated
                    ? `Signed in as ${profile.email}`
                    : 'Session Workspace · Changes persist locally in this browser'}
                </p>
              </div>
            </div>

            {!profile.isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-blue-500/40 text-blue-500 hover:bg-blue-500/10 transition-colors"
              >
                <UserCheck className="w-3.5 h-3.5" />
                Sign In / Register
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-500/35 text-rose-500 hover:bg-rose-500/10 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
          </div>

          {/* Basic Info */}
          <div className="space-y-4">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Basic Info
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  First Name
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Last Name
                </label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Phone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Display Currency
                </label>
                <select
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="usd">USD ($)</option>
                  <option value="eur">EUR (€)</option>
                  <option value="btc">BTC (₿)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Language
                </label>
                <select
                  value={defaultLanguage}
                  onChange={(e) => setDefaultLanguage(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="English">English</option>
                  <option value="Français">Français</option>
                  <option value="Malagasy">Malagasy</option>
                </select>
              </div>
            </div>
          </div>

          {/* Social Profiles */}
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Developer & Hackathon Profiles
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  X (Twitter)
                </label>
                <input
                  type="text"
                  value={xHandle}
                  onChange={(e) => setXHandle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  GitHub URL
                </label>
                <input
                  type="text"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Superteam Earn
                </label>
                <input
                  type="text"
                  value={superteamUrl}
                  onChange={(e) => setSuperteamUrl(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Analyst Bio
              </label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2">
            <span className={`text-xs font-medium flex items-center gap-1 ${saveError ? 'text-rose-500' : 'text-emerald-500'}`}>
              {saveError ? (
                saveError
              ) : savedMsg ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  {savedMsg}
                </>
              ) : null}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {saving ? (
                <>
                  <span>Saving</span>
                  <AnimatedThreeDots variant="wave" size="sm" />
                </>
              ) : profile.isAuthenticated ? (
                'Save All Changes'
              ) : (
                'Save Session Preferences'
              )}
            </button>
          </div>
        </form>
        </MotionSection>

        {/* Right 4 Columns: Security + Preferences */}
        <MotionSection delay={0.06} className="xl:col-span-4 space-y-6">
          {/* Appearance & Notifications */}
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5 space-y-4">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Interface & Alerts
            </h2>

            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/70">
              <div className="flex items-center gap-2.5">
                {theme === 'dark' ? (
                  <Moon className="w-4 h-4 text-blue-500" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-500" />
                )}
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Color Theme
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {theme === 'dark' ? 'Obsidian Dark' : 'Clean Daylight'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Switch to {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
            </div>

            <label className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/70 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-emerald-500" />
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Live WebSocket Alert Toasts
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Pop up banner when price alert fires
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setNotificationsEnabled(next);
                  onSaveProfile({ notificationsEnabled: next });
                }}
                className="w-4 h-4 accent-blue-600"
              />
            </label>

            <label className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/70 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Volume2 className="w-4 h-4 text-blue-500" />
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Alert Sound Chime
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Play Web Audio chime when an alert triggers
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setSoundEnabled(next);
                  if (next) playAlertChime();
                  onSaveProfile({ soundEnabled: next });
                }}
                className="w-4 h-4 accent-blue-600"
              />
            </label>

            <div className="flex items-center justify-between py-1">
              <div className="flex items-center gap-2.5">
                <BellRing className="w-4 h-4 text-amber-500" />
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Desktop Push Alerts
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {desktopPermission === 'granted'
                      ? 'Enabled in browser'
                      : desktopPermission === 'denied'
                        ? 'Blocked by browser settings'
                        : desktopPermission === 'unsupported'
                          ? 'Unavailable in this browser'
                          : 'System banner even when tab is inactive'}
                  </div>
                </div>
              </div>
              {desktopPermission === 'granted' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-500 whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Active
                </span>
              ) : (
                <button
                  type="button"
                  disabled={desktopPermission === 'denied' || desktopPermission === 'unsupported'}
                  onClick={async () => {
                    const perm = await requestBrowserNotificationPermission();
                    setDesktopPermission(perm);
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Enable
                </button>
              )}
            </div>
          </section>

          {/* Account Security */}
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
            <div className="flex items-center gap-2 mb-4">
              <Lock className="w-4 h-4 text-slate-400" />
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Account Security
              </h2>
            </div>

            {!profile.isAuthenticated ? (
              <div className="text-xs text-slate-500 space-y-3">
                <p>
                  Sign in with Google to sync your portfolio, price alerts, watchlist, and connected Solana wallets.
                </p>
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="w-full py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-700"
                >
                  Sign In with Google
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-start gap-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3 text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Google Authentication Active</div>
                    <div className="text-[11px] opacity-90 mt-0.5 break-all">
                      {profile.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full py-2 text-xs font-semibold rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 transition-colors"
                >
                  Sign Out of Workspace
                </button>
              </div>
            )}
          </section>
        </MotionSection>
      </div>

      <CoinGeckoAttribution />
    </div>
  );
};
