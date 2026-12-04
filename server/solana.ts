import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import { recordApiLog } from '../src/db/reports.ts';
import type {
  SolanaTokenHolding,
  SolanaTxRecord,
  SolanaWalletPortfolio,
} from '../src/types/crypto.ts';
import {
  getMarketCoins,
  getSimplePrices,
  getSolanaTokenMeta,
  getSolanaTokenPrices,
} from './coingecko.ts';

const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

function getSolanaRpcCandidates(): string[] {
  const candidates = [
    process.env.SOLANA_RPC_URL?.trim(),
    process.env.SOLANA_GATEKEEPER_RPC_URL?.trim(),
    'https://api.mainnet-beta.solana.com',
    'https://solana-rpc.publicnode.com',
  ].filter((u): u is string => Boolean(u));
  return Array.from(new Set(candidates));
}

function formatRpcSource(rpcUrl: string): string {
  if (rpcUrl.includes('beta.helius-rpc.com')) return 'Helius Gatekeeper RPC';
  if (rpcUrl.includes('helius-rpc.com')) return 'Helius Mainnet RPC';
  if (rpcUrl.includes('mainnet-beta.solana.com')) return 'Solana Mainnet-Beta RPC';
  if (rpcUrl.includes('publicnode.com')) return 'PublicNode Mainnet RPC';
  return 'Custom Solana RPC';
}

interface KnownSplTokenMeta {
  coinId: string;
  symbol: string;
  name: string;
  image?: string;
}

const KNOWN_SPL_TOKENS: Record<string, KnownSplTokenMeta> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    coinId: 'usd-coin',
    symbol: 'USDC',
    name: 'USD Coin',
  },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
    coinId: 'tether',
    symbol: 'USDT',
    name: 'Tether USD',
  },
  So11111111111111111111111111111111111111112: {
    coinId: 'solana',
    symbol: 'wSOL',
    name: 'Wrapped SOL',
  },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
    coinId: 'jupiter-exchange-solana',
    symbol: 'JUP',
    name: 'Jupiter',
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    coinId: 'bonk',
    symbol: 'BONK',
    name: 'Bonk',
  },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: {
    coinId: 'dogwifcoin',
    symbol: 'WIF',
    name: 'dogwifhat',
  },
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: {
    coinId: 'pyth-network',
    symbol: 'PYTH',
    name: 'Pyth Network',
  },
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: {
    coinId: 'jito-governance-token',
    symbol: 'JTO',
    name: 'Jito',
  },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: {
    coinId: 'msol',
    symbol: 'mSOL',
    name: 'Marinade Staked SOL',
  },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: {
    coinId: 'jito-staked-sol',
    symbol: 'JitoSOL',
    name: 'Jito Staked SOL',
  },
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: {
    coinId: 'blazestake-staked-sol',
    symbol: 'bSOL',
    name: 'BlazeStake Staked SOL',
  },
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': {
    coinId: 'raydium',
    symbol: 'RAY',
    name: 'Raydium',
  },
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: {
    coinId: 'orca',
    symbol: 'ORCA',
    name: 'Orca',
  },
  rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: {
    coinId: 'render-token',
    symbol: 'RENDER',
    name: 'Render',
  },
  '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr': {
    coinId: 'popcat',
    symbol: 'POPCAT',
    name: 'Popcat',
  },
  ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY: {
    coinId: 'moo-deng',
    symbol: 'MOODENG',
    name: 'Moo Deng',
  },
  '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv': {
    coinId: 'pudgy-penguins',
    symbol: 'PENGU',
    name: 'Pudgy Penguins',
  },
  '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN': {
    coinId: 'official-trump',
    symbol: 'TRUMP',
    name: 'Official Trump',
  },
  KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS: {
    coinId: 'kamino',
    symbol: 'KMNO',
    name: 'Kamino',
  },
  DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7: {
    coinId: 'drift-protocol',
    symbol: 'DRIFT',
    name: 'Drift Protocol',
  },
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': {
    coinId: 'paypal-usd',
    symbol: 'PYUSD',
    name: 'PayPal USD',
  },
  HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: {
    coinId: 'euro-coin',
    symbol: 'EURC',
    name: 'EURC',
  },
  hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux: {
    coinId: 'helium',
    symbol: 'HNT',
    name: 'Helium',
  },
  MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5: {
    coinId: 'cat-in-a-dogs-world',
    symbol: 'MEW',
    name: 'cat in a dogs world',
  },
};

export function isValidSolanaAddress(address: string): boolean {
  try {
    const pk = new PublicKey(address.trim());
    return PublicKey.isOnCurve(pk.toBytes()) || Boolean(pk.toBase58());
  } catch {
    return false;
  }
}

