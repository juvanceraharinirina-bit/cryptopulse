import { GoogleGenAI, Type } from '@google/genai';
import { recordApiLog } from '../src/db/reports.ts';
import type {
  AiReportStructuredContent,
  GlobalMarketData,
  MarketCategory,
  MarketCoin,
  SolanaNarrativeItem,
  SolanaPool,
  SolanaTokenVitalityReport,
  TokenSurvivalSummary,
  TrendingCoin,
} from '../src/types/crypto.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings > Secrets to generate AI market reports.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithModelFallback(
  ai: GoogleGenAI,
  contents: string,
  config: Record<string, unknown>
) {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastErr: unknown;
  for (const model of models) {
    try {
      return await ai.models.generateContent({
        model,
        contents,
        config,
      });
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!isTransient) throw err;
    }
  }
  throw lastErr;
}

export interface GenerateReportInput {
  period: '24h' | '7d' | '30d';
  focus: 'global' | 'solana' | 'trending' | 'watchlist';
  language?: string;
  isDailyAuto?: boolean;
  globalData: GlobalMarketData;
  topCoins: MarketCoin[];
  solanaCoins: MarketCoin[];
  trendingCoins: TrendingCoin[];
  categories: MarketCategory[];
  solanaPools: SolanaPool[];
  narratives?: SolanaNarrativeItem[];
  survival?: TokenSurvivalSummary;
  watchlistCoins?: MarketCoin[];
}

export function normalizeAiLanguage(language?: string): 'English' | 'French' | 'Malagasy' {
  const lower = (language || '').trim().toLowerCase();
  if (lower.startsWith('fr')) return 'French';
  if (lower.startsWith('mg') || lower.includes('malagasy')) return 'Malagasy';
  return 'English';
}

