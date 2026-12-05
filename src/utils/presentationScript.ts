import { AppTab } from '../types/crypto';

export type PresentationLang = 'en' | 'fr';

export const TOTAL_DURATION_SEC = 180;

export interface PresentationCue {
  id: string;
  startSec: number;
  endSec: number;
  headline: Record<PresentationLang, string>;
  caption: Record<PresentationLang, string>;
  actionPill: Record<PresentationLang, string>;
  focusLabel: string;
}

export interface PresentationChapter {
  id: string;
  index: string;
  startSec: number;
  endSec: number;
  targetTab?: AppTab;
  title: Record<PresentationLang, string>;
  summary: Record<PresentationLang, string>;
  keyTakeaway: Record<PresentationLang, string>;
  cues: PresentationCue[];
}

export const PRESENTATION_UI_COPY: Record<
  PresentationLang,
  {
    badge: string;
    modalTitle: string;
    modalSubtitle: string;
    play: string;
    pause: string;
    restart: string;
    voiceOn: string;
    voiceOff: string;
    captionsOn: string;
    captionsOff: string;
    recordVideo: string;
    stopRecord: string;
    exportSrt: string;
    jumpToFeature: string;
    chaptersLabel: string;
    importantOnlyNote: string;
    recordingProgress: string;
    downloadReady: string;
  }
> = {
  en: {
    badge: '3-Minute Walkthrough · Essentials Only',
    modalTitle: 'How to Use CryptoPulse (3:00)',
    modalSubtitle:
      'Focused walkthrough covering only the essential workflows: live markets, Solana token vitality audits, Connect a Wallet on Solana, price alerts, portfolio P&L, and AI reports.',
    play: 'Play',
    pause: 'Pause',
    restart: 'Restart',
    voiceOn: 'Voiceover On',
    voiceOff: 'Voiceover Off',
    captionsOn: 'Captions On',
    captionsOff: 'Captions Off',
    recordVideo: 'Record Video (.webm)',
    stopRecord: 'Stop & Save',
    exportSrt: 'Download Script (.srt)',
    jumpToFeature: 'Open Screen',
    chaptersLabel: '6 Core Workflows',
    importantOnlyNote: 'Only essential workflows are shown — zero filler.',
    recordingProgress: 'Recording video',
    downloadReady: 'WebM video saved to your downloads.',
  },
  fr: {
    badge: 'Présentation 3 Minutes · L’Essentiel Uniquement',
    modalTitle: 'Comment utiliser CryptoPulse (3:00)',
    modalSubtitle:
      'Guide ciblé présentant uniquement les fonctions clés : marchés en direct, audit Solana, connexion portefeuille Solana, alertes de prix, P&L et rapports IA.',
    play: 'Lire',
    pause: 'Pause',
    restart: 'Recommencer',
    voiceOn: 'Voix activée',
    voiceOff: 'Voix coupée',
    captionsOn: 'Sous-titres',
    captionsOff: 'Masqués',
    recordVideo: 'Enregistrer (.webm)',
    stopRecord: 'Arrêter & Sauver',
    exportSrt: 'Télécharger (.srt)',
    jumpToFeature: 'Ouvrir l’écran',
    chaptersLabel: '6 Étapes Essentielles',
    importantOnlyNote: 'Uniquement les fonctions indispensables, sans superflu.',
    recordingProgress: 'Enregistrement',
    downloadReady: 'Vidéo WebM téléchargée.',
  },
};