export async function fetchLiveSolanaSlot(): Promise<number | null> {
  const rpcs = getSolanaRpcCandidates();
  for (const rpcUrl of rpcs) {
    try {
      const connection = new Connection(rpcUrl, 'confirmed');
      const slot = await connection.getSlot();
      return Number(slot);
    } catch {
      // Try next RPC candidate
    }
  }
  return null;
}

function sanitizeRpcError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Solana RPC request failed';
  return raw.replace(/([?&](?:api[-_]?key|key|token|secret)=)[^&\s]+/gi, '$1[REDACTED]');
}

async function querySolanaChain(pubkey: PublicKey) {
  const rpcs = getSolanaRpcCandidates();
  let lastError: unknown;

  for (const rpcUrl of rpcs) {
    const startedAt = Date.now();
    try {
      const wsEndpoint =
        rpcUrl === process.env.SOLANA_RPC_URL?.trim()
          ? process.env.SOLANA_WS_URL?.trim() || undefined
          : undefined;
      const connection = new Connection(rpcUrl, {
        commitment: 'confirmed',
        ...(wsEndpoint ? { wsEndpoint } : {}),
      });
      const [lamports, slot, tokenAccountsV1, tokenAccounts2022, signatures] = await Promise.all([
        connection.getBalance(pubkey),
        connection.getSlot(),
        connection.getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_PROGRAM_ID }),
        connection
          .getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_2022_PROGRAM_ID })
          .catch(() => ({ value: [] })),
        connection.getSignaturesForAddress(pubkey, { limit: 8 }).catch(() => []),
      ]);
      void recordApiLog({
        service: 'solana-rpc',
        endpoint: formatRpcSource(rpcUrl),
        status: 'ok',
        statusCode: 200,
        latencyMs: Date.now() - startedAt,
      });
      return {
        rpcUrl,
        lamports,
        slot,
        tokenAccountsV1,
        tokenAccounts2022,
        signatures,
      };
    } catch (err) {
      lastError = err;
      void recordApiLog({
        service: 'solana-rpc',
        endpoint: formatRpcSource(rpcUrl),
        status: 'error',
        statusCode: 502,
        latencyMs: Date.now() - startedAt,
        errorMessage: sanitizeRpcError(err),
      });
    }
  }

  throw new Error(sanitizeRpcError(lastError));
}