export async function generateMarketIntelligenceReport(input: GenerateReportInput): Promise<{
  title: string;
  marketRegime: string;
  summary: string;
  structured: AiReportStructuredContent;
  metricsJson: string;
}> {
  const startedAt = Date.now();
  const ai = getGeminiClient();

  const gainers = [...input.topCoins]
    .sort((a, b) => (b.price_change_percentage_24h ?? 0) - (a.price_change_percentage_24h ?? 0))
    .slice(0, 5)
    .map((c) => ({
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      priceUsd: c.current_price,
      change24hPct: Number((c.price_change_percentage_24h ?? 0).toFixed(2)),
      change7dPct: Number((c.price_change_percentage_7d_in_currency ?? 0).toFixed(2)),
      volume24h: c.total_volume,
      marketCap: c.market_cap,
    }));

  const losers = [...input.topCoins]
    .sort((a, b) => (a.price_change_percentage_24h ?? 0) - (b.price_change_percentage_24h ?? 0))
    .slice(0, 5)
    .map((c) => ({
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      priceUsd: c.current_price,
      change24hPct: Number((c.price_change_percentage_24h ?? 0).toFixed(2)),
      change7dPct: Number((c.price_change_percentage_7d_in_currency ?? 0).toFixed(2)),
    }));

  const solanaSummary = input.solanaCoins.slice(0, 10).map((c) => ({
    symbol: c.symbol.toUpperCase(),
    name: c.name,
    priceUsd: c.current_price,
    change24hPct: Number((c.price_change_percentage_24h ?? 0).toFixed(2)),
    change7dPct: Number((c.price_change_percentage_7d_in_currency ?? 0).toFixed(2)),
    volume24h: c.total_volume,
    marketCap: c.market_cap,
  }));

  const poolsSummary = input.solanaPools.slice(0, 6).map((p) => ({
    name: p.name,
    dex: p.dex,
    priceUsd: p.priceUsd,
    change24hPct: p.priceChange24hPct,
    volume24hUsd: p.volume24hUsd,
    liquidityUsd: p.liquidityUsd,
    txns24h: p.txns24h,
  }));

  const sectorsSummary = input.categories.slice(0, 8).map((cat) => ({
    name: cat.name,
    marketCap: cat.marketCap,
    change24hPct: Number(cat.marketCapChange24h.toFixed(2)),
    volume24h: cat.volume24h,
  }));

  const trendingSummary = input.trendingCoins.slice(0, 8).map((t) => ({
    symbol: t.symbol.toUpperCase(),
    name: t.name,
    rank: t.market_cap_rank,
    priceUsd: t.price_usd,
    change24hPct: Number(t.price_change_24h_usd.toFixed(2)),
    volume: t.volume_str,
  }));

  const volumeLeaders = [...input.topCoins]
    .sort((a, b) => b.total_volume - a.total_volume)
    .slice(0, 5)
    .map((c) => ({
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      priceUsd: c.current_price,
      volume24h: c.total_volume,
      marketCap: c.market_cap,
      turnoverPct: c.market_cap > 0 ? Number(((c.total_volume / c.market_cap) * 100).toFixed(2)) : 0,
      change24hPct: Number((c.price_change_percentage_24h ?? 0).toFixed(2)),
    }));

  const verifiedSnapshot = {
    generatedAt: new Date().toISOString(),
    period: input.period,
    focus: input.focus,
    isDailyAuto: Boolean(input.isDailyAuto),
    global: {
      totalMarketCapUsd: input.globalData.total_market_cap_usd,
      totalVolumeUsd: input.globalData.total_volume_usd,
      marketCapChange24hPct: Number(
        input.globalData.market_cap_change_percentage_24h_usd.toFixed(2)
      ),
      btcDominancePct: Number(input.globalData.btc_dominance.toFixed(2)),
      ethDominancePct: Number(input.globalData.eth_dominance.toFixed(2)),
      solDominancePct: Number(input.globalData.sol_dominance.toFixed(2)),
      sentimentIndex: input.globalData.fear_greed_index,
      sentimentLabel: input.globalData.fear_greed_label,
      altSeasonIndex: input.globalData.alt_season_index,
    },
    gainers,
    losers,
    volumeLeaders,
    solanaTokens: solanaSummary,
    solanaPools: poolsSummary,
    narratives: (input.narratives || []).slice(0, 6).map((n) => ({
      name: n.name,
      sharePct: n.sharePct,
      weeklyReturnPct: n.weeklyReturnPct,
      weeklyShareDeltaBps: n.weeklyShareDeltaBps,
      rotationSignal: n.rotationSignal,
    })),
    survival: input.survival
      ? {
          totalTracked: input.survival.totalTracked,
          day7SurvivalRatePct: input.survival.day7SurvivalRatePct,
          day30SurvivalRatePct: input.survival.day30SurvivalRatePct,
          newLaunchCount: input.survival.newLaunchCount,
        }
      : null,
    sectors: sectorsSummary,
    trending: trendingSummary,
    watchlist: (input.watchlistCoins || []).map((c) => ({
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      priceUsd: c.current_price,
      change24hPct: Number((c.price_change_percentage_24h ?? 0).toFixed(2)),
      change7dPct: Number((c.price_change_percentage_7d_in_currency ?? 0).toFixed(2)),
    })),
  };

  const targetLang = normalizeAiLanguage(input.language);

  const prompt = [
    `You are an institutional crypto & Solana ecosystem market analyst for CryptoPulse.`,
    `Write the entire report in ${targetLang}.`,
    `Analyze ONLY the verified live market snapshot JSON below (source: CoinGecko API & Solana On-Chain Pools). Explain the primary market movements and the concrete data drivers (volume turnover, dominance shifts, sector rotation, and Solana liquidity/survival) that explain them. Do not invent any prices, percentages, or statistics that are not in this payload.`,
    input.isDailyAuto
      ? `This is the automated Daily Market Intelligence Briefing for ${new Date().toISOString().slice(0, 10)}.`
      : `Report Period: ${input.period} | Report Focus: ${input.focus}.`,
    `Verified Market Snapshot JSON:\n${JSON.stringify(verifiedSnapshot)}`,
  ].join('\n\n');

  try {
    const response = await generateWithModelFallback(ai, prompt, {
        systemInstruction:
          'Produce concise, quantitative, objective cryptocurrency and Solana on-chain market intelligence reports strictly grounded in the provided CoinGecko and Solana pool metrics. Never fabricate prices or metrics.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: 'Concise report headline referencing the focus and period.',
            },
            marketRegime: {
              type: Type.STRING,
              description: 'Short 2-4 word regime label such as Risk-On Expansion or Range Consolidation.',
            },
            summary: {
              type: Type.STRING,
              description: '2-3 sentence executive summary quoting verified numbers.',
            },
            executiveAnalysis: {
              type: Type.STRING,
              description: 'Detailed 2-paragraph synthesis of market structure, capitalization, and liquidity.',
            },
            solanaAnalysis: {
              type: Type.STRING,
              description: 'Paragraph analyzing SOL, top Solana ecosystem tokens, and on-chain DEX pool liquidity/volume.',
            },
            keyTrends: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  bias: { type: Type.STRING, description: 'Bullish, Bearish, or Neutral' },
                },
                required: ['heading', 'detail', 'bias'],
              },
            },
            riskFactors: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            outlook: {
              type: Type.STRING,
              description: 'Short-term actionable analytical takeaway without financial advice.',
            },
          },
          required: [
            'title',
            'marketRegime',
            'summary',
            'executiveAnalysis',
            'solanaAnalysis',
            'keyTrends',
            'riskFactors',
            'outlook',
          ],
        },
      });

    const parsed = JSON.parse((response.text || '{}').trim()) as AiReportStructuredContent & {
      title: string;
      marketRegime: string;
      summary: string;
    };

    void recordApiLog({
      service: 'gemini-ai',
      endpoint: 'models/gemini-4-hydrogen:generateContent',
      status: 'ok',
      statusCode: 200,
      latencyMs: Date.now() - startedAt,
    });

    return {
      title: parsed.title || `CryptoPulse ${input.period.toUpperCase()} Market Report`,
      marketRegime: parsed.marketRegime || input.globalData.fear_greed_label,
      summary: parsed.summary || '',
      structured: {
        executiveAnalysis: parsed.executiveAnalysis || '',
        solanaAnalysis: parsed.solanaAnalysis || '',
        keyTrends: Array.isArray(parsed.keyTrends) ? parsed.keyTrends : [],
        riskFactors: Array.isArray(parsed.riskFactors) ? parsed.riskFactors : [],
        outlook: parsed.outlook || '',
      },
      metricsJson: JSON.stringify(verifiedSnapshot),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini report generation failed';
    void recordApiLog({
      service: 'gemini-ai',
      endpoint: 'models/gemini-4-hydrogen:generateContent',
      status: 'error',
      statusCode: 502,
      latencyMs: Date.now() - startedAt,
      errorMessage: message,
    });
    throw err;
  }
}

