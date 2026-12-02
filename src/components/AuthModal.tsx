import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, ArrowRight, Loader2, ShieldCheck, Wallet, X } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { api, setAuthToken } from '../services/api';
import { UserProfile } from '../types/crypto';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile, token: string) => void;
  onSwitchToSolanaWallet?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
  onSwitchToSolanaWallet,
}) => {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleGoogleSignIn(): Promise<void> {
    setError('');
    setLoading(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const token = await credential.user.getIdToken();
      setAuthToken(token);
      const { user } = await api.getMe();
      onAuthenticated(user, token);
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in popup was closed before completing authentication.');
      } else {
        setError(err instanceof Error ? err.message : 'Google Sign-In failed');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-2xl bg-[#10141F] border border-slate-800/90 text-white shadow-[0_24px_60px_-15px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 pt-6 pb-5 border-b border-slate-800/80 bg-gradient-to-b from-slate-900/60 to-transparent flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-gradient-to-b from-blue-500 to-blue-600 border border-blue-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] flex items-center justify-center shrink-0">
                  <Activity className="w-5 h-5 text-white" />
                </span>
                <div>
                  <h2 className="text-lg font-display font-bold tracking-tight text-white">
                    Sign In to CryptoPulse
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Sync your watchlist, price alerts, portfolio, and Solana wallets.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sign in dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm inline-flex items-center justify-center gap-2.5 transition-all active:scale-[0.99] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                    <span>Connecting Google Account...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                    <ArrowRight className="w-4 h-4 text-slate-500" />
                  </>
                )}
              </button>

              {onSwitchToSolanaWallet && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-800" />
                    <span className="px-3 text-[11px] text-slate-500">or connect Web3</span>
                    <div className="flex-grow border-t border-slate-800" />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSwitchToSolanaWallet();
                    }}
                    className="w-full py-2.5 px-4 rounded-xl border border-slate-800 bg-[#151B27] hover:bg-[#1C2333] hover:border-emerald-500/40 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                  >
                    <Wallet className="w-4 h-4 text-emerald-400" />
                    <span>Connect Solana Wallet (Phantom / Solflare)</span>
                  </button>
                </>
              )}

              <div className="pt-1 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>Verified session token · PostgreSQL workspace persistence</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
