# SOLANA PULSE (CryptoPulse) — Real-Time Crypto & Solana Market Intelligence

Plateforme Web d'analyse et de visualisation du marché des cryptomonnaies et de l'écosystème **Solana**, intégrant en temps réel **CoinGecko API**, **Solana Mainnet-Beta RPC (`@solana/web3.js`)**, **GeckoTerminal On-Chain DEX**, **PostgreSQL (Drizzle ORM)**, **Firebase Authentication** et **Gemini AI (`@google/genai`)**.

---

## 1. Toromarika Fampandehanana / Setup & Usage Guide

### Prerequisites
- **Node.js** `>= 20`
- **PostgreSQL** (or Cloud SQL instance provisioned in AI Studio)
- **Firebase Project** (configured in `firebase-applet-config.json` for Google Sign-In)
- **API Keys (Optional / Recommended)**:
  - `GEMINI_API_KEY` (required for AI Market Reports)
  - `COINGECKO_API_KEY` (optional Demo or Pro key; works with public CoinGecko API if omitted)
  - `SOLANA_RPC_URL` (optional dedicated Mainnet RPC such as Helius/QuickNode; defaults to public `mainnet-beta.solana.com` + `solana-rpc.publicnode.com` failover)

### Quick Start
1. **Configure Environment Variables**:
   Copy `.env.example` to `.env` (or configure secrets in AI Studio):
   ```bash
   cp .env.example .env
   ```
   Fill in your PostgreSQL credentials (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`), `GEMINI_API_KEY`, and optionally `COINGECKO_API_KEY` and `SOLANA_RPC_URL`.

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Push PostgreSQL Schema (Drizzle ORM)**:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```

4. **Run Development Server (Port 3000)**:
   ```bash
   npm run dev
   ```
   Express serves the REST + WebSocket API and mounts Vite middlewares on `http://localhost:3000`.

5. **Production Build & Start**:
   ```bash
   npm run build
   npm run lint
   npm start
   ```

### User Modes
- **Visitor (Immediate Access)**: Can explore the Dashboard, Market Explorer, Solana Analytics & DEX Pools, Trending Tokens, Market Insights, inspect any Solana wallet address (or Phantom/Solflare/Backpack), and preview AI Market Reports right away.
- **Authenticated User (Google Sign-In via Firebase)**: Persists Watchlists, Price Alerts, Portfolio holdings/trades, Saved Solana Wallets, Notifications, and Saved AI Market Reports in PostgreSQL.
- **Administrator**: Dedicated Administration console (`System -> Administration`) authenticated via Firebase + server-hashed `ADMIN_PASSCODE` (`X-Admin-Token`), providing user management, service health checks, API telemetry/error logs, cache clearing, and generated report audits.

---

## 2. Architecture Technique (3 Couches)

| Layer | Technologies | Responsibility |
| --- | --- | --- |
| **Couche 1 — Présentation** | React 19, TypeScript, Tailwind CSS, Recharts, Motion | Interactive terminal UI, charts, tables, Phantom/Solflare/Backpack adapters, WebSocket live tick flashes |
| **Couche 2 — Traitement** | Node.js, Express, `ws`, `@google/genai`, `zod` | Server-side API proxy, TTL caching & request deduplication, alert evaluation, Gemini AI synthesis, Firebase & Admin auth middleware |
| **Couche 3 — Accès aux données** | PostgreSQL (Drizzle ORM), Firebase Auth, CoinGecko API, Solana RPC | Persistent relational storage (`users`, `watchlists`, `price_alerts`, `portfolio_assets`, `solana_wallets`, `market_reports`, `api_logs`, `market_snapshots`) + live external data |

---

## 3. Fanazavana CoinGecko API — Real Integration

All CoinGecko calls run **strictly server-side** in `server/coingecko.ts` so API keys never leak to the browser, requests are deduplicated (`inFlight` map), and responses use smart TTL caching + `api_logs` telemetry in PostgreSQL.

### Tier & Endpoint Routing
- **Demo / Public Tier** (`COINGECKO_API_TIER="demo"` or empty key):
  - Base URL: `https://api.coingecko.com/api/v3`
  - Header when key is set: `x-cg-demo-api-key`
- **Pro / Analyst / Lite / Enterprise Tier** (`COINGECKO_API_TIER="pro"` etc.):
  - Base URL: `https://pro-api.coingecko.com/api/v3`
  - Header: `x-cg-pro-api-key`

### CoinGecko & On-Chain Endpoints Used in Real Features
| Backend Route | Upstream CoinGecko / GeckoTerminal Endpoint | Application Module |
| --- | --- | --- |
| `GET /api/market/global` | `/global` | Global Market Cap, 24h Volume, BTC/ETH/SOL Dominance, Sentiment & Alt-Season |
| `GET /api/coins/markets` | `/coins/markets?sparkline=true&price_change_percentage=1h,24h,7d` | Dashboard, Market Explorer, Watchlist, Portfolio, Snapshots |
| `GET /api/coins/trending` | `/search/trending` | Dashboard Trending Carousel & Module 4 Trending Tokens |
| `GET /api/market/categories` | `/coins/categories?order=market_cap_desc` | Module 5 Market Insights (Sector Performance Comparison) |
| `GET /api/coins/:id` & `/history` | `/coins/{id}` & `/coins/{id}/market_chart` | Module 3 Solana Analytics, Asset Detail & Performance Comparison |
| `GET /api/coins/search` | `/search?query=...` | Live global token search |
| `GET /api/coins/prices` + `WS /ws` | `/simple/price` (broadcast every 12s) | Live WebSocket ticker updates & Watchlist Price Alert evaluation |
| `GET /api/solana/wallet/:address` | `/simple/token_price/solana` & `/coins/solana/contract/{mint}` | Real-time USD/EUR/BTC valuation & metadata for SPL tokens in user wallets |
| `GET /api/solana/pools` | `geckoterminal.com/api/v2/networks/solana/...` | Solana On-Chain DEX Pools (Raydium, Orca, Meteora, PumpSwap) |
| `GET /api/solana/pools/:addr/ohlcv` | `geckoterminal.com/api/v2/networks/solana/pools/{addr}/ohlcv/{tf}` | Pool OHLCV candles (`15m`, `1H`, `1D`) in Module 3 |

---

## 4. Fanazavana Solana — Real On-Chain Integration

Solana integration operates across both the **frontend wallet adapter layer** (`src/components/SolanaConnectModal.tsx`) and the **backend blockchain RPC engine** (`server/solana.ts`) using `@solana/web3.js`.

### 4.1. Browser Wallet Adapters & Read-Only Security
- Detects injected browser extensions automatically: **Phantom** (`window.phantom.solana`), **Solflare** (`window.solflare`), and **Backpack** (`window.backpack`).
- Supports **Watch-Only / Base58 Public Key** inspection so visitors or users without extensions can inspect any Solana mainnet address immediately.
- **Strictly Read-Only**: Only reads public keys (`provider.connect()`). Private keys, seed phrases, or transaction signatures are **never requested or stored**.

### 4.2. Backend Solana Mainnet-Beta RPC Engine (`server/solana.ts`)
When querying `GET /api/solana/wallet/:address`:
1. **Validation**: Parses and validates the address using `new PublicKey(address)`.
2. **Multi-RPC Failover**: Attempts endpoints in order (`SOLANA_RPC_URL` -> `SOLANA_GATEKEEPER_RPC_URL` -> `https://api.mainnet-beta.solana.com` -> `https://solana-rpc.publicnode.com`) and records latency/status to `api_logs`.
3. **Parallel On-Chain Queries**:
   - `connection.getBalance(pubkey)` -> Converts lamports (`LAMPORTS_PER_SOL`) to native **SOL** balance.
   - `connection.getSlot()` -> Captures current Mainnet slot (also streamed live over WebSocket).
   - `connection.getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_PROGRAM_ID })` -> Parses standard SPL tokens.
   - `connection.getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_2022_PROGRAM_ID })` -> Parses Token-2022 assets.
   - `connection.getSignaturesForAddress(pubkey, { limit: 8 })` -> Retrieves recent confirmed/failed mainnet transaction signatures with direct **Solscan** explorer links.
4. **Cross-Layer CoinGecko Valuation**: Aggregates all non-zero SPL mint balances, resolves known mints (`USDC`, `USDT`, `wSOL`, `JUP`, `BONK`, `WIF`, `PYTH`, `JTO`, `mSOL`, `JitoSOL`, `RAY`, `ORCA`, `RENDER`, `DRIFT`, `KMNO`, etc.) plus dynamic contract lookups via CoinGecko `/simple/token_price/solana` and `/coins/solana/contract/{mint}`, and overlays live WebSocket prices in the UI.

---

## 5. Environment Variables Reference (`.env.example`)

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No (default `3000`) | HTTP + WebSocket server port |
| `GEMINI_API_KEY` | Yes (for AI Reports) | Google Gemini API key used strictly server-side by `server/ai.ts` |
| `COINGECKO_API_KEY` | Optional | CoinGecko Demo or Pro/Analyst API key (`x-cg-demo-api-key` / `x-cg-pro-api-key`) |
| `COINGECKO_API_TIER` | Optional (`demo`) | `"demo"` or `"pro"` / `"analyst"` / `"lite"` / `"enterprise"` |
| `SOLANA_RPC_URL` | Optional | Primary Solana Mainnet-Beta JSON-RPC endpoint |
| `SOLANA_WS_URL` | Optional | Solana WebSocket RPC endpoint for `SOLANA_RPC_URL` |
| `SOLANA_GATEKEEPER_RPC_URL` | Optional | Secondary Solana RPC failover URL |
| `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` | Yes | PostgreSQL connection parameters for Drizzle ORM |
| `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | Yes (for migrations) | PostgreSQL credentials used by `drizzle-kit push` |
| `SESSION_SECRET` | Recommended | Secret (`>= 16` chars) for token signing |
| `ADMIN_PASSCODE` | Optional | Passcode protecting the Administration console (`X-Admin-Token`) |
