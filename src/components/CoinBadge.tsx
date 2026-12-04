import React, { useId, useState } from 'react';
import { sanitizeMediaUrl } from '../utils/safeUrl';

interface CoinLogoProps {
  src?: string;
  symbol: string;
  name?: string;
  size?: 'sm' | 'md' | 'lg';
}

const PALETTES = [
  'bg-blue-600/20 text-blue-400 border-blue-500/30',
  'bg-emerald-600/20 text-emerald-400 border-emerald-500/30',
  'bg-amber-600/20 text-amber-400 border-amber-500/30',
  'bg-teal-600/20 text-teal-400 border-teal-500/30',
  'bg-indigo-600/20 text-indigo-400 border-indigo-500/30',
];

export const CoinLogo: React.FC<CoinLogoProps> = ({ src, symbol, name, size = 'md' }) => {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'sm' ? 'w-6 h-6 text-[10px]' : size === 'lg' ? 'w-10 h-10 text-sm' : 'w-8 h-8 text-xs';

  const safeSymbol = (symbol || '?').trim() || '?';
  const colorClass = PALETTES[safeSymbol.charCodeAt(0) % PALETTES.length];
  const safeSrc = sanitizeMediaUrl(src);

  if (!safeSrc || failed) {
    return (
      <span
        className={`${dims} ${colorClass} inline-flex items-center justify-center rounded-full border font-mono font-semibold uppercase shrink-0`}
        aria-label={name || safeSymbol}
      >
        {safeSymbol.slice(0, 3)}
      </span>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={name || symbol}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dims} rounded-full object-cover bg-slate-800 shrink-0`}
    />
  );
};

interface SparklineProps {
  prices?: number[];
  positive?: boolean;
  width?: number;
  height?: number;
  area?: boolean;
  tone?: 'emerald' | 'blue';
  className?: string;
}

export const MiniSparkline: React.FC<SparklineProps> = ({
  prices,
  positive = true,
  width = 112,
  height = 32,
  area = false,
  tone = 'emerald',
  className = '',
}) => {
  const gradId = useId();

  if (!prices || prices.length < 2) {
    return <div style={{ width, height }} className={`opacity-30 border-b border-slate-700 ${className}`} />;
  }

  const sampled =
    prices.length > 28
      ? prices.filter((_, idx) => idx % Math.ceil(prices.length / 28) === 0 || idx === prices.length - 1)
      : prices;

  const min = Math.min(...sampled);
  const max = Math.max(...sampled);
  const range = max - min || 1;
  const pad = 2;

  const coords = sampled.map((val, i) => {
    const x = (i / (sampled.length - 1)) * (width - pad * 2) + pad;
    const y = height - pad - ((val - min) / range) * (height - pad * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  const linePoints = coords.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x},${height} L ${coords.map((p) => `${p.x},${p.y}`).join(' L ')} L ${coords[coords.length - 1].x},${height} Z`
      : '';

  const stroke = positive ? (tone === 'blue' ? '#3B82F6' : '#10B981') : '#EF4444';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`overflow-visible ${className}`}
    >
      {area && (
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>
      )}
      {area && areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={linePoints}
      />
    </svg>
  );
};

export const CoinGeckoAttribution: React.FC<{ className?: string }> = ({ className = '' }) => (
  <footer
    className={`flex flex-wrap items-center justify-between gap-4 pt-6 mt-8 border-t border-slate-200 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 ${className}`}
  >
    <div className="flex items-center gap-2">
      <span>CryptoPulse Analytics</span>
      <span aria-hidden="true">·</span>
      <a
        href="https://www.coingecko.com/en/api"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-slate-700 dark:text-slate-300 hover:text-blue-500 transition-colors"
      >
        Data by CoinGecko API
      </a>
    </div>
    <div className="flex items-center gap-3">
      <span>Solana Mainnet-Beta RPC</span>
      <span aria-hidden="true">·</span>
      <span>Real-Time WebSocket Stream</span>
    </div>
  </footer>
);
