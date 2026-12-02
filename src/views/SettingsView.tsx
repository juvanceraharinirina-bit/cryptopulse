import React, { useEffect, useState } from 'react';
import { Bell, BellRing, Check, Eye, EyeOff, Lock, LogOut, Moon, Sun, UserCheck, Volume2 } from 'lucide-react';
import { CoinGeckoAttribution } from '../components/CoinBadge';
import { AnimatedThreeDots, MotionSection } from '../components/MotionPrimitives';
import { CurrencyCode, UserProfile } from '../types/crypto';
import {
  getBrowserNotificationPermission,
  playAlertChime,
  requestBrowserNotificationPermission,
} from '../utils/alertFeedback';

interface SettingsViewProps {
  profile: UserProfile;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSaveProfile: (updates: Partial<UserProfile>) => Promise<void>;
  onChangePassword: (oldPwd: string, newPwd: string) => Promise<void>;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  theme,
  onToggleTheme,
  onSaveProfile,
  onChangePassword,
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

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [pwdStatus, setPwdStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [desktopPermission, setDesktopPermission] = useState(() =>
    getBrowserNotificationPermission()
  );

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
    setSaving(true);
    setSavedMsg('');
    try {
      await onSaveProfile({
        firstName,
        lastName,
        phone,
        defaultCurrency,
        defaultLanguage,
        xHandle,
        githubUrl,
        superteamUrl,
        bio,
        notificationsEnabled,
        soundEnabled,
      });
      setSavedMsg('Profile preferences saved.');
      setTimeout(() => setSavedMsg(''), 3000);
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setPwdStatus(null);
    if (newPassword !== repeatPassword) {
      setPwdStatus({ type: 'err', text: 'New passwords do not match.' });
      return;
    }
    try {
      await onChangePassword(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      setRepeatPassword('');
      setPwdStatus({ type: 'ok', text: 'Password updated successfully.' });
    } catch (err) {
      setPwdStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update password.',
      });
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
              <img
                src={profile.avatarUrl}
                alt={`${profile.firstName} ${profile.lastName}`}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-slate-700 bg-slate-800"
              />
              <div>
                <h1 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  General Information
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {profile.isAuthenticated
                    ? `Signed in as ${profile.email}`
                    : 'Guest Workspace · Sign in to keep a private account'}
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
            <span className="text-xs text-emerald-500 font-medium flex items-center gap-1">
              {savedMsg && (
                <>
                  <Check className="w-3.5 h-3.5" />
                  {savedMsg}
                </>
              )}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-50"
            >
              {saving ? (
                <>
                  <span>Saving</span>
                  <AnimatedThreeDots variant="wave" size="sm" />
                </>
              ) : (
                'Save All Changes'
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
                <span className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-emerald-500/15 text-emerald-500">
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
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  Enable
                </button>
              )}
            </div>
          </section>

          {/* Change Password */}
          <section className="rounded-xl bg-white dark:bg-[#12161F] border border-slate-200 dark:border-slate-800/90 p-5">
            <div className="flex items-center gap-2 mb-4">
              <Lock className="w-4 h-4 text-slate-400" />
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Account Password
              </h2>
            </div>

            {!profile.isAuthenticated ? (
              <div className="text-xs text-slate-500 space-y-3">
                <p>
                  Sign in or create an account to protect your portfolio, alerts, and connected Solana wallets with a personal password.
                </p>
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="w-full py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-700"
                >
                  Open Sign In / Sign Up
                </button>
              </div>
            ) : (
              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    placeholder="Current password"
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  >
                    {showPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="New password (min 6 chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Repeat new password"
                  value={repeatPassword}
                  onChange={(e) => setRepeatPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />

                {pwdStatus && (
                  <p
                    className={`text-xs ${
                      pwdStatus.type === 'ok' ? 'text-emerald-500' : 'text-rose-500'
                    }`}
                  >
                    {pwdStatus.text}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white"
                >
                  Update Password
                </button>
              </form>
            )}
          </section>
        </MotionSection>
      </div>

      <CoinGeckoAttribution />
    </div>
  );
};
