import { CurrencyCode, GlobalMarketData, MarketCoin } from '../types/crypto';
import { formatCompactCurrency, formatCurrency, formatPercent } from './formatters';
import {
  getActiveChapterAndCue,
  PRESENTATION_CHAPTERS,
  PresentationLang,
  TOTAL_DURATION_SEC,
} from './presentationScript';

export interface RenderFrameContext {
  timeSec: number;
  lang: PresentationLang;
  showCaptions: boolean;
  coins: MarketCoin[];
  globalData: GlobalMarketData | null;
  currency: CurrencyCode;
  solanaSlot: number | null;
}

const W = 1280;
const H = 720;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth: number = 1
): void {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawSparkline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  values: number[],
  color: string,
  progress: number = 1
): void {
  if (values.length < 2) return;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const count = Math.max(2, Math.floor(values.length * clamp01(progress)));

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const px = x + (i / (values.length - 1)) * w;
    const py = y + h - ((values[i] - min) / span) * h;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  clickPulse: number // 0..1 when clicking
): void {
  ctx.save();
  if (clickPulse > 0 && clickPulse < 1) {
    const r = 8 + clickPulse * 26;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(59, 130, 246, ${(1 - clickPulse) * 0.85})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 20);
  ctx.lineTo(5.5, 15.5);
  ctx.lineTo(9.5, 23);
  ctx.lineTo(12.5, 21.5);
  ctx.lineTo(8.5, 14);
  ctx.lineTo(15, 13.5);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#0B0E14';
  ctx.stroke();
  ctx.restore();
}

function drawAppShell(
  ctx: CanvasRenderingContext2D,
  activeNavLabel: string,
  searchHighlight: boolean,
  currencyActive: CurrencyCode,
  unreadAlerts: number
): { frameX: number; frameY: number; frameW: number; frameH: number; contentX: number; contentY: number; contentW: number; contentH: number } {
  const frameX = 64;
  const frameY = 74;
  const frameW = W - 128;
  const frameH = H - 178;

  // Browser outer frame
  drawCard(ctx, frameX, frameY, frameW, frameH, 16, '#0D1119', 'rgba(148,163,184,0.2)', 1.2);

  // Sidebar
  const sideW = 196;
  ctx.save();
  roundRect(ctx, frameX, frameY, sideW, frameH, 16);
  ctx.clip();
  ctx.fillStyle = '#0A0E16';
  ctx.fillRect(frameX, frameY, sideW, frameH);
  ctx.restore();

  // Sidebar border
  ctx.strokeStyle = 'rgba(148,163,184,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(frameX + sideW, frameY);
  ctx.lineTo(frameX + sideW, frameY + frameH);
  ctx.stroke();

  // Brand in Sidebar
  drawCard(ctx, frameX + 16, frameY + 16, 26, 26, 7, '#2563EB');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CRYPTOPULSE', frameX + 50, frameY + 34);

  const navLabels = [
    'Dashboard',
    'Market Explorer',
    'Solana Analytics',
    'Trending Tokens',
    'Market Insights',
    'My Watchlist',
    'My Wallet',
    'Reports',
    'Portfolio',
  ];

  navLabels.forEach((label, idx) => {
    const ny = frameY + 64 + idx * 36;
    const isActive = label === activeNavLabel;
    if (isActive) {
      drawCard(ctx, frameX + 10, ny, sideW - 20, 30, 8, '#172033', 'rgba(59,130,246,0.45)', 1);
    }
    ctx.fillStyle = isActive ? '#FFFFFF' : '#94A3B8';
    ctx.font = `${isActive ? '600' : '500'} 12px "DM Sans", sans-serif`;
    ctx.fillText(label, frameX + 24, ny + 19);
  });

  // Bottom Solana wallet dock inside sidebar
  drawCard(ctx, frameX + 12, frameY + frameH - 72, sideW - 24, 58, 10, '#111827', 'rgba(148,163,184,0.16)');
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 11px "DM Sans", sans-serif';
  ctx.fillText('Solana Wallet', frameX + 22, frameY + frameH - 50);
  ctx.fillStyle = '#10B981';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.fillText('Mainnet-Beta', frameX + 105, frameY + frameH - 50);
  drawCard(ctx, frameX + 22, frameY + frameH - 40, sideW - 44, 20, 6, '#2563EB');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 10px "DM Sans", sans-serif';
  ctx.fillText('Connect Wallet', frameX + 52, frameY + frameH - 26);

  // Top Bar
  const topX = frameX + sideW;
  const topW = frameW - sideW;
  const topH = 48;
  ctx.strokeStyle = 'rgba(148,163,184,0.14)';
  ctx.beginPath();
  ctx.moveTo(topX, frameY + topH);
  ctx.lineTo(topX + topW, frameY + topH);
  ctx.stroke();

  // Search box
  drawCard(
    ctx,
    topX + 18,
    frameY + 10,
    240,
    28,
    7,
    '#111827',
    searchHighlight ? '#3B82F6' : 'rgba(148,163,184,0.2)',
    searchHighlight ? 1.5 : 1
  );
  ctx.fillStyle = searchHighlight ? '#E2E8F0' : '#64748B';
  ctx.font = '400 11px "DM Sans", sans-serif';
  ctx.fillText(searchHighlight ? 'SOL · Solana' : 'Search assets (Cmd+K)...', topX + 30, frameY + 28);

  // Currency tabs USD / EUR / BTC
  const currencies: CurrencyCode[] = ['usd', 'eur', 'btc'];
  currencies.forEach((c, i) => {
    const cx = topX + topW - 290 + i * 44;
    const active = c === currencyActive;
    if (active) {
      drawCard(ctx, cx, frameY + 11, 40, 26, 6, 'rgba(59,130,246,0.18)', 'rgba(59,130,246,0.5)');
    }
    ctx.fillStyle = active ? '#60A5FA' : '#94A3B8';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(c.toUpperCase(), cx + 9, frameY + 28);
  });

  // WS Live label
  ctx.fillStyle = '#10B981';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText('● WS Live', topX + topW - 148, frameY + 28);

  // Bell & Sign In
  drawCard(ctx, topX + topW - 82, frameY + 11, 28, 26, 7, '#151B27', 'rgba(148,163,184,0.2)');
  ctx.fillStyle = unreadAlerts > 0 ? '#F59E0B' : '#94A3B8';
  ctx.font = '600 12px "DM Sans", sans-serif';
  ctx.fillText('🔔', topX + topW - 75, frameY + 28);
  if (unreadAlerts > 0) {
    drawCard(ctx, topX + topW - 62, frameY + 7, 14, 14, 7, '#F43F5E');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.fillText(String(unreadAlerts), topX + topW - 58, frameY + 17);
  }

  drawCard(ctx, topX + topW - 48, frameY + 11, 36, 26, 7, '#2563EB');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 10px "DM Sans", sans-serif';
  ctx.fillText('User', topX + topW - 41, frameY + 28);

  return {
    frameX,
    frameY,
    frameW,
    frameH,
    contentX: topX + 20,
    contentY: frameY + topH + 16,
    contentW: topW - 40,
    contentH: frameH - topH - 28,
  };
}