export async function explainSolanaTokenVitality(
  report: SolanaTokenVitalityReport,
  language: string = 'English'
): Promise<{
  verdictHeadline: string;
  explanation: string;
  livenessSignals: string[];
  riskWatchouts: string[];
}> {
  const startedAt = Date.now();
  const ai = getGeminiClient();
  const targetLang = normalizeAiLanguage(language);

  const snapshot = {
    symbol: report.symbol,
    name: report.name,
    mint: report.mint,
    vitalityStatus: report.vitalityStatus,
    lifecycleStage: report.lifecycleStage,
    ageDays: report.ageDays,
    priceUsd: report.priceUsd,
    priceChange24hPct: report.priceChange24hPct,
    totalLiquidityUsd: report.totalLiquidityUsd,
    initialLiquidityUsd: report.initialLiquidityUsd,
    liquidityRetentionPct: report.liquidityRetentionPct,
    totalVolume24hUsd: report.totalVolume24hUsd,
    turnoverRatio: report.turnoverRatio,
    poolCount: report.poolCount,
    buys24h: report.buys24h,
    sells24h: report.sells24h,
    buyPressurePct: report.buyPressurePct,
    onChain: report.onChain,
    checks: report.checks,
  };

  try {
    const response = await generateWithModelFallback(
      ai,
      [
        `You are a Solana on-chain liquidity and token lifecycle analyst.`,
        `Write the response in ${targetLang}.`,
        `Using ONLY the verified on-chain Solana RPC + GeckoTerminal pool telemetry below, explain clearly whether this token is genuinely alive and active, how healthy its liquidity and swap activity are, and what on-chain risks (mint/freeze authority, concentration, retention) exist.`,
        `Verified Telemetry JSON:\n${JSON.stringify(snapshot)}`,
      ].join('\n\n'),
      {
        systemInstruction:
          'Provide objective, quantitative Solana token lifecycle and liquidity diagnostics strictly from the supplied JSON. Never fabricate metrics.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verdictHeadline: { type: Type.STRING },
            explanation: { type: Type.STRING },
            livenessSignals: { type: Type.ARRAY, items: { type: Type.STRING } },
            riskWatchouts: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['verdictHeadline', 'explanation', 'livenessSignals', 'riskWatchouts'],
        },
      }
    );

    const parsed = JSON.parse((response.text || '{}').trim()) as {
      verdictHeadline: string;
      explanation: string;
      livenessSignals: string[];
      riskWatchouts: string[];
    };

    void recordApiLog({
      service: 'gemini-ai',
      endpoint: 'models/gemini-4-hydrogen:vitalityExplain',
      status: 'ok',
      statusCode: 200,
      latencyMs: Date.now() - startedAt,
    });

    return {
      verdictHeadline: parsed.verdictHeadline || `${report.symbol}: ${report.vitalityStatus}`,
      explanation: parsed.explanation || '',
      livenessSignals: Array.isArray(parsed.livenessSignals) ? parsed.livenessSignals : [],
      riskWatchouts: Array.isArray(parsed.riskWatchouts) ? parsed.riskWatchouts : [],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Vitality explanation failed';
    void recordApiLog({
      service: 'gemini-ai',
      endpoint: 'models/gemini-4-hydrogen:vitalityExplain',
      status: 'error',
      statusCode: 502,
      latencyMs: Date.now() - startedAt,
      errorMessage: message,
    });
    throw err;
  }
}