export const PRESENTATION_CHAPTERS: PresentationChapter[] = [
  {
    id: 'overview',
    index: '01',
    startSec: 0,
    endSec: 25,
    targetTab: 'dashboard',
    title: {
      en: 'Launch Terminal & Quick Controls',
      fr: 'Accès Terminal & Contrôles Clés',
    },
    summary: {
      en: 'Open the Terminal from Showcase, search any coin with Cmd+K, and switch display currency (USD/EUR/BTC).',
      fr: 'Ouvrez le Terminal depuis la vitrine, cherchez un actif via Cmd+K et choisissez la devise (USD/EUR/BTC).',
    },
    keyTakeaway: {
      en: 'Instant live telemetry without sign-up',
      fr: 'Télémétrie en direct sans inscription requise',
    },
    cues: [
      {
        id: 'c1-1',
        startSec: 0,
        endSec: 12,
        headline: {
          en: '1. Enter the Analytics Terminal',
          fr: '1. Ouvrez l’Analytics Terminal',
        },
        caption: {
          en: 'The landing showcase displays live global market cap and Solana Mainnet slot. Click "Open Analytics Terminal" to enter the workspace.',
          fr: 'La vitrine affiche la capitalisation mondiale et le slot Solana en direct. Cliquez sur « Open Analytics Terminal » pour démarrer.',
        },
        actionPill: {
          en: 'Click → Open Analytics Terminal',
          fr: 'Clic → Open Analytics Terminal',
        },
        focusLabel: 'Showcase → Terminal',
      },
      {
        id: 'c1-2',
        startSec: 12,
        endSec: 25,
        headline: {
          en: '2. Instant Search & Currency Switch',
          fr: '2. Recherche Rapide & Devise',
        },
        caption: {
          en: 'Press "/" or Cmd+K to jump to any asset, and toggle USD, EUR, or BTC in the top bar. Live WebSocket ticks update prices automatically.',
          fr: 'Appuyez sur « / » ou Cmd+K pour trouver un actif et basculez entre USD, EUR ou BTC. Les prix s’actualisent en temps réel.',
        },
        actionPill: {
          en: 'Cmd+K · USD / EUR / BTC',
          fr: 'Cmd+K · USD / EUR / BTC',
        },
        focusLabel: 'Top Bar Search & FX',
      },
    ],
  },
  {
    id: 'markets',
    index: '02',
    startSec: 25,
    endSec: 55,
    targetTab: 'markets',
    title: {
      en: 'Market Explorer & One-Click Actions',
      fr: 'Explorateur de Marché & Actions',
    },
    summary: {
      en: 'Filter top assets by category, inspect 1h/24h/7d momentum, star favorites, or set a price alert in one click.',
      fr: 'Filtrez par catégorie, comparez 1h/24h/7d, épinglez en favoris ou créez une alerte en un clic.',
    },
    keyTakeaway: {
      en: 'Spot momentum & pin targets fast',
      fr: 'Repérez les tendances et épinglez vos cibles',
    },
    cues: [
      {
        id: 'c2-1',
        startSec: 25,
        endSec: 40,
        headline: {
          en: '3. Filter Sectors & Live Momentum',
          fr: '3. Filtrage par Secteur & Tendance',
        },
        caption: {
          en: 'Inside Market Explorer, filter by category like Solana Ecosystem or DeFi and sort by 1h, 24h, and 7d sparkline performance.',
          fr: 'Dans Market Explorer, filtrez par catégorie (Solana Ecosystem, DeFi) et comparez les variations 1h, 24h et 7d.',
        },
        actionPill: {
          en: 'Sidebar → Market Explorer',
          fr: 'Menu → Market Explorer',
        },
        focusLabel: 'Market Explorer',
      },
      {
        id: 'c2-2',
        startSec: 40,
        endSec: 55,
        headline: {
          en: '4. Star to Watchlist & Quick Alert',
          fr: '4. Favoris & Alerte Rapide',
        },
        caption: {
          en: 'Click the star icon to pin any coin to your sidebar Watchlist, or click the bell icon to create an instant price alert.',
          fr: 'Cliquez sur l’étoile pour épingler un actif dans votre Watchlist, ou sur la cloche pour créer une alerte immédiate.',
        },
        actionPill: {
          en: '★ Watchlist · 🔔 Quick Alert',
          fr: '★ Watchlist · 🔔 Alerte Rapide',
        },
        focusLabel: 'Row Quick Actions',
      },
    ],
  },
  {
    id: 'solana-vitality',
    index: '03',
    startSec: 55,
    endSec: 95,
    targetTab: 'analytics',
    title: {
      en: 'Solana Vitality Audit & DEX Pools',
      fr: 'Audit Token Solana & Pools DEX',
    },
    summary: {
      en: 'Most critical safety check: paste any SPL mint address to inspect Mint/Freeze authority, liquidity depth, and 7d/30d survival.',
      fr: 'Contrôle sécurité essentiel : collez une adresse SPL pour vérifier Mint/Freeze Authority, liquidité et survie 7j/30j.',
    },
    keyTakeaway: {
      en: 'Verify token safety before trading',
      fr: 'Vérifiez la fiabilité avant d’investir',
    },
    cues: [
      {
        id: 'c3-1',
        startSec: 55,
        endSec: 75,
        headline: {
          en: '5. Audit Any Solana SPL Mint',
          fr: '5. Auditez N’importe Quel Token SPL',
        },
        caption: {
          en: 'In Solana Analytics, paste any SPL mint or symbol (e.g. JUP). Instantly inspect Mint/Freeze authority status, top-10 concentration, and pool liquidity.',
          fr: 'Dans Solana Analytics, saisissez une adresse SPL ou un symbole (ex. JUP). Vérifiez aussitôt Mint/Freeze Authority et concentration Top 10.',
        },
        actionPill: {
          en: 'Token Vitality Inspector',
          fr: 'Inspecteur de Vitalité SPL',
        },
        focusLabel: 'Token Vitality Audit',
      },
      {
        id: 'c3-2',
        startSec: 75,
        endSec: 95,
        headline: {
          en: '6. DEX OHLCV Charts & 7d/30d Survival',
          fr: '6. Graphiques DEX & Survie 7j/30j',
        },
        caption: {
          en: 'Inspect live Raydium and Orca OHLCV charts, compare up to 4 tokens side-by-side, and track 7-day and 30-day pool survival cohorts.',
          fr: 'Analysez les graphiques OHLCV Raydium/Orca, comparez jusqu’à 4 actifs et suivez les taux de survie à 7 et 30 jours.',
        },
        actionPill: {
          en: 'OHLCV Pools · Cohort Retention',
          fr: 'Pools OHLCV · Rétention',
        },
        focusLabel: 'DEX Pools & Survival',
      },
    ],
  },
  {
    id: 'wallet',
    index: '04',
    startSec: 95,
    endSec: 125,
    targetTab: 'solana',
    title: {
      en: 'How to Connect a Wallet on Solana',
      fr: 'Comment connecter un Wallet Solana',
    },
    summary: {
      en: 'Click Connect, choose Phantom, Solflare, or Backpack—or click More options to track any Base58 public address in read-only mode.',
      fr: 'Cliquez sur Connect, choisissez Phantom, Solflare ou Backpack, ou ouvrez More options pour suivre une adresse Base58 en lecture seule.',
    },
    keyTakeaway: {
      en: '100% read-only — never asks for private keys',
      fr: '100% lecture seule — aucune clé privée demandée',
    },
    cues: [
      {
        id: 'c4-1',
        startSec: 95,
        endSec: 104,
        headline: {
          en: '7. Open "Connect a wallet on Solana"',
          fr: '7. Ouvrir « Connect a wallet on Solana »',
        },
        caption: {
          en: 'Click "Connect" in the bottom-left Solana dock or inside My Wallet. Click "Get started" for detected extensions, or "View options" to pick a wallet.',
          fr: 'Cliquez sur « Connect » en bas à gauche ou dans My Wallet. Cliquez sur « Get started » ou sur « View options » pour choisir votre portefeuille.',
        },
        actionPill: {
          en: 'Connect → View options',
          fr: 'Connect → View options',
        },
        focusLabel: 'Wallet Modal Welcome',
      },
      {
        id: 'c4-2',
        startSec: 104,
        endSec: 114,
        headline: {
          en: '8. Select Phantom / Solflare or "More options"',
          fr: '8. Choisir Phantom / Solflare ou « More options »',
        },
        caption: {
          en: 'Click Phantom, Solflare, or Backpack to connect your browser extension, or click "More options" to paste any Base58 public address and click "Track Public Address".',
          fr: 'Sélectionnez Phantom, Solflare ou Backpack, ou cliquez sur « More options » pour coller une adresse Base58 et valider « Track Public Address ».',
        },
        actionPill: {
          en: 'More options → Track Public Address',
          fr: 'More options → Track Public Address',
        },
        focusLabel: 'Connect a Wallet on Solana',
      },
      {
        id: 'c4-3',
        startSec: 114,
        endSec: 125,
        headline: {
          en: '9. Live SPL Valuations & Mainnet Txns',
          fr: '9. Valorisation SPL & Historique Mainnet',
        },
        caption: {
          en: 'My Wallet immediately loads SOL and SPL token balances valued in real time across USD/EUR/BTC alongside confirmed Mainnet-Beta transaction signatures.',
          fr: 'My Wallet affiche aussitôt vos soldes SOL et SPL valorisés en direct ainsi que les dernières signatures confirmées sur Mainnet-Beta.',
        },
        actionPill: {
          en: 'My Wallet · Mainnet-Beta RPC',
          fr: 'My Wallet · Mainnet-Beta RPC',
        },
        focusLabel: 'Wallet Portfolio Breakdown',
      },
    ],
  },
  {
    id: 'alerts-portfolio',
    index: '05',
    startSec: 125,
    endSec: 155,
    targetTab: 'watchlist',
    title: {
      en: 'Automated Alerts & Portfolio P&L',
      fr: 'Alertes Automatiques & Portefeuille P&L',
    },
    summary: {
      en: 'Set ABOVE/BELOW price alerts with sound/browser chimes and log BUY/SELL positions in Portfolio to monitor real-time P&L.',
      fr: 'Configurez des alertes ABOVE/BELOW avec notifications sonores et enregistrez vos achats/ventes pour suivre votre P&L.',
    },
    keyTakeaway: {
      en: 'Never miss target entries or exits',
      fr: 'Ne manquez aucun seuil d’entrée ou sortie',
    },
    cues: [
      {
        id: 'c5-1',
        startSec: 125,
        endSec: 140,
        headline: {
          en: '10. Set Live Price Alerts (ABOVE / BELOW)',
          fr: '10. Alertes de Prix (ABOVE / BELOW)',
        },
        caption: {
          en: 'In My Watchlist, choose a coin, target price, and ABOVE or BELOW condition. When live WebSocket ticks cross it, alerts chime and appear in the bell menu.',
          fr: 'Dans My Watchlist, définissez actif, prix cible et condition ABOVE/BELOW. Dès que le prix franchit le seuil, la notification retentit.',
        },
        actionPill: {
          en: 'My Watchlist → Create Alert',
          fr: 'My Watchlist → Créer Alerte',
        },
        focusLabel: 'Live Alert Engine',
      },
      {
        id: 'c5-2',
        startSec: 140,
        endSec: 155,
        headline: {
          en: '11. Track Cost Basis & P&L in Portfolio',
          fr: '11. Suivi Coût & P&L dans Portfolio',
        },
        caption: {
          en: 'Open Portfolio to record BUY or SELL positions. CryptoPulse automatically calculates allocation weights, average cost basis, and live unrealized P&L.',
          fr: 'Dans Portfolio, enregistrez vos positions BUY ou SELL. CryptoPulse calcule automatiquement répartition, coût moyen et P&L latent.',
        },
        actionPill: {
          en: 'Portfolio → Add / Sell Position',
          fr: 'Portfolio → Ajouter / Vendre',
        },
        focusLabel: 'Portfolio P&L Tracker',
      },
    ],
  },
  {
    id: 'ai-reports',
    index: '06',
    startSec: 155,
    endSec: 180,
    targetTab: 'reports',
    title: {
      en: 'Daily AI Reports & Cloud Sync',
      fr: 'Rapports IA Quotidiens & Sync Cloud',
    },
    summary: {
      en: 'Generate structured Gemini AI market briefings inside Reports, export Markdown/JSON, and sign in with Google to sync everywhere.',
      fr: 'Générez des rapports IA structurés dans Reports, exportez en Markdown/JSON et connectez Google pour synchroniser vos données.',
    },
    keyTakeaway: {
      en: 'Daily clarity + cross-device sync',
      fr: 'Synthèse quotidienne + synchronisation cloud',
    },
    cues: [
      {
        id: 'c6-1',
        startSec: 155,
        endSec: 168,
        headline: {
          en: '12. Generate Daily AI Briefings',
          fr: '12. Générez des Rapports IA Quotidiens',
        },
        caption: {
          en: 'In Reports, select timeframe (24h, 7d, 30d), market focus, and report language, then export clean Markdown or JSON.',
          fr: 'Dans Reports, choisissez la période (24h, 7j, 30j), le thème et la langue, puis exportez l’analyse en Markdown ou JSON.',
        },
        actionPill: {
          en: 'Reports → Generate / Export',
          fr: 'Reports → Générer / Exporter',
        },
        focusLabel: 'AI Market Reports',
      },
      {
        id: 'c6-2',
        startSec: 168,
        endSec: 180,
        headline: {
          en: '13. Optional Google Sign-In for Cloud Sync',
          fr: '13. Connexion Google pour Sync Cloud',
        },
        caption: {
          en: 'You are ready to trade smarter. Click "Sign In" anytime in the top right to permanently sync your Watchlist, Alerts, Wallets, and Portfolio.',
          fr: 'Vous êtes prêt ! Cliquez sur « Sign In » en haut à droite pour sauvegarder durablement Watchlist, Alertes, Portefeuilles et Portfolio.',
        },
        actionPill: {
          en: 'Top Right → Sign In with Google',
          fr: 'Haut Droite → Sign In with Google',
        },
        focusLabel: 'Ready to Use CryptoPulse',
      },
    ],
  },
];

