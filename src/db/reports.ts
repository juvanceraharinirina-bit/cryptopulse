import crypto from 'crypto';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { apiLogs, cryptos, marketReports, marketSnapshots, solanaTokenLaunches } from './schema.ts';
import type {
  AiMarketReport,
  ApiLogRecord,
  MarketCoin,
  SolanaPool,
  TokenSurvivalItem,
  TokenSurvivalSummary,
} from '../types/crypto.ts';

function mapReport(row: typeof marketReports.$inferSelect): AiMarketReport {
  return {
    id: row.id,
    userUid: row.userUid,
    title: row.title,
    period: row.period as AiMarketReport['period'],
    focus: row.focus as AiMarketReport['focus'],
    reportDate: row.reportDate,
    marketRegime: row.marketRegime,
    summary: row.summary,
    content: row.content,
    metricsJson: row.metricsJson,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function saveMarketReport(params: {
  userUid: string | null;
  title: string;
  period: '24h' | '7d' | '30d';
  focus: 'global' | 'solana' | 'trending' | 'watchlist';
  reportDate?: string | null;
  marketRegime: string;
  summary: string;
  content: string;
  metricsJson: string;
}): Promise<AiMarketReport> {
  try {
    const id = `rep-${crypto.randomUUID()}`;
    const inserted = await db
      .insert(marketReports)
      .values({
        id,
        userUid: params.userUid,
        title: params.title,
        period: params.period,
        focus: params.focus,
        reportDate: params.reportDate ?? null,
        marketRegime: params.marketRegime,
        summary: params.summary,
        content: params.content,
        metricsJson: params.metricsJson,
      })
      .returning();
    return mapReport(inserted[0]);
  } catch (error) {
    console.error('Database query failed (saveMarketReport):', error);
    throw new Error('Failed to save market report.', { cause: error });
  }
}

export async function getDailyMarketReport(reportDate: string): Promise<AiMarketReport | null> {
  try {
    const rows = await db
      .select()
      .from(marketReports)
      .where(and(eq(marketReports.reportDate, reportDate), isNull(marketReports.userUid)))
      .orderBy(desc(marketReports.createdAt))
      .limit(1);
    return rows[0] ? mapReport(rows[0]) : null;
  } catch {
    return null;
  }
}

export async function getRecentDailyReports(limit: number = 7): Promise<AiMarketReport[]> {
  try {
    const rows = await db
      .select()
      .from(marketReports)
      .where(and(isNull(marketReports.userUid), sql`${marketReports.reportDate} IS NOT NULL`))
      .orderBy(desc(marketReports.createdAt))
      .limit(limit);
    return rows.map(mapReport);
  } catch {
    return [];
  }
}

export async function getMarketReportsForUser(uid: string): Promise<AiMarketReport[]> {
  try {
    const rows = await db
      .select()
      .from(marketReports)
      .where(eq(marketReports.userUid, uid))
      .orderBy(desc(marketReports.createdAt))
      .limit(25);
    return rows.map(mapReport);
  } catch (error) {
    console.error('Database query failed (getMarketReportsForUser):', error);
    throw new Error('Failed to load saved reports.', { cause: error });
  }
}

export async function getRecentReportsAdmin(): Promise<AiMarketReport[]> {
  try {
    const rows = await db
      .select()
      .from(marketReports)
      .orderBy(desc(marketReports.createdAt))
      .limit(30);
    return rows.map(mapReport);
  } catch (error) {
    console.error('Database query failed (getRecentReportsAdmin):', error);
    throw new Error('Failed to load reports.', { cause: error });
  }
}

export async function deleteMarketReport(uid: string, reportId: string): Promise<AiMarketReport[]> {
  try {
    const existing = await db
      .select()
      .from(marketReports)
      .where(eq(marketReports.id, reportId))
      .limit(1);
    if (existing[0] && existing[0].userUid === uid) {
      await db.delete(marketReports).where(eq(marketReports.id, reportId));
    }
    return await getMarketReportsForUser(uid);
  } catch (error) {
    console.error('Database query failed (deleteMarketReport):', error);
    throw new Error('Failed to delete report.', { cause: error });
  }
}

export async function countMarketReports(): Promise<number> {
  try {
    const res = await db.select({ count: sql<number>`count(*)::int` }).from(marketReports);
    return res[0]?.count ?? 0;
  } catch {
    return 0;
  }
}

export async function recordApiLog(params: {
  service: string;
  endpoint: string;
  status: 'ok' | 'cached' | 'error';
  statusCode?: number | null;
  latencyMs: number;
  errorMessage?: string | null;
}): Promise<void> {
  try {
    await db.insert(apiLogs).values({
      service: params.service,
      endpoint: params.endpoint.slice(0, 220),
      status: params.status,
      statusCode: params.statusCode ?? null,
      latencyMs: Math.max(0, Math.round(params.latencyMs)),
      errorMessage: params.errorMessage ? params.errorMessage.slice(0, 400) : null,
    });
  } catch {
    // Non-fatal telemetry write
  }
}

export async function getRecentApiLogs(limit: number = 40): Promise<ApiLogRecord[]> {
  try {
    const rows = await db
      .select()
      .from(apiLogs)
      .orderBy(desc(apiLogs.createdAt))
      .limit(limit);
    return rows.map((r) => ({
      id: r.id,
      service: r.service,
      endpoint: r.endpoint,
      status: r.status as ApiLogRecord['status'],
      statusCode: r.statusCode,
      latencyMs: r.latencyMs,
      errorMessage: r.errorMessage,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (getRecentApiLogs):', error);
    return [];
  }
}

export async function upsertCryptosCatalog(
  items: Array<{
    coinId: string;
    name: string;
    symbol: string;
    image?: string;
    marketCapRank?: number | null;
  }>
): Promise<Map<string, number>> {
  const idMap = new Map<string, number>();
  if (items.length === 0) return idMap;

  try {
    const now = new Date();
    const cleaned = items.slice(0, 50).map((item) => ({
      coingeckoId: item.coinId.trim().toLowerCase(),
      name: item.name,
      symbol: item.symbol.toUpperCase(),
      image: item.image || '',
      marketCapRank: item.marketCapRank ?? null,
      updatedAt: now,
    }));

    for (const entry of cleaned) {
      await db
        .insert(cryptos)
        .values(entry)
        .onConflictDoUpdate({
          target: cryptos.coingeckoId,
          set: {
            name: entry.name,
            symbol: entry.symbol,
            image: entry.image,
            marketCapRank: entry.marketCapRank,
            updatedAt: now,
          },
        });
    }

    const rows = await db
      .select({ id: cryptos.id, coingeckoId: cryptos.coingeckoId })
      .from(cryptos)
      .where(inArray(cryptos.coingeckoId, cleaned.map((c) => c.coingeckoId)));

    for (const r of rows) {
      idMap.set(r.coingeckoId, r.id);
    }
  } catch {
    // Non-fatal catalog sync
  }
  return idMap;
}

export async function recordMarketSnapshots(
  items: Array<{
    coinId: string;
    name?: string;
    symbol: string;
    image?: string;
    marketCapRank?: number | null;
    priceUsd: number;
    volume24h: number;
    marketCap: number;
  }>
): Promise<void> {
  if (items.length === 0) return;
  try {
    const slice = items.slice(0, 15);
    const cryptoMap = await upsertCryptosCatalog(
      slice.map((item) => ({
        coinId: item.coinId,
        name: item.name || item.coinId,
        symbol: item.symbol,
        image: item.image,
        marketCapRank: item.marketCapRank,
      }))
    );

    await db.insert(marketSnapshots).values(
      slice.map((item) => ({
        cryptoId: cryptoMap.get(item.coinId.toLowerCase()) ?? null,
        coinId: item.coinId,
        symbol: item.symbol,
        priceUsd: item.priceUsd,
        volume24h: item.volume24h,
        marketCap: item.marketCap,
      }))
    );
  } catch {
    // Non-fatal snapshot persistence
  }
}

const SURVIVAL_LIQUIDITY_THRESHOLD_USD = 10_000;
const SURVIVAL_VOLUME_THRESHOLD_USD = 1_000;

export async function upsertAndSummarizeSolanaSurvival(
  livePools: SolanaPool[],
  source: string
): Promise<TokenSurvivalSummary> {
  const now = new Date();

  try {
    for (const pool of livePools.slice(0, 120)) {
      if (!pool.address || !pool.poolCreatedAt) continue;
      const createdAtDate = new Date(pool.poolCreatedAt);
      if (Number.isNaN(createdAtDate.getTime())) continue;

      await db
        .insert(solanaTokenLaunches)
        .values({
          poolAddress: pool.address,
          name: pool.name,
          dex: pool.dex,
          baseTokenSymbol: pool.baseTokenSymbol,
          baseTokenMint: pool.baseTokenMint,
          priceUsd: pool.priceUsd,
          initialLiquidityUsd: pool.liquidityUsd,
          latestLiquidityUsd: pool.liquidityUsd,
          latestVolume24hUsd: pool.volume24hUsd,
          buys24h: pool.txns24h.buys,
          sells24h: pool.txns24h.sells,
          fdvUsd: pool.fdvUsd,
          poolCreatedAt: createdAtDate,
          firstSeenAt: now,
          lastCheckedAt: now,
        })
        .onConflictDoUpdate({
          target: solanaTokenLaunches.poolAddress,
          set: {
            priceUsd: pool.priceUsd,
            latestLiquidityUsd: pool.liquidityUsd,
            latestVolume24hUsd: pool.volume24hUsd,
            buys24h: pool.txns24h.buys,
            sells24h: pool.txns24h.sells,
            fdvUsd: pool.fdvUsd,
            lastCheckedAt: now,
          },
        });
    }
  } catch {
    // Continue using stored rows if write fails
  }

  let rows: Array<typeof solanaTokenLaunches.$inferSelect> = [];
  try {
    rows = await db
      .select()
      .from(solanaTokenLaunches)
      .orderBy(desc(solanaTokenLaunches.poolCreatedAt))
      .limit(180);
  } catch {
    rows = [];
  }

  const nowMs = Date.now();
  const tokens: TokenSurvivalItem[] = rows.map((row) => {
    const ageDays = Math.max(
      0,
      Number(((nowMs - row.poolCreatedAt.getTime()) / 86_400_000).toFixed(1))
    );
    const cohort: TokenSurvivalItem['cohort'] =
      ageDays >= 30 ? 'day_30_plus' : ageDays >= 7 ? 'day_7_cohort' : 'new_launch';

    const survivalStatus: TokenSurvivalItem['survivalStatus'] =
      row.latestLiquidityUsd >= SURVIVAL_LIQUIDITY_THRESHOLD_USD &&
      row.latestVolume24hUsd >= SURVIVAL_VOLUME_THRESHOLD_USD
        ? 'healthy_liquidity'
        : row.latestLiquidityUsd >= 2_500
          ? 'thin_liquidity'
          : 'illiquid';

    const liquidityRetentionPct =
      row.initialLiquidityUsd > 0
        ? Number(((row.latestLiquidityUsd / row.initialLiquidityUsd) * 100).toFixed(1))
        : null;

    return {
      poolAddress: row.poolAddress,
      name: row.name,
      dex: row.dex,
      baseTokenSymbol: row.baseTokenSymbol,
      baseTokenMint: row.baseTokenMint,
      priceUsd: row.priceUsd,
      initialLiquidityUsd: row.initialLiquidityUsd,
      latestLiquidityUsd: row.latestLiquidityUsd,
      liquidityRetentionPct,
      latestVolume24hUsd: row.latestVolume24hUsd,
      buys24h: row.buys24h,
      sells24h: row.sells24h,
      fdvUsd: row.fdvUsd,
      ageDays,
      cohort,
      survivalStatus,
      poolCreatedAt: row.poolCreatedAt.toISOString(),
      firstSeenAt: row.firstSeenAt.toISOString(),
      lastCheckedAt: row.lastCheckedAt.toISOString(),
    };
  });

  const newLaunchCount = tokens.filter((t) => t.cohort === 'new_launch').length;
  const day7Eligible = tokens.filter((t) => t.ageDays >= 7);
  const day7Survivors = day7Eligible.filter(
    (t) =>
      t.latestLiquidityUsd >= SURVIVAL_LIQUIDITY_THRESHOLD_USD &&
      t.latestVolume24hUsd >= SURVIVAL_VOLUME_THRESHOLD_USD
  ).length;
  const day30Eligible = tokens.filter((t) => t.ageDays >= 30);
  const day30Survivors = day30Eligible.filter(
    (t) =>
      t.latestLiquidityUsd >= SURVIVAL_LIQUIDITY_THRESHOLD_USD &&
      t.latestVolume24hUsd >= SURVIVAL_VOLUME_THRESHOLD_USD
  ).length;

  return {
    totalTracked: tokens.length,
    newLaunchCount,
    day7CohortTotal: day7Eligible.length,
    day7Survivors,
    day7SurvivalRatePct:
      day7Eligible.length > 0
        ? Number(((day7Survivors / day7Eligible.length) * 100).toFixed(1))
        : 0,
    day30CohortTotal: day30Eligible.length,
    day30Survivors,
    day30SurvivalRatePct:
      day30Eligible.length > 0
        ? Number(((day30Survivors / day30Eligible.length) * 100).toFixed(1))
        : 0,
    liquidityThresholdUsd: SURVIVAL_LIQUIDITY_THRESHOLD_USD,
    volumeThresholdUsd: SURVIVAL_VOLUME_THRESHOLD_USD,
    tokens,
    source,
    updatedAt: now.toISOString(),
  };
}

export async function getStoredLaunchBaseline(
  poolOrMint: string
): Promise<{
  poolAddress: string;
  initialLiquidityUsd: number;
  firstSeenAt: string;
} | null> {
  const clean = poolOrMint.trim();
  if (!clean) return null;
  try {
    const rows = await db
      .select()
      .from(solanaTokenLaunches)
      .where(
        sql`${solanaTokenLaunches.poolAddress} = ${clean} OR ${solanaTokenLaunches.baseTokenMint} = ${clean}`
      )
      .orderBy(desc(solanaTokenLaunches.latestLiquidityUsd))
      .limit(1);
    if (!rows[0]) return null;
    return {
      poolAddress: rows[0].poolAddress,
      initialLiquidityUsd: rows[0].initialLiquidityUsd,
      firstSeenAt: rows[0].firstSeenAt.toISOString(),
    };
  } catch {
    return null;
  }
}

export async function getStoredPoolsForDiagnostics(queryOrAddress: string): Promise<SolanaPool[]> {
  const clean = queryOrAddress.trim();
  if (!clean) return [];
  const lower = clean.toLowerCase();
  const likePattern = `%${lower}%`;
  try {
    const rows = await db
      .select()
      .from(solanaTokenLaunches)
      .where(
        sql`${solanaTokenLaunches.poolAddress} = ${clean}
          OR ${solanaTokenLaunches.baseTokenMint} = ${clean}
          OR LOWER(${solanaTokenLaunches.baseTokenSymbol}) = ${lower}
          OR LOWER(${solanaTokenLaunches.name}) LIKE ${likePattern}`
      )
      .orderBy(desc(solanaTokenLaunches.latestLiquidityUsd))
      .limit(12);

    return rows.map((row) => ({
      address: row.poolAddress,
      name: row.name,
      dex: row.dex,
      baseTokenSymbol: row.baseTokenSymbol,
      baseTokenName: row.baseTokenSymbol,
      baseTokenMint: row.baseTokenMint,
      quoteTokenSymbol: row.name.includes('/') ? row.name.split('/')[1].trim() : 'SOL',
      priceUsd: row.priceUsd,
      priceChange5mPct: 0,
      priceChange1hPct: 0,
      priceChange6hPct: 0,
      priceChange24hPct: 0,
      volume24hUsd: row.latestVolume24hUsd,
      liquidityUsd: row.latestLiquidityUsd,
      fdvUsd: row.fdvUsd,
      txns24h: {
        buys: row.buys24h,
        sells: row.sells24h,
      },
      poolCreatedAt: row.poolCreatedAt.toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function getLatestStoredMarketSnapshots(limit: number = 30): Promise<MarketCoin[]> {
  try {
    const rows = await db
      .select({
        coinId: marketSnapshots.coinId,
        symbol: marketSnapshots.symbol,
        priceUsd: marketSnapshots.priceUsd,
        volume24h: marketSnapshots.volume24h,
        marketCap: marketSnapshots.marketCap,
        capturedAt: marketSnapshots.capturedAt,
        name: cryptos.name,
        image: cryptos.image,
        marketCapRank: cryptos.marketCapRank,
      })
      .from(marketSnapshots)
      .leftJoin(cryptos, eq(marketSnapshots.cryptoId, cryptos.id))
      .orderBy(desc(marketSnapshots.capturedAt))
      .limit(limit * 3);

    const seen = new Set<string>();
    const out: MarketCoin[] = [];
    for (const r of rows) {
      if (seen.has(r.coinId)) continue;
      seen.add(r.coinId);
      out.push({
        id: r.coinId,
        symbol: r.symbol.toLowerCase(),
        name: r.name || r.coinId,
        image: r.image || '',
        current_price: r.priceUsd,
        market_cap: r.marketCap,
        market_cap_rank: r.marketCapRank ?? out.length + 1,
        fully_diluted_valuation: null,
        total_volume: r.volume24h,
        high_24h: r.priceUsd,
        low_24h: r.priceUsd,
        price_change_24h: 0,
        price_change_percentage_24h: 0,
        price_change_percentage_1h_in_currency: 0,
        price_change_percentage_7d_in_currency: 0,
        circulating_supply: 0,
        total_supply: null,
        max_supply: null,
        ath: r.priceUsd,
        atl: r.priceUsd,
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}