export function renderPresentationFrame(
  ctx: CanvasRenderingContext2D,
  params: RenderFrameContext
): void {
  const { timeSec, lang, showCaptions, coins, globalData, currency, solanaSlot } = params;
  const { chapter, cue } = getActiveChapterAndCue(timeSec);

  // Clear background
  ctx.fillStyle = '#070A10';
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient radial glow
  const grad = ctx.createRadialGradient(W * 0.22, H * 0.18, 20, W * 0.35, H * 0.3, 760);
  grad.addColorStop(0, 'rgba(37, 99, 235, 0.14)');
  grad.addColorStop(0.5, 'rgba(16, 185, 129, 0.05)');
  grad.addColorStop(1, 'rgba(7, 10, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Top Header Strip (Chapter & Timer)
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(`CRYPTOPULSE GUIDE  ·  CHAPTER ${chapter.index} / 06`, 64, 38);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(chapter.title[lang], 64, 60);

  // Right Action Pill + Timecode
  const curMin = Math.floor(timeSec / 60);
  const curSec = Math.floor(timeSec % 60);
  const timeStr = `${curMin}:${String(curSec).padStart(2, '0')} / 3:00`;
  ctx.font = '600 13px "JetBrains Mono", monospace';
  const timeW = ctx.measureText(timeStr).width;
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(timeStr, W - 64 - timeW, 42);

  const pillText = cue.actionPill[lang];
  ctx.font = '600 11px "JetBrains Mono", monospace';
  const pillW = Math.min(340, ctx.measureText(pillText).width + 24);
  drawCard(ctx, W - 64 - pillW, 48, pillW, 22, 6, 'rgba(37,99,235,0.2)', 'rgba(59,130,246,0.5)');
  ctx.fillStyle = '#93C5FD';
  ctx.fillText(pillText, W - 64 - pillW + 12, 63);

  // Live data helpers with resilient fallbacks
  const btc = coins.find((c) => c.id === 'bitcoin');
  const eth = coins.find((c) => c.id === 'ethereum');
  const sol = coins.find((c) => c.id === 'solana');
  const jup = coins.find((c) => c.id === 'jupiter-exchange-solana');
  const ray = coins.find((c) => c.id === 'raydium');

  const btcPrice = btc ? formatCurrency(btc.current_price, currency) : '$96,420';
  const solPrice = sol ? formatCurrency(sol.current_price, currency) : '$188.40';
  const ethPrice = eth ? formatCurrency(eth.current_price, currency) : '$3,410';
  const jupPrice = jup ? formatCurrency(jup.current_price, currency) : '$1.14';
  const rayPrice = ray ? formatCurrency(ray.current_price, currency) : '$4.82';

  const mcapText = globalData
    ? formatCompactCurrency(
        globalData.total_market_cap?.[currency] ?? globalData.total_market_cap_usd,
        currency
      )
    : '$3.28T';
  const slotText = solanaSlot ? `#${solanaSlot.toLocaleString()}` : '#318,442,910';

  // Scene Routing by Time (0..180s)
  if (timeSec < 25) {
    // SCENE 1: Showcase -> Terminal Launch & Search / Currency
    if (timeSec < 12) {
      const localT = timeSec / 12;
      const frameX = 64;
      const frameY = 74;
      const frameW = W - 128;
      const frameH = H - 178;
      drawCard(ctx, frameX, frameY, frameW, frameH, 16, '#0D1119', 'rgba(148,163,184,0.2)', 1.2);

      // Showcase Header
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('CryptoPulse', frameX + 28, frameY + 34);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 12px "DM Sans", sans-serif';
      ctx.fillText('Capabilities   ·   Live Markets   ·   Architecture', frameX + 180, frameY + 34);
      drawCard(ctx, frameX + frameW - 150, frameY + 14, 122, 32, 8, '#2563EB');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 12px "DM Sans", sans-serif';
      ctx.fillText('Open Terminal →', frameX + frameW - 134, frameY + 34);

      // Hero Split
      ctx.fillStyle = '#60A5FA';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText('CoinGecko API  ·  Solana Mainnet RPC  ·  Gemini AI', frameX + 36, frameY + 102);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Institutional market telemetry &', frameX + 36, frameY + 144);
      ctx.fillText('Solana on-chain intelligence.', frameX + 36, frameY + 182);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '400 14px "DM Sans", sans-serif';
      ctx.fillText('Live CoinGecko pricing, DEX pools, token survival, read-only', frameX + 36, frameY + 220);
      ctx.fillText('Phantom wallets, and automated Gemini briefings.', frameX + 36, frameY + 240);

      // Primary CTA highlighted
      const hoverProgress = easeInOutCubic((localT - 0.35) / 0.3);
      drawCard(
        ctx,
        frameX + 36,
        frameY + 268,
        228,
        44,
        10,
        hoverProgress > 0.5 ? '#3B82F6' : '#2563EB',
        '#93C5FD',
        hoverProgress > 0.5 ? 2 : 1
      );
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Open Analytics Terminal →', frameX + 58, frameY + 295);

      // Right Hero Telemetry Box
      drawCard(ctx, frameX + 590, frameY + 86, 520, 232, 14, '#121826', 'rgba(59,130,246,0.28)');
      drawSparkline(
        ctx,
        frameX + 616,
        frameY + 126,
        468,
        124,
        sol?.sparkline_in_7d?.price || [155, 162, 158, 171, 168, 179, 185, 182, 191, 188],
        '#10B981',
        easeOutCubic(localT * 1.4)
      );
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 13px "DM Sans", sans-serif';
      ctx.fillText(
        globalData ? `Market Regime: ${globalData.fear_greed_label} (${globalData.fear_greed_index}/100)` : 'Live Mainnet & Market Telemetry',
        frameX + 616,
        frameY + 286
      );
      ctx.fillStyle = '#60A5FA';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText(`Slot ${slotText}`, frameX + 960, frameY + 286);

      // KPI Strip
      const kpis = [
        ['Global Market Cap', mcapText],
        ['Bitcoin (BTC)', btcPrice],
        ['Solana (SOL)', solPrice],
        ['Mainnet Slot', slotText],
      ];
      kpis.forEach(([k, v], i) => {
        const kx = frameX + 36 + i * 272;
        drawCard(ctx, kx, frameY + 344, 256, 86, 12, '#12161F', 'rgba(148,163,184,0.16)');
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 12px "DM Sans", sans-serif';
        ctx.fillText(k, kx + 18, frameY + 372);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 22px "JetBrains Mono", monospace';
        ctx.fillText(v, kx + 18, frameY + 406);
      });

      // Cursor moving to CTA and clicking
      const curX = frameX + 460 - 290 * easeInOutCubic(localT / 0.65);
      const curY = frameY + 160 + 132 * easeInOutCubic(localT / 0.65);
      const clickP = localT > 0.68 ? (localT - 0.68) / 0.22 : 0;
      drawCursor(ctx, curX, curY, clickP);
    } else {
      // 12..25s: Inside Terminal — Top Bar Search Cmd+K & Currency Switcher
      const localT = (timeSec - 12) / 13;
      const activeCurr: CurrencyCode = localT > 0.6 ? 'eur' : 'usd';
      const box = drawAppShell(ctx, 'Dashboard', true, activeCurr, 0);

      // Dashboard Summary KPIs
      const kpis = [
        ['Global Cap', mcapText, '+2.14%'],
        ['BTC Price', btcPrice, '+1.85%'],
        ['SOL Price', solPrice, '+4.62%'],
        ['Mainnet Slot', slotText, 'Live RPC'],
      ];
      kpis.forEach(([label, val, sub], i) => {
        const kx = box.contentX + i * 224;
        drawCard(ctx, kx, box.contentY, 212, 86, 12, '#12161F', 'rgba(148,163,184,0.18)');
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 11px "DM Sans", sans-serif';
        ctx.fillText(label, kx + 16, box.contentY + 26);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.fillText(val, kx + 16, box.contentY + 52);
        ctx.fillStyle = '#10B981';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(sub, kx + 16, box.contentY + 72);
      });

      // Search Dropdown Popover highlighted
      const dropY = box.contentY - 6;
      drawCard(ctx, box.contentX, dropY, 320, 176, 12, '#151B27', '#3B82F6', 1.6);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 11px "DM Sans", sans-serif';
      ctx.fillText('Matching Assets  ·  Cmd+K / "/"', box.contentX + 14, dropY + 24);
      const searchRows = [
        ['Solana', 'SOL', solPrice, '+4.6%'],
        ['Jupiter', 'JUP', jupPrice, '+6.1%'],
        ['Raydium', 'RAY', rayPrice, '+3.4%'],
      ];
      searchRows.forEach(([nm, sym, pr, pct], idx) => {
        const ry = dropY + 38 + idx * 42;
        if (idx === 0) drawCard(ctx, box.contentX + 8, ry, 304, 36, 8, '#1E293B');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 12px "DM Sans", sans-serif';
        ctx.fillText(`${nm} (${sym})`, box.contentX + 18, ry + 22);
        ctx.fillStyle = '#10B981';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(`${pr}  ${pct}`, box.contentX + 190, ry + 22);
      });

      // Currency highlight callout
      drawCard(ctx, box.contentX + 490, box.contentY + 116, 380, 150, 12, '#12161F', 'rgba(59,130,246,0.35)');
      ctx.fillStyle = '#60A5FA';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText('LIVE WEBSOCKET + CURRENCY ENGINE', box.contentX + 512, box.contentY + 148);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`Display Currency: ${activeCurr.toUpperCase()}`, box.contentX + 512, box.contentY + 180);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '400 13px "DM Sans", sans-serif';
      ctx.fillText('Instant conversion across tables, charts,', box.contentX + 512, box.contentY + 210);
      ctx.fillText('alerts, and Solana wallet balances.', box.contentX + 512, box.contentY + 230);

      const curX = localT < 0.5 ? box.contentX + 150 : box.contentX + 640;
      const curY = localT < 0.5 ? box.contentY + 60 : box.frameY + 26;
      drawCursor(ctx, curX, curY, localT > 0.58 && localT < 0.72 ? (localT - 0.58) / 0.14 : 0);
    }
  } else if (timeSec < 55) {
    // SCENE 2: Market Explorer & Star/Alert Actions
    const localT = (timeSec - 25) / 30;
    const box = drawAppShell(ctx, 'Market Explorer', false, 'usd', 0);

    // Category filter tabs
    const cats = ['All Assets', 'Solana Ecosystem', 'DeFi', 'Layer 1'];
    const activeCatIdx = localT > 0.2 ? 1 : 0;
    cats.forEach((c, i) => {
      const cx = box.contentX + i * 136;
      const act = i === activeCatIdx;
      drawCard(ctx, cx, box.contentY, 126, 32, 8, act ? '#2563EB' : '#12161F', 'rgba(148,163,184,0.2)');
      ctx.fillStyle = act ? '#FFFFFF' : '#94A3B8';
      ctx.font = '600 11px "DM Sans", sans-serif';
      ctx.fillText(c, cx + 14, box.contentY + 20);
    });

    // Table card
    const tableY = box.contentY + 46;
    drawCard(ctx, box.contentX, tableY, box.contentW, 380, 12, '#12161F', 'rgba(148,163,184,0.18)');
    ctx.fillStyle = '#64748B';
    ctx.font = '600 11px "DM Sans", sans-serif';
    ctx.fillText('#', box.contentX + 18, tableY + 26);
    ctx.fillText('Asset', box.contentX + 56, tableY + 26);
    ctx.fillText('Price', box.contentX + 270, tableY + 26);
    ctx.fillText('24h', box.contentX + 390, tableY + 26);
    ctx.fillText('7d Trend', box.contentX + 510, tableY + 26);
    ctx.fillText('Quick Actions', box.contentX + 700, tableY + 26);

    const rows = [
      { rank: '1', name: 'Solana', sym: 'SOL', price: solPrice, chg: '+4.62%', up: true, spark: [162, 165, 169, 173, 170, 181, 188] },
      { rank: '2', name: 'Jupiter', sym: 'JUP', price: jupPrice, chg: '+6.14%', up: true, spark: [0.95, 1.0, 0.99, 1.05, 1.08, 1.12, 1.14] },
      { rank: '3', name: 'Raydium', sym: 'RAY', price: rayPrice, chg: '+3.40%', up: true, spark: [4.2, 4.35, 4.3, 4.5, 4.65, 4.71, 4.82] },
      { rank: '4', name: 'Bitcoin', sym: 'BTC', price: btcPrice, chg: '+1.85%', up: true, spark: [91, 92, 93, 92.5, 94, 95, 96.4] },
      { rank: '5', name: 'Ethereum', sym: 'ETH', price: ethPrice, chg: '-0.42%', up: false, spark: [3500, 3490, 3460, 3440, 3430, 3415, 3410] },
    ];

    const starredFirst = localT > 0.55;
    rows.forEach((r, idx) => {
      const ry = tableY + 42 + idx * 62;
      if (idx === 0 && localT > 0.45) {
        drawCard(ctx, box.contentX + 8, ry, box.contentW - 16, 54, 8, 'rgba(37,99,235,0.1)', 'rgba(59,130,246,0.35)');
      }
      ctx.fillStyle = '#64748B';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText(r.rank, box.contentX + 18, ry + 32);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px "DM Sans", sans-serif';
      ctx.fillText(`${r.name}`, box.contentX + 56, ry + 26);
      ctx.fillStyle = '#64748B';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(r.sym, box.contentX + 56, ry + 42);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(r.price, box.contentX + 270, ry + 32);

      ctx.fillStyle = r.up ? '#10B981' : '#F43F5E';
      ctx.fillText(r.chg, box.contentX + 390, ry + 32);

      drawSparkline(ctx, box.contentX + 505, ry + 14, 110, 26, r.spark, r.up ? '#10B981' : '#F43F5E');

      // Star button
      const starOn = idx === 0 && starredFirst;
      drawCard(ctx, box.contentX + 700, ry + 12, 34, 30, 7, starOn ? 'rgba(245,158,11,0.2)' : '#161D2B', starOn ? '#F59E0B' : 'rgba(148,163,184,0.2)');
      ctx.fillStyle = starOn ? '#FBBF24' : '#94A3B8';
      ctx.font = '600 14px "DM Sans", sans-serif';
      ctx.fillText('★', box.contentX + 710, ry + 32);

      // Alert Bell button
      drawCard(ctx, box.contentX + 744, ry + 12, 34, 30, 7, '#161D2B', 'rgba(148,163,184,0.2)');
      ctx.fillStyle = idx === 0 && localT > 0.72 ? '#60A5FA' : '#94A3B8';
      ctx.fillText('🔔', box.contentX + 753, ry + 32);
    });

    // Quick Alert Modal popup at 0.75..1.0
    if (localT > 0.74) {
      const p = easeOutCubic((localT - 0.74) / 0.15);
      ctx.save();
      ctx.globalAlpha = p;
      drawCard(ctx, box.contentX + 460, box.contentY + 95, 360, 200, 14, '#151C2B', '#3B82F6', 1.6);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Quick Price Alert · SOL', box.contentX + 484, box.contentY + 128);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '400 12px "DM Sans", sans-serif';
      ctx.fillText('Condition: ABOVE   ·   Frequency: ONE_TIME', box.contentX + 484, box.contentY + 154);
      drawCard(ctx, box.contentX + 484, box.contentY + 174, 312, 38, 8, '#0D1119', 'rgba(148,163,184,0.25)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText('$200.00', box.contentX + 500, box.contentY + 198);
      drawCard(ctx, box.contentX + 484, box.contentY + 230, 312, 38, 8, '#2563EB');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px "DM Sans", sans-serif';
      ctx.fillText('Create Price Alert', box.contentX + 585, box.contentY + 254);
      ctx.restore();
    }

    const curX = localT < 0.45 ? box.contentX + 180 : box.contentX + 716;
    const curY = localT < 0.45 ? box.contentY + 16 : tableY + 70;
    drawCursor(ctx, curX, curY, localT > 0.5 && localT < 0.62 ? (localT - 0.5) / 0.12 : 0);
  } else if (timeSec < 95) {
    // SCENE 3: Solana Token Vitality & DEX Pools / Survival Cohorts
    const localT = (timeSec - 55) / 40;
    const box = drawAppShell(ctx, 'Solana Analytics', false, 'usd', 0);

    if (localT < 0.52) {
      // Token Vitality Inspector
      drawCard(ctx, box.contentX, box.contentY, box.contentW, 74, 12, '#12161F', '#3B82F6', 1.4);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 11px "DM Sans", sans-serif';
      ctx.fillText('Solana Token Vitality & Lifecycle Inspector (SPL Mint or Symbol)', box.contentX + 18, box.contentY + 24);
      drawCard(ctx, box.contentX + 18, box.contentY + 34, 680, 28, 7, '#0B0E14', 'rgba(148,163,184,0.25)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN  (JUP)', box.contentX + 30, box.contentY + 52);
      drawCard(ctx, box.contentX + 710, box.contentY + 34, 150, 28, 7, '#2563EB');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 11px "DM Sans", sans-serif';
      ctx.fillText('Inspect Token', box.contentX + 748, box.contentY + 52);

      // Verdict header
      const reveal = easeOutCubic((localT - 0.1) / 0.25);
      ctx.save();
      ctx.globalAlpha = reveal;
      drawCard(ctx, box.contentX, box.contentY + 92, box.contentW, 72, 12, '#12161F', 'rgba(16,185,129,0.45)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Jupiter (JUP)  ·  Established (30d+)', box.contentX + 20, box.contentY + 124);
      ctx.fillStyle = '#10B981';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText('● Alive & Active  ·  Liquidity Verified', box.contentX + 20, box.contentY + 148);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillText(jupPrice, box.contentX + 750, box.contentY + 136);

      // 4 Safety Verification Cards
      const checks = [
        ['Mint Authority', 'REVOKED ✓', 'Supply cannot be inflated', '#10B981'],
        ['Freeze Authority', 'REVOKED ✓', 'Wallets cannot be frozen', '#10B981'],
        ['Pool Liquidity', '$42.8M', 'Deep Raydium / Orca depth', '#3B82F6'],
        ['Top-10 Holders', '18.4%', 'Healthy distribution', '#10B981'],
      ];
      checks.forEach(([title, badge, desc, col], idx) => {
        const cx = box.contentX + (idx % 2) * 448;
        const cy = box.contentY + 180 + Math.floor(idx / 2) * 116;
        drawCard(ctx, cx, cy, 432, 102, 12, '#12161F', 'rgba(148,163,184,0.18)');
        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 12px "DM Sans", sans-serif';
        ctx.fillText(title, cx + 20, cy + 28);
        ctx.fillStyle = col;
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.fillText(badge, cx + 20, cy + 58);
        ctx.fillStyle = '#64748B';
        ctx.font = '400 12px "DM Sans", sans-serif';
        ctx.fillText(desc, cx + 20, cy + 82);
      });
      ctx.restore();
    } else {
      // DEX Pool OHLCV + 7d/30d Survival Cohort Tracker
      const p = easeOutCubic((localT - 0.52) / 0.25);
      drawCard(ctx, box.contentX, box.contentY, 550, 416, 12, '#12161F', 'rgba(148,163,184,0.18)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('SOL / USDC · Raydium CLMM OHLCV', box.contentX + 20, box.contentY + 32);
      ctx.fillStyle = '#10B981';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText(`${solPrice}  ·  24h Liquidity: $118.4M`, box.contentX + 20, box.contentY + 54);

      // Draw stylized candlesticks
      const candleCount = 24;
      for (let i = 0; i < candleCount; i++) {
        const cx = box.contentX + 26 + i * 21;
        const wave = Math.sin(i * 0.45) * 35 + i * 2.2;
        const base = box.contentY + 250 - wave;
        const isUp = i % 3 !== 1;
        const bodyH = 16 + ((i * 11) % 24);
        ctx.strokeStyle = isUp ? '#10B981' : '#F43F5E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + 5, base - 16);
        ctx.lineTo(cx + 5, base + bodyH + 12);
        ctx.stroke();
        ctx.fillStyle = isUp ? '#10B981' : '#F43F5E';
        ctx.fillRect(cx, base, 10, bodyH * p);
      }

      // Survival Cohorts Right Panel
      drawCard(ctx, box.contentX + 568, box.contentY, 312, 416, 12, '#12161F', '#3B82F6', 1.4);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Token Survival Cohorts', box.contentX + 588, box.contentY + 32);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '400 12px "DM Sans", sans-serif';
      ctx.fillText('Pools retaining liquidity thresholds', box.contentX + 588, box.contentY + 52);

      const cohorts = [
        ['7-Day Cohort Survival', '41.8%', 0.42, '#3B82F6'],
        ['30-Day Retention', '24.5%', 0.25, '#10B981'],
        ['Healthy Liquidity Pools', '68.0%', 0.68, '#10B981'],
      ];
      cohorts.forEach(([lbl, pctStr, frac, col], idx) => {
        const cy = box.contentY + 90 + idx * 96;
        ctx.fillStyle = '#E2E8F0';
        ctx.font = '600 12px "DM Sans", sans-serif';
        ctx.fillText(String(lbl), box.contentX + 588, cy);
        ctx.fillStyle = String(col);
        ctx.font = '700 20px "JetBrains Mono", monospace';
        ctx.fillText(String(pctStr), box.contentX + 588, cy + 28);
        drawCard(ctx, box.contentX + 588, cy + 40, 272, 10, 5, '#1E293B');
        drawCard(ctx, box.contentX + 588, cy + 40, Math.max(16, 272 * Number(frac) * p), 10, 5, String(col));
      });
    }
  } else if (timeSec < 125) {
    // SCENE 4: Connect a wallet on Solana -> My Wallet Portfolio
    const localT = (timeSec - 95) / 30;
    const box = drawAppShell(ctx, 'My Wallet', false, 'usd', 0);

    if (localT < 0.3) {
      // Step 1: Welcome Modal ("You'll need a wallet on Solana to continue")
      const stepT = localT / 0.3;
      drawCard(ctx, box.contentX + 240, box.contentY + 20, 400, 360, 16, '#101322', '#3B82F6', 1.6);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText("You'll need a wallet on", box.contentX + 335, box.contentY + 66);
      ctx.fillText('Solana to continue', box.contentX + 360, box.contentY + 90);

      // Gradient ring emblem
      ctx.beginPath();
      ctx.arc(box.contentX + 440, box.contentY + 165, 42, 0, Math.PI * 2);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#60A5FA';
      ctx.font = '700 26px "DM Sans", sans-serif';
      ctx.fillText('◈', box.contentX + 429, box.contentY + 174);

      drawCard(ctx, box.contentX + 276, box.contentY + 240, 328, 42, 10, '#2563EB');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px "DM Sans", sans-serif';
      ctx.fillText('Get started', box.contentX + 404, box.contentY + 266);

      ctx.fillStyle = stepT > 0.45 ? '#FFFFFF' : '#94A3B8';
      ctx.font = '500 12px "DM Sans", sans-serif';
      ctx.fillText('Already have a wallet? View options ⌄', box.contentX + 322, box.contentY + 318);

      const curX = box.contentX + 440;
      const curY = box.contentY + 260 + 54 * easeInOutCubic(stepT / 0.65);
      drawCursor(ctx, curX, curY, stepT > 0.65 ? (stepT - 0.65) / 0.25 : 0);
    } else if (localT < 0.63) {
      // Step 2: Options Modal ("Connect a wallet on Solana to continue" + More options)
      const stepT = (localT - 0.3) / 0.33;
      const showMore = stepT > 0.38;
      drawCard(
        ctx,
        box.contentX + 230,
        box.contentY + 8,
        420,
        showMore ? 404 : 330,
        16,
        '#101322',
        '#3B82F6',
        1.6
      );
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Connect a wallet on Solana', box.contentX + 326, box.contentY + 46);
      ctx.fillText('to continue', box.contentX + 392, box.contentY + 68);

      const providers = [
        ['Phantom', 'Extension', '#6366F1'],
        ['Solflare', 'Extension', '#F59E0B'],
        ['Backpack', 'Extension', '#F43F5E'],
      ];
      providers.forEach(([name, status, col], idx) => {
        const py = box.contentY + 90 + idx * 44;
        const active = idx === 0 && !showMore;
        drawCard(
          ctx,
          box.contentX + 258,
          py,
          364,
          38,
          10,
          active ? '#191E34' : '#0E121E',
          active ? '#3B82F6' : 'rgba(148,163,184,0.18)'
        );
        drawCard(ctx, box.contentX + 270, py + 7, 24, 24, 12, col);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 13px "DM Sans", sans-serif';
        ctx.fillText(name, box.contentX + 306, py + 24);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 11px "DM Sans", sans-serif';
        ctx.fillText(status, box.contentX + 556, py + 24);
      });

      if (showMore) {
        // Expanded Base58 Read-Only Form
        drawCard(ctx, box.contentX + 258, box.contentY + 232, 364, 34, 8, '#0A0D16', 'rgba(148,163,184,0.25)');
        ctx.fillStyle = '#E2E8F0';
        ctx.font = '500 11px "DM Sans", sans-serif';
        ctx.fillText('Main Treasury', box.contentX + 272, box.contentY + 253);

        drawCard(ctx, box.contentX + 258, box.contentY + 274, 364, 34, 8, '#0A0D16', '#3B82F6');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillText('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', box.contentX + 272, box.contentY + 295);

        drawCard(ctx, box.contentX + 258, box.contentY + 318, 364, 36, 9, '#2563EB');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 12px "DM Sans", sans-serif';
        ctx.fillText('Track Public Address', box.contentX + 375, box.contentY + 340);

        ctx.fillStyle = '#10B981';
        ctx.font = '500 10px "DM Sans", sans-serif';
        ctx.fillText('✓ Read-only public key inspection. Private keys are never requested.', box.contentX + 268, box.contentY + 374);
      } else {
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '500 12px "DM Sans", sans-serif';
        ctx.fillText('More options ⌄', box.contentX + 528, box.contentY + 254);
      }

      const curX = showMore ? box.contentX + 435 : box.contentX + 558;
      const curY = showMore ? box.contentY + 336 : box.contentY + 250;
      drawCursor(
        ctx,
        curX,
        curY,
        (stepT > 0.25 && stepT < 0.38) || stepT > 0.78 ? ((stepT % 0.25) / 0.15) : 0
      );
    } else {
      // Wallet Portfolio View
      drawCard(ctx, box.contentX, box.contentY, box.contentW, 96, 12, '#12161F', 'rgba(16,185,129,0.35)');
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 12px "DM Sans", sans-serif';
      ctx.fillText('Phantom Main · 7xKX...9pQz (Mainnet-Beta)', box.contentX + 20, box.contentY + 30);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 28px "JetBrains Mono", monospace';
      ctx.fillText('$14,820.50', box.contentX + 20, box.contentY + 70);
      ctx.fillStyle = '#10B981';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText('48.50 SOL + 6 SPL Tokens', box.contentX + 240, box.contentY + 68);

      // Token Holdings Table
      drawCard(ctx, box.contentX, box.contentY + 114, 540, 300, 12, '#12161F', 'rgba(148,163,184,0.18)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('On-Chain SPL Holdings', box.contentX + 20, box.contentY + 144);
      const holdings = [
        ['SOL', 'Solana (Native)', '48.50', '$9,137.40'],
        ['JUP', 'Jupiter', '3,200.00', '$3,648.00'],
        ['USDC', 'USD Coin', '2,035.10', '$2,035.10'],
      ];
      holdings.forEach(([sym, nm, amt, val], idx) => {
        const hy = box.contentY + 170 + idx * 72;
        drawCard(ctx, box.contentX + 16, hy, 508, 58, 9, '#0E131D', 'rgba(148,163,184,0.12)');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 13px "DM Sans", sans-serif';
        ctx.fillText(`${sym}  ·  ${nm}`, box.contentX + 32, hy + 26);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillText(`Qty: ${amt}`, box.contentX + 32, hy + 44);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 14px "JetBrains Mono", monospace';
        ctx.fillText(val, box.contentX + 410, hy + 34);
      });

      // Recent Mainnet Signatures
      drawCard(ctx, box.contentX + 558, box.contentY + 114, 322, 300, 12, '#12161F', 'rgba(148,163,184,0.18)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Confirmed Signatures', box.contentX + 578, box.contentY + 144);
      ['5kR9...m8Qx · Confirmed', '3pL2...v4Tn · Confirmed', '9wZ1...c7Kp · Confirmed'].forEach((tx, idx) => {
        const ty = box.contentY + 174 + idx * 70;
        drawCard(ctx, box.contentX + 574, ty, 290, 54, 9, '#0E131D');
        ctx.fillStyle = '#10B981';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText('✓ Mainnet-Beta', box.contentX + 590, ty + 22);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(tx, box.contentX + 590, ty + 40);
      });
    }
  } else if (timeSec < 155) {
    // SCENE 5: Watchlist Price Alerts & Portfolio P&L
    const localT = (timeSec - 125) / 30;
    const isAlerts = localT < 0.5;
    const box = drawAppShell(ctx, isAlerts ? 'My Watchlist' : 'Portfolio', false, 'usd', isAlerts && localT > 0.25 ? 1 : 0);

    if (isAlerts) {
      drawCard(ctx, box.contentX, box.contentY, 420, 412, 12, '#12161F', '#3B82F6', 1.4);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Live Price Alert Engine', box.contentX + 20, box.contentY + 34);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '400 12px "DM Sans", sans-serif';
      ctx.fillText('Evaluated continuously on every WebSocket tick', box.contentX + 20, box.contentY + 56);

      const alertItems = [
        ['SOL ABOVE $185.00', 'TRIGGERED ✓', '#10B981'],
        ['BTC ABOVE $100,000', 'ACTIVE · WATCHING', '#3B82F6'],
        ['JUP BELOW $0.95', 'ACTIVE · WATCHING', '#3B82F6'],
      ];
      alertItems.forEach(([txt, st, col], idx) => {
        const ay = box.contentY + 84 + idx * 96;
        drawCard(ctx, box.contentX + 20, ay, 380, 78, 10, '#0D1119', col);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 14px "JetBrains Mono", monospace';
        ctx.fillText(txt, box.contentX + 36, ay + 32);
        ctx.fillStyle = col;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(st, box.contentX + 36, ay + 56);
      });

      // Right Live Trigger Toast Preview
      drawCard(ctx, box.contentX + 444, box.contentY, 436, 412, 12, '#12161F', 'rgba(148,163,184,0.18)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Triggered Notification Feed', box.contentX + 464, box.contentY + 34);
      if (localT > 0.2) {
        drawCard(ctx, box.contentX + 464, box.contentY + 64, 396, 86, 10, 'rgba(16,185,129,0.14)', '#10B981', 1.4);
        ctx.fillStyle = '#10B981';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillText('🔔 PRICE ALERT TRIGGERED', box.contentX + 482, box.contentY + 92);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 13px "DM Sans", sans-serif';
        ctx.fillText(`SOL crossed above $185.00 (Live: ${solPrice})`, box.contentX + 482, box.contentY + 122);
      }
    } else {
      // Portfolio P&L
      drawCard(ctx, box.contentX, box.contentY, box.contentW, 110, 12, '#12161F', 'rgba(16,185,129,0.35)');
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 12px "DM Sans", sans-serif';
      ctx.fillText('Tracked Portfolio Value & Unrealized P&L', box.contentX + 20, box.contentY + 30);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 28px "JetBrains Mono", monospace';
      ctx.fillText('$28,450.00', box.contentX + 20, box.contentY + 74);
      ctx.fillStyle = '#10B981';
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText('+$4,920.00 (+20.9%)', box.contentX + 235, box.contentY + 72);

      drawCard(ctx, box.contentX + 680, box.contentY + 32, 176, 40, 9, '#2563EB');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 12px "DM Sans", sans-serif';
      ctx.fillText('+ Record BUY / SELL', box.contentX + 706, box.contentY + 56);

      // Holdings & Activity
      drawCard(ctx, box.contentX, box.contentY + 128, box.contentW, 286, 12, '#12161F', 'rgba(148,163,184,0.18)');
      const pfRows = [
        ['Bitcoin (BTC)', '0.18 BTC', 'Avg $78,500', '+$3,225 (+22.8%)'],
        ['Solana (SOL)', '55.0 SOL', 'Avg $156.00', '+$1,782 (+20.8%)'],
        ['Jupiter (JUP)', '1,200 JUP', 'Avg $1.21', '-$84 (-5.8%)'],
      ];
      pfRows.forEach(([nm, qty, avg, pnl], idx) => {
        const py = box.contentY + 150 + idx * 82;
        drawCard(ctx, box.contentX + 18, py, box.contentW - 36, 66, 9, '#0D1119');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 14px "DM Sans", sans-serif';
        ctx.fillText(nm, box.contentX + 34, py + 28);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.fillText(`${qty}  ·  ${avg}`, box.contentX + 34, py + 48);
        ctx.fillStyle = pnl.startsWith('+') ? '#10B981' : '#F43F5E';
        ctx.font = '700 14px "JetBrains Mono", monospace';
        ctx.fillText(pnl, box.contentX + 660, py + 38);
      });
    }
  } else {
    // SCENE 6: AI Reports (EN/FR) & Google Cloud Sync
    const localT = (timeSec - 155) / 25;
    const box = drawAppShell(ctx, 'Reports', false, 'usd', 0);

    // Language & Period controls
    const langs = ['English', 'French'];
    langs.forEach((l, idx) => {
      const lx = box.contentX + idx * 116;
      const act = (lang === 'en' && idx === 0) || (lang === 'fr' && idx === 1);
      drawCard(ctx, lx, box.contentY, 106, 34, 8, act ? '#2563EB' : '#12161F', 'rgba(148,163,184,0.2)');
      ctx.fillStyle = act ? '#FFFFFF' : '#94A3B8';
      ctx.font = '600 12px "DM Sans", sans-serif';
      ctx.fillText(l, lx + 24, box.contentY + 22);
    });

    drawCard(ctx, box.contentX + 620, box.contentY, 122, 34, 8, '#12161F', 'rgba(148,163,184,0.25)');
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 11px "DM Sans", sans-serif';
    ctx.fillText('Export .MD', box.contentX + 648, box.contentY + 21);

    drawCard(ctx, box.contentX + 754, box.contentY, 126, 34, 8, '#10B981');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('Export .JSON', box.contentX + 780, box.contentY + 21);

    // AI Briefing Card
    drawCard(ctx, box.contentX, box.contentY + 50, box.contentW, 250, 12, '#12161F', 'rgba(59,130,246,0.35)');
    ctx.fillStyle = '#60A5FA';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText('GEMINI AI DAILY INTELLIGENCE  ·  24H / 7D / 30D', box.contentX + 22, box.contentY + 80);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      lang === 'fr'
        ? 'Briefing Marché & Solana On-Chain du Jour'
        : 'Daily Market & Solana On-Chain Briefing',
      box.contentX + 22,
      box.contentY + 112
    );
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '400 13px "DM Sans", sans-serif';
    ctx.fillText(
      lang === 'fr'
        ? '• Structure de marché : liquidité DEX en hausse sur Raydium et Orca (+14% 24h).'
        : '• Market structure: DEX liquidity accelerating across Raydium & Orca (+14% 24h).',
      box.contentX + 22,
      box.contentY + 150
    );
    ctx.fillText(
      lang === 'fr'
        ? '• Risques : vérifiez toujours Mint/Freeze Authority dans Token Vitality avant entrée.'
        : '• Risk factor: verify Mint/Freeze Authority inside Token Vitality before entry.',
      box.contentX + 22,
      box.contentY + 178
    );
    ctx.fillText(
      lang === 'fr'
        ? '• Perspectives : surveillez la dominance BTC et la rotation de secteur Solana DeFi.'
        : '• Outlook: monitor BTC dominance alongside Solana DeFi sector rotation.',
      box.contentX + 22,
      box.contentY + 206
    );

    // Cloud Sync CTA Banner
    const glow = easeOutCubic(localT * 1.5);
    drawCard(ctx, box.contentX, box.contentY + 318, box.contentW, 96, 12, `rgba(37,99,235,${0.12 + glow * 0.08})`, '#3B82F6', 1.4);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      lang === 'fr'
        ? 'CryptoPulse est prêt ! Connectez Google pour la synchronisation cloud.'
        : 'Ready to trade smarter! Sign in with Google for cross-device sync.',
      box.contentX + 24,
      box.contentY + 356
    );
    ctx.fillStyle = '#93C5FD';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.fillText('Watchlist · Price Alerts · Solana Wallets · Portfolio P&L · AI Reports', box.contentX + 24, box.contentY + 382);
    drawCard(ctx, box.contentX + 706, box.contentY + 344, 154, 42, 10, '#2563EB');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 13px "DM Sans", sans-serif';
    ctx.fillText('Sign In Google →', box.contentX + 728, box.contentY + 370);
  }

  // Bottom Captions + Progress Scrim (always rendered on canvas when enabled, ideal for WebM export)
  if (showCaptions) {
    drawCard(ctx, 64, H - 96, W - 128, 76, 12, 'rgba(9, 13, 20, 0.94)', 'rgba(148, 163, 184, 0.22)');
    ctx.fillStyle = '#60A5FA';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(cue.headline[lang], 84, H - 72);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '400 13px "DM Sans", sans-serif';
    const lines = wrapLines(ctx, cue.caption[lang], W - 172).slice(0, 2);
    lines.forEach((line, idx) => {
      ctx.fillText(line, 84, H - 50 + idx * 18);
    });
  }

  // Subtle top progress bar across 180 seconds
  const pct = clamp01(timeSec / TOTAL_DURATION_SEC);
  ctx.fillStyle = 'rgba(148,163,184,0.16)';
  ctx.fillRect(0, 0, W, 4);
  ctx.fillStyle = '#3B82F6';
  ctx.fillRect(0, 0, W * pct, 4);

  // Chapter tick notches on top bar
  PRESENTATION_CHAPTERS.forEach((ch) => {
    if (ch.startSec > 0) {
      ctx.fillStyle = '#070A10';
      ctx.fillRect((ch.startSec / TOTAL_DURATION_SEC) * W - 1, 0, 2, 4);
    }
  });
}
