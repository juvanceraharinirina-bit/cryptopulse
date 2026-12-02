import { CurrencyCode } from '../types/crypto';

export function formatCurrency(value: number | null | undefined, currency: CurrencyCode = 'usd'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (currency === 'btc') {
    if (value === 0) return '0.000000 BTC';
    return `${value < 0.01 ? value.toFixed(6) : value.toFixed(4)} BTC`;
  }
  const symbol = currency === 'eur' ? '€' : '$';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs === 0) return `${symbol}0.00`;
  if (abs >= 1000) {
    return `${sign}${symbol}${abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (abs >= 1) {
    return `${sign}${symbol}${abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (abs >= 0.01) {
    return `${sign}${symbol}${abs.toFixed(4)}`;
  }
  return `${sign}${symbol}${abs.toFixed(6)}`;
}

export function formatCompactCurrency(
  value: number | null | undefined,
  currency: CurrencyCode = 'usd'
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (currency === 'btc') {
    return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} BTC`;
  }
  const symbol = currency === 'eur' ? '€' : '$';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${symbol}${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${symbol}${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${symbol}${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${symbol}${(value / 1e3).toFixed(2)}K`;
  return formatCurrency(value, currency);
}

export function formatSupply(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '∞';
  return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0.00%';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function shortenAddress(address: string, head = 6, tail = 4): string {
  if (!address || address.length <= head + tail + 3) return address;
  return `${address.slice(0, head)}...${address.slice(-tail)}`;
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