export function getActiveChapterAndCue(currentSec: number): {
  chapter: PresentationChapter;
  cue: PresentationCue;
} {
  const clamped = Math.max(0, Math.min(TOTAL_DURATION_SEC - 0.01, currentSec));
  const chapter =
    PRESENTATION_CHAPTERS.find((c) => clamped >= c.startSec && clamped < c.endSec) ||
    PRESENTATION_CHAPTERS[PRESENTATION_CHAPTERS.length - 1];
  const cue =
    chapter.cues.find((q) => clamped >= q.startSec && clamped < q.endSec) ||
    chapter.cues[chapter.cues.length - 1];
  return { chapter, cue };
}

function formatSrtTime(sec: number): string {
  const whole = Math.floor(sec);
  const ms = Math.floor((sec - whole) * 1000);
  const hh = String(Math.floor(whole / 3600)).padStart(2, '0');
  const mm = String(Math.floor((whole % 3600) / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  const mmm = String(ms).padStart(3, '0');
  return `${hh}:${mm}:${ss},${mmm}`;
}

export function buildPresentationSrt(lang: PresentationLang): string {
  const cues = PRESENTATION_CHAPTERS.flatMap((ch) => ch.cues);
  return cues
    .map((cue, idx) => {
      return [
        String(idx + 1),
        `${formatSrtTime(cue.startSec)} --> ${formatSrtTime(cue.endSec)}`,
        `${cue.headline[lang]}`,
        `${cue.caption[lang]}`,
        '',
      ].join('\n');
    })
    .join('\n');
}
