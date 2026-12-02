import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronUp, ExternalLink, ShieldCheck, Wallet, X } from 'lucide-react';

interface SolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
}

declare global {
  interface Window {
    phantom?: { solana?: SolanaProvider };
    solflare?: SolanaProvider;
    backpack?: SolanaProvider;
    solana?: SolanaProvider;
  }
}

interface SolanaConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnect: (payload: {
    address: string;
    label: string;
    provider: 'Phantom' | 'Solflare' | 'Backpack' | 'WatchOnly';
  }) => Promise<void>;
}

const SAMPLE_WALLETS = [
  {
    label: 'Jito Mainnet Reserve',
    address: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
  },
  {
    label: 'Solana Foundation Stake',
    address: 'GThUX1Atko4tqhN2NaiTazWSeFWMuiUiswQ4eT5v9J72',
  },
];

const WalletBrandGlyph: React.FC<{ name: string }> = ({ name }) => {
  if (name === 'Phantom') {
    return (
      <span className="w-7 h-7 rounded-full bg-indigo-500 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white" aria-hidden="true">
          <path d="M12 3C7.2 3 4 6.6 4 11.4c0 3.7 1.8 7.5 4.4 8.7 1.4.6 2.5-.5 2.7-1.6.1-.4.4-.6.8-.6h.2c.4 0 .7.2.8.6.2 1.1 1.3 2.2 2.7 1.6C18.2 18.9 20 15.1 20 11.4 20 6.6 16.8 3 12 3Zm-2.5 8.2a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Zm5 0a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Z" />
        </svg>
      </span>
    );
  }
  if (name === 'Solflare') {
    return (
      <span className="w-7 h-7 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-4 h-4 text-amber-400 fill-current" aria-hidden="true">
          <path d="M12 2l2.2 5.8L20 6l-3.8 5 5.8 1-5.8 1L20 18l-5.8-1.8L12 22l-2.2-5.8L4 18l3.8-5L2 12l5.8-1L4 6l5.8 1.8L12 2Z" />
        </svg>
      </span>
    );
  }
  if (name === 'Backpack') {
    return (
      <span className="w-7 h-7 rounded-lg bg-rose-500 flex items-center justify-center shrink-0">
        <span className="text-[11px] font-display font-bold text-white">B</span>
      </span>
    );
  }
  if (name === 'Ledger') {
    return (
      <span className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
        <span className="text-[11px] font-mono font-bold text-white">L</span>
      </span>
    );
  }
  return (
    <span className="w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0">
      <Wallet className="w-3.5 h-3.5 text-blue-400" />
    </span>
  );
};