export async function fetchSolanaWalletPortfolio(address: string): Promise<SolanaWalletPortfolio> {
  const trimmed = address.trim();
  let pubkey: PublicKey;
  try {
    pubkey = new PublicKey(trimmed);
  } catch {
    throw new Error('INVALID_SOLANA_ADDRESS');
  }

  const { rpcUrl, lamports, slot, tokenAccountsV1, tokenAccounts2022, signatures } =
    await querySolanaChain(pubkey);

  const solBalance = Number(lamports) / LAMPORTS_PER_SOL;
  const allAccounts = [...tokenAccountsV1.value, ...tokenAccounts2022.value];

  interface ParsedTokenRow {
    mint: string;
    amount: number;
    decimals: number;
  }

  const aggregated = new Map<string, ParsedTokenRow>();
  for (const item of allAccounts) {
    const parsedInfo = (
      item.account.data as {
        parsed?: {
          info?: {
            mint?: string;
            tokenAmount?: { uiAmount?: number | null; decimals?: number };
          };
        };
      }
    )?.parsed?.info;

    const mint = parsedInfo?.mint;
    const uiAmount = parsedInfo?.tokenAmount?.uiAmount ?? 0;
    const decimals = parsedInfo?.tokenAmount?.decimals ?? 0;
    if (!mint || !uiAmount || uiAmount <= 0) continue;

    const prev = aggregated.get(mint);
    if (prev) {
      prev.amount += uiAmount;
    } else {
      aggregated.set(mint, { mint, amount: uiAmount, decimals });
    }
  }

  // Gather CoinGecko IDs + SPL mint addresses for live pricing
  const allMints = Array.from(aggregated.keys());
  const coinIdsToPrice = new Set<string>(['solana', 'bitcoin']);
  for (const mint of allMints) {
    const meta = KNOWN_SPL_TOKENS[mint];
    if (meta) {
      coinIdsToPrice.add(meta.coinId);
    }
  }

  const [{ coins: marketLookup }, { prices: simplePrices }, contractPrices] = await Promise.all([
    getMarketCoins({ ids: Array.from(coinIdsToPrice).join(','), perPage: 50 }),
    getSimplePrices(Array.from(coinIdsToPrice)),
    getSolanaTokenPrices(allMints),
  ]);

  // Best-effort metadata lookup via CoinGecko contract endpoint for up to 3 unknown priced SPL tokens
  const unknownPricedMints = allMints
    .filter((mint) => !KNOWN_SPL_TOKENS[mint] && contractPrices[mint])
    .slice(0, 3);
  const fetchedMetaMap = new Map<string, KnownSplTokenMeta>();
  if (unknownPricedMints.length > 0) {
    const metaResults = await Promise.all(
      unknownPricedMints.map(async (mint) => ({ mint, meta: await getSolanaTokenMeta(mint) }))
    );
    for (const { mint, meta } of metaResults) {
      if (meta) fetchedMetaMap.set(mint, meta);
    }
  }

  const marketById = new Map(marketLookup.map((c) => [c.id, c]));
  const btcTick = simplePrices['bitcoin'];
  const solTick = simplePrices['solana'];
  const btcMarketUsd = marketById.get('bitcoin')?.current_price ?? 0;
  const eurPerUsd =
    btcTick?.priceUsd && btcTick.priceEur
      ? btcTick.priceEur / btcTick.priceUsd
      : solTick?.priceUsd && solTick.priceEur
        ? solTick.priceEur / solTick.priceUsd
        : 0;
  const btcPerUsd =
    btcTick?.priceUsd && btcTick.priceBtc
      ? btcTick.priceBtc / btcTick.priceUsd
      : solTick?.priceUsd && solTick.priceBtc
        ? solTick.priceBtc / solTick.priceUsd
        : btcMarketUsd > 0
          ? 1 / btcMarketUsd
          : 0;

  const holdings: SolanaTokenHolding[] = [];

  // 1. Native SOL holding
  const solMarket = marketById.get('solana');
  const solPriceUsd = solTick?.priceUsd ?? solMarket?.current_price ?? 0;
  const solPriceEur = solTick?.priceEur ?? solPriceUsd * eurPerUsd;
  const solPriceBtc = solTick?.priceBtc ?? solPriceUsd * btcPerUsd;

  holdings.push({
    mint: 'SOL_NATIVE',
    coinId: 'solana',
    symbol: 'SOL',
    name: 'Solana',
    image: solMarket?.image,
    amount: solBalance,
    decimals: 9,
    priceUsd: solPriceUsd,
    priceEur: solPriceEur,
    priceBtc: solPriceBtc,
    valueUsd: solBalance * solPriceUsd,
    valueEur: solBalance * solPriceEur,
    valueBtc: solBalance * solPriceBtc,
    change1h: solMarket?.price_change_percentage_1h_in_currency ?? null,
    change24h: solMarket?.price_change_percentage_24h ?? solTick?.change24hPct ?? null,
    isNativeSol: true,
  });

  // 2. SPL Token holdings
  for (const token of aggregated.values()) {
    const meta = KNOWN_SPL_TOKENS[token.mint] || fetchedMetaMap.get(token.mint);
    const market = meta ? marketById.get(meta.coinId) : undefined;
    const simple = meta ? simplePrices[meta.coinId] : undefined;
    const contract = contractPrices[token.mint];

    const priceUsd = contract?.usd ?? simple?.priceUsd ?? market?.current_price ?? 0;
    const priceEur = contract?.eur ?? simple?.priceEur ?? priceUsd * eurPerUsd;
    const priceBtc = contract?.btc ?? simple?.priceBtc ?? priceUsd * btcPerUsd;

    holdings.push({
      mint: token.mint,
      coinId: meta?.coinId,
      symbol: meta?.symbol || `${token.mint.slice(0, 4)}...${token.mint.slice(-3)}`,
      name: meta?.name || `SPL Token (${token.mint.slice(0, 6)})`,
      image: meta?.image || market?.image,
      amount: token.amount,
      decimals: token.decimals,
      priceUsd,
      priceEur,
      priceBtc,
      valueUsd: token.amount * priceUsd,
      valueEur: token.amount * priceEur,
      valueBtc: token.amount * priceBtc,
      change1h: market?.price_change_percentage_1h_in_currency ?? null,
      change24h:
        contract?.change24h ??
        market?.price_change_percentage_24h ??
        simple?.change24hPct ??
        null,
    });
  }

  holdings.sort((a, b) => b.valueUsd - a.valueUsd || b.amount - a.amount);
  const totalValueUsd = holdings.reduce((acc, h) => acc + h.valueUsd, 0);
  const totalValueEur = holdings.reduce((acc, h) => acc + (h.valueEur ?? h.valueUsd * eurPerUsd), 0);
  const totalValueBtc = holdings.reduce((acc, h) => acc + (h.valueBtc ?? h.valueUsd * btcPerUsd), 0);

  const recentTransactions: SolanaTxRecord[] = signatures.map((sig) => ({
    signature: sig.signature,
    slot: Number(sig.slot),
    blockTime: sig.blockTime != null ? Number(sig.blockTime) : null,
    status: sig.err ? 'failed' : 'confirmed',
    memo: sig.memo ?? null,
  }));

  return {
    address: pubkey.toBase58(),
    network: 'mainnet-beta',
    solBalance,
    totalValueUsd,
    totalValueEur,
    totalValueBtc,
    holdings,
    recentTransactions,
    slot: Number(slot),
    fetchedAt: new Date().toISOString(),
    rpcSource: formatRpcSource(rpcUrl),
  };
}

