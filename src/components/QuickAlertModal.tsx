import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BellRing, X } from 'lucide-react';
import { AlertCondition, AlertFrequency, CurrencyCode, MarketCoin } from '../types/crypto';
import { formatCurrency } from '../utils/formatters';
import { CoinLogo } from './CoinBadge';

interface QuickAlertModalProps {
  coin: MarketCoin | null;
  currency: CurrencyCode;
  onClose: () => void;
  onCreateAlert: (payload: {
    coinId: string;
    symbol: string;
    name: string;
    targetPrice: number;
    currency: CurrencyCode;
    condition: AlertCondition;
    frequency: AlertFrequency;
  }) => Promise<void>;
}

export const QuickAlertModal: React.FC<QuickAlertModalProps> = ({
  coin,
  currency,
  onClose,
  onCreateAlert,
}) => {
  const [targetPrice, setTargetPrice] = useState('');
  const [condition, setCondition] = useState<AlertCondition>('ABOVE');
  const [frequency, setFrequency] = useState<AlertFrequency>('ONE_TIME');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const livePrice = coin?.current_price || 0;

  function formatEditableTarget(val: number): string {
    if (currency === 'btc') return val.toFixed(6);
    return val >= 1 ? val.toFixed(2) : val.toFixed(5);
  }

  useEffect(() => {
    if (coin) {
      const target = livePrice * 1.05;
      setTargetPrice(formatEditableTarget(target));
      setCondition('ABOVE');
      setFrequency('ONE_TIME');
      setError('');
    }
  }, [coin?.id, currency]);

  function applyOffset(pct: number): void {
    if (!coin) return;
    const val = livePrice * (1 + pct / 100);
    setTargetPrice(formatEditableTarget(val));
    setCondition(pct >= 0 ? 'ABOVE' : 'BELOW');
    setError('');
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!coin) return;
    const num = parseFloat(targetPrice);
    if (!num || num <= 0) {
      setError('Enter a valid target price greater than 0.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onCreateAlert({
        coinId: coin.id,
        symbol: (coin.symbol || '').toUpperCase(),
        name: coin.name || coin.id,
        targetPrice: num,
        currency,
        condition,
        frequency,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save price alert.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {coin && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md rounded-2xl bg-[#111521] border border-slate-800 text-white shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CoinLogo src={coin.image} symbol={coin.symbol} name={coin.name} size="sm" />
                <div>
                  <h2 className="text-sm font-display font-semibold">
                    {coin.name} ({(coin.symbol || '').toUpperCase()})
                  </h2>
                  <p className="text-xs font-mono text-slate-400">
                    Current {formatCurrency(livePrice, currency)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close alert modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  Target Price ({(currency || 'usd').toUpperCase()})
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base font-mono font-semibold rounded-lg bg-[#0B0E14] border border-slate-800 text-white focus:outline-none focus:border-emerald-500"
                />
                <div className="grid grid-cols-4 gap-2 mt-2.5">
                  {[-10, -5, 5, 10].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyOffset(pct)}
                      className={`py-1.5 text-xs font-mono rounded-lg border transition-colors ${
                        pct > 0
                          ? 'border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10'
                          : 'border-rose-500/30 text-rose-400 hover:bg-rose-500/10'
                      }`}
                    >
                      {pct > 0 ? `+${pct}%` : `${pct}%`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Condition</label>
                  <div className="flex gap-1 p-1 rounded-lg bg-[#0B0E14]">
                    {(['ABOVE', 'BELOW'] as AlertCondition[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCondition(c)}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md ${
                          condition === c ? 'bg-slate-800 text-white' : 'text-slate-400'
                        }`}
                      >
                        {c === 'ABOVE' ? 'Above' : 'Below'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Frequency</label>
                  <div className="flex gap-1 p-1 rounded-lg bg-[#0B0E14]">
                    {(['ONE_TIME', 'REPEAT'] as AlertFrequency[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFrequency(f)}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md ${
                          frequency === f ? 'bg-slate-800 text-white' : 'text-slate-400'
                        }`}
                      >
                        {f === 'ONE_TIME' ? 'One-Time' : 'Repeat'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {Number(targetPrice) > 0 && (
                <p className="text-xs text-slate-400 leading-relaxed">
                  You will receive a{' '}
                  <span className="text-slate-200 font-medium">
                    {frequency === 'ONE_TIME' ? 'one-time' : 'repeat'}
                  </span>{' '}
                  notification when the price of 1 {(coin.symbol || '').toUpperCase()}{' '}
                  {condition === 'ABOVE' ? 'rises above' : 'drops below'}{' '}
                  <span className="font-mono text-white">
                    {formatCurrency(Number(targetPrice), currency)}
                  </span>
                  .
                </p>
              )}

              {error && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn-emerald w-full py-2.5 px-4 rounded-xl text-sm whitespace-nowrap shrink-0"
              >
                <BellRing className="w-4 h-4" />
                {submitting ? 'Saving Alert...' : '+ Add Price Alert'}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