export const SolanaConnectModal: React.FC<SolanaConnectModalProps> = ({
  isOpen,
  onClose,
  onConnect,
}) => {
  const [detected, setDetected] = useState<{
    phantom: boolean;
    solflare: boolean;
    backpack: boolean;
  }>({ phantom: false, solflare: false, backpack: false });

  const [viewMode, setViewMode] = useState<'welcome' | 'options'>('welcome');
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  const [manualAddress, setManualAddress] = useState('');
  const [manualLabel, setManualLabel] = useState('');
  const [error, setError] = useState('');
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setViewMode('welcome');
    setShowMoreOptions(false);
    setDetected({
      phantom: Boolean(window.phantom?.solana?.isPhantom || window.solana?.isPhantom),
      solflare: Boolean(window.solflare?.isSolflare),
      backpack: Boolean(window.backpack),
    });
  }, [isOpen]);

  async function handleExtensionConnect(
    providerName: 'Phantom' | 'Solflare' | 'Backpack'
  ): Promise<void> {
    setError('');
    const provider =
      providerName === 'Phantom'
        ? window.phantom?.solana || (window.solana?.isPhantom ? window.solana : undefined)
        : providerName === 'Solflare'
          ? window.solflare
          : window.backpack;

    if (!provider) {
      setShowMoreOptions(true);
      setError(
        `${providerName} extension was not detected in this browser. Paste any Solana public address below to inspect live balances.`
      );
      return;
    }

    setConnecting(true);
    try {
      const resp = await provider.connect();
      const pubkey = resp.publicKey.toString();
      await onConnect({
        address: pubkey,
        label: `${providerName} Wallet`,
        provider: providerName,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to connect ${providerName}`);
    } finally {
      setConnecting(false);
    }
  }

  async function handleGetStarted(): Promise<void> {
    if (detected.phantom) {
      await handleExtensionConnect('Phantom');
      return;
    }
    if (detected.solflare) {
      await handleExtensionConnect('Solflare');
      return;
    }
    if (detected.backpack) {
      await handleExtensionConnect('Backpack');
      return;
    }
    setViewMode('options');
  }

  async function handleManualSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError('');
    if (!manualAddress.trim()) {
      setError('Enter a valid Solana wallet address.');
      return;
    }
    setConnecting(true);
    try {
      await onConnect({
        address: manualAddress.trim(),
        label: manualLabel.trim() || 'Watched Solana Wallet',
        provider: 'WatchOnly',
      });
      setManualAddress('');
      setManualLabel('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Solana address');
    } finally {
      setConnecting(false);
    }
  }

  const primaryWallets = [
    { name: 'Phantom' as const, isDetected: detected.phantom },
    { name: 'Solflare' as const, isDetected: detected.solflare },
    { name: 'Backpack' as const, isDetected: detected.backpack },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-[390px] rounded-2xl bg-[#101322] border border-slate-800/90 text-white shadow-2xl overflow-hidden p-6 sm:p-7"
          >
            {/* Top-right Circular Close Button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close wallet modal"
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <AnimatePresence mode="wait">
              {viewMode === 'welcome' ? (
                <motion.div
                  key="wallet-welcome"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="pt-4 pb-1 flex flex-col items-center text-center"
                >
                  <h2 className="text-xl font-display font-bold leading-snug max-w-[260px]">
                    You&apos;ll need a wallet on Solana to continue
                  </h2>

                  {/* Gradient-Ring Centered Wallet Emblem */}
                  <div className="my-8 w-24 h-24 rounded-full p-[1.5px] bg-gradient-to-tr from-indigo-500 via-cyan-400 to-emerald-400 shadow-[0_0_32px_-8px_rgba(59,130,246,0.45)]">
                    <div className="w-full h-full rounded-full bg-[#101322] flex items-center justify-center">
                      <Wallet className="w-9 h-9 text-blue-400" />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={connecting}
                    onClick={handleGetStarted}
                    className="btn-primary w-full py-3 px-4 rounded-xl text-sm"
                  >
                    {connecting ? 'Connecting...' : 'Get started'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewMode('options')}
                    className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
                  >
                    <span>Already have a wallet? View options</span>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key="wallet-options"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="pt-3"
                >
                  <h2 className="text-xl font-display font-bold leading-snug text-center max-w-[250px] mx-auto mb-6">
                    Connect a wallet on Solana to continue
                  </h2>

                  {/* Installed / Standard Wallet Adapter Rows */}
                  <div className="space-y-1">
                    {primaryWallets.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        disabled={connecting}
                        onClick={() => handleExtensionConnect(item.name)}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-[#191E34] flex items-center justify-between transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <WalletBrandGlyph name={item.name} />
                          <span className="text-sm font-medium text-white">{item.name}</span>
                        </div>
                        <span className="text-xs text-slate-400">
                          {item.isDetected ? (
                            <span className="text-emerald-400 font-medium">Detected</span>
                          ) : (
                            'Extension'
                          )}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Expandable Public Address / Watch-Only Inspector */}
                  {showMoreOptions && (
                    <div className="mt-4 pt-4 border-t border-slate-800/80 space-y-3">
                      <form onSubmit={handleManualSubmit} className="space-y-2.5">
                        <input
                          type="text"
                          value={manualLabel}
                          onChange={(e) => setManualLabel(e.target.value)}
                          placeholder="Wallet label (e.g. Main Treasury)"
                          className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#0A0D16] border border-slate-800 text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                        />
                        <input
                          type="text"
                          value={manualAddress}
                          onChange={(e) => setManualAddress(e.target.value)}
                          placeholder="Paste Solana Base58 public address..."
                          className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl bg-[#0A0D16] border border-slate-800 text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                        />

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          <span>Quick test:</span>
                          {SAMPLE_WALLETS.map((sample) => (
                            <button
                              key={sample.address}
                              type="button"
                              onClick={() => {
                                setManualAddress(sample.address);
                                setManualLabel(sample.label);
                              }}
                              className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 underline"
                            >
                              {sample.label}
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          ))}
                        </div>

                        <button
                          type="submit"
                          disabled={connecting}
                          className="btn-primary w-full py-2.5 px-4 rounded-xl text-xs"
                        >
                          {connecting ? 'Connecting...' : 'Track Public Address'}
                        </button>
                      </form>

                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          Read-only public key inspection. Private keys are never requested.
                        </span>
                      </div>
                    </div>
                  )}

                  {error && (
                    <p className="mt-3 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                      {error}
                    </p>
                  )}

                  {/* Bottom Toggle (More / Less options + Back) */}
                  <div className="mt-5 flex items-center justify-between text-xs text-slate-300">
                    <button
                      type="button"
                      onClick={() => setViewMode('welcome')}
                      className="text-slate-400 hover:text-white transition-colors"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMoreOptions((v) => !v)}
                      className="inline-flex items-center gap-1.5 font-medium hover:text-white transition-colors"
                    >
                      <span>{showMoreOptions ? 'Less options' : 'More options'}</span>
                      {showMoreOptions ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