export interface SolanaMintOnChainDiagnostics {
  verifiedMint: boolean;
  decimals: number | null;
  totalSupply: number | null;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  top10ConcentrationPct: number | null;
  top1HolderPct: number | null;
  lastTxAt: string | null;
  minutesSinceLastTx: number | null;
  recentTxSampleCount: number;
  rpcSource: string;
}

export async function inspectSolanaTokenOnChain(
  mintAddress: string
): Promise<SolanaMintOnChainDiagnostics> {
  const trimmed = mintAddress.trim();
  let pubkey: PublicKey;
  try {
    pubkey = new PublicKey(trimmed);
  } catch {
    return {
      verifiedMint: false,
      decimals: null,
      totalSupply: null,
      mintAuthorityActive: null,
      freezeAuthorityActive: null,
      top10ConcentrationPct: null,
      top1HolderPct: null,
      lastTxAt: null,
      minutesSinceLastTx: null,
      recentTxSampleCount: 0,
      rpcSource: 'Invalid Mint Address',
    };
  }

  const rpcs = getSolanaRpcCandidates();
  for (const rpcUrl of rpcs) {
    const startedAt = Date.now();
    try {
      const connection = new Connection(rpcUrl, 'confirmed');
      const [parsedAcct, largestRes, sigs] = await Promise.all([
        connection.getParsedAccountInfo(pubkey),
        connection.getTokenLargestAccounts(pubkey).catch(() => null),
        connection.getSignaturesForAddress(pubkey, { limit: 10 }).catch(() => []),
      ]);

      const parsedData = (
        parsedAcct.value?.data as {
          parsed?: {
            type?: string;
            info?: {
              decimals?: number;
              supply?: string;
              mintAuthority?: string | null;
              freezeAuthority?: string | null;
            };
          };
        } | null
      )?.parsed;

      const isMint = parsedData?.type === 'mint';
      const info = parsedData?.info;
      const decimals = typeof info?.decimals === 'number' ? info.decimals : null;
      const rawSupply = info?.supply ? Number(info.supply) : null;
      const totalSupply =
        rawSupply !== null && decimals !== null
          ? rawSupply / Math.pow(10, decimals)
          : null;

      let top10ConcentrationPct: number | null = null;
      let top1HolderPct: number | null = null;
      if (largestRes?.value && totalSupply && totalSupply > 0) {
        const amounts = largestRes.value
          .map((a) => Number(a.uiAmount ?? 0))
          .filter((n) => Number.isFinite(n) && n > 0);
        if (amounts.length > 0) {
          const top10Sum = amounts.slice(0, 10).reduce((s, v) => s + v, 0);
          top10ConcentrationPct = Number(Math.min(100, (top10Sum / totalSupply) * 100).toFixed(2));
          top1HolderPct = Number(Math.min(100, (amounts[0] / totalSupply) * 100).toFixed(2));
        }
      }

      const latestBlockTime = sigs[0]?.blockTime ? Number(sigs[0].blockTime) * 1000 : null;
      const lastTxAt = latestBlockTime ? new Date(latestBlockTime).toISOString() : null;
      const minutesSinceLastTx = latestBlockTime
        ? Math.max(0, Math.round((Date.now() - latestBlockTime) / 60_000))
        : null;

      void recordApiLog({
        service: 'solana-rpc',
        endpoint: `mint-inspect:${formatRpcSource(rpcUrl)}`,
        status: 'ok',
        statusCode: 200,
        latencyMs: Date.now() - startedAt,
      });

      return {
        verifiedMint: isMint,
        decimals,
        totalSupply,
        mintAuthorityActive: info ? Boolean(info.mintAuthority) : null,
        freezeAuthorityActive: info ? Boolean(info.freezeAuthority) : null,
        top10ConcentrationPct,
        top1HolderPct,
        lastTxAt,
        minutesSinceLastTx,
        recentTxSampleCount: sigs.length,
        rpcSource: formatRpcSource(rpcUrl),
      };
    } catch {
      // Try next RPC candidate
    }
  }

  return {
    verifiedMint: false,
    decimals: null,
    totalSupply: null,
    mintAuthorityActive: null,
    freezeAuthorityActive: null,
    top10ConcentrationPct: null,
    top1HolderPct: null,
    lastTxAt: null,
    minutesSinceLastTx: null,
    recentTxSampleCount: 0,
    rpcSource: 'Solana RPC Unavailable',
  };
}
