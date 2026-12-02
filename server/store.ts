import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  PortfolioActivity,
  PortfolioAsset,
  PriceAlert,
  SolanaWalletRecord,
  TriggeredNotification,
  UserProfile,
} from '../src/types/crypto.ts';

interface StoredUserAccount {
  id: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  profile: Omit<UserProfile, 'isAuthenticated'>;
}

interface UserWorkspaceData {
  watchlist: string[];
  alerts: PriceAlert[];
  notifications: TriggeredNotification[];
  portfolioAssets: PortfolioAsset[];
  portfolioActivity: PortfolioActivity[];
  wallets: SolanaWalletRecord[];
}

interface AdminCredentialRecord {
  passwordHash: string;
  passwordSalt: string;
  claimedAt: string;
}

interface StoreSchema {
  users: Record<string, StoredUserAccount>;
  emailIndex: Record<string, string>;
  workspaces: Record<string, UserWorkspaceData>;
  adminCredential?: AdminCredentialRecord;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'cryptopulse-store.json');

// Session signing key from env or ephemeral CSPRNG fallback
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export const DEMO_WORKSPACE_ID = 'demo-workspace';

const DEFAULT_AVATAR = '/src/assets/images/avatar_crypto_analyst_1796157230361.jpg';

function createInitialWorkspace(): UserWorkspaceData {
  const now = new Date().toISOString();
  return {
    watchlist: ['bitcoin', 'ethereum', 'solana', 'jupiter-exchange-solana', 'chainlink'],
    alerts: [
      {
        id: 'alert-btc-100k',
        coinId: 'bitcoin',
        symbol: 'BTC',
        name: 'Bitcoin',
        targetPrice: 110000,
        condition: 'ABOVE',
        frequency: 'ONE_TIME',
        isActive: true,
        triggeredCount: 0,
        createdAt: now,
      },
      {
        id: 'alert-sol-180',
        coinId: 'solana',
        symbol: 'SOL',
        name: 'Solana',
        targetPrice: 120,
        condition: 'BELOW',
        frequency: 'ONE_TIME',
        isActive: true,
        triggeredCount: 0,
        createdAt: now,
      },
    ],
    notifications: [],
    portfolioAssets: [
      {
        id: 'asset-btc',
        coinId: 'bitcoin',
        symbol: 'BTC',
        name: 'Bitcoin',
        quantity: 0.28,
        averageBuyPrice: 68400,
        addedAt: now,
      },
      {
        id: 'asset-eth',
        coinId: 'ethereum',
        symbol: 'ETH',
        name: 'Ethereum',
        quantity: 3.4,
        averageBuyPrice: 2650,
        addedAt: now,
      },
      {
        id: 'asset-sol',
        coinId: 'solana',
        symbol: 'SOL',
        name: 'Solana',
        quantity: 42.5,
        averageBuyPrice: 148,
        addedAt: now,
      },
      {
        id: 'asset-usdc',
        coinId: 'usd-coin',
        symbol: 'USDC',
        name: 'USD Coin',
        quantity: 3250,
        averageBuyPrice: 1.0,
        addedAt: now,
      },
    ],
    portfolioActivity: [
      {
        id: 'act-1',
        type: 'RECEIVE',
        coinId: 'solana',
        symbol: 'SOL',
        amount: 15.0,
        priceUsd: 185.4,
        timestamp: new Date(Date.now() - 86400000 * 2).toISOString(),
      },
      {
        id: 'act-2',
        type: 'BUY',
        coinId: 'bitcoin',
        symbol: 'BTC',
        amount: 0.08,
        priceUsd: 89200,
        timestamp: new Date(Date.now() - 86400000 * 6).toISOString(),
      },
      {
        id: 'act-3',
        type: 'BUY',
        coinId: 'ethereum',
        symbol: 'ETH',
        name: undefined as never,
        amount: 1.2,
        priceUsd: 2980,
        timestamp: new Date(Date.now() - 86400000 * 11).toISOString(),
      } as PortfolioActivity,
    ],
    wallets: [
      {
        id: 'wallet-sol-jito',
        label: 'Jito Mainnet Reserve',
        address: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
        provider: 'WatchOnly',
        network: 'mainnet-beta',
        connectedAt: now,
      },
    ],
  };
}

function createInitialDemoProfile(): Omit<UserProfile, 'isAuthenticated'> {
  return {
    id: DEMO_WORKSPACE_ID,
    email: 'guest@cryptopulse.app',
    firstName: 'Tahintsoa',
    lastName: 'Raharinirina',
    phone: '+261 34 00 000 00',
    defaultCurrency: 'usd',
    defaultLanguage: 'English',
    xHandle: '@cryptopulse_sol',
    githubUrl: 'https://github.com/cryptopulse-sol',
    superteamUrl: 'https://earn.superteam.fun',
    bio: 'Web3 developer & Solana ecosystem analyst tracking real-time markets with CoinGecko API.',
    avatarUrl: DEFAULT_AVATAR,
    notificationsEnabled: true,
    soundEnabled: false,
    createdAt: new Date().toISOString(),
  };
}

let store: StoreSchema = loadStore();

function loadStore(): StoreSchema {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as StoreSchema;
      if (parsed && parsed.workspaces) {
        if (!parsed.workspaces[DEMO_WORKSPACE_ID]) {
          parsed.workspaces[DEMO_WORKSPACE_ID] = createInitialWorkspace();
        }
        if (!parsed.users[DEMO_WORKSPACE_ID]) {
          parsed.users[DEMO_WORKSPACE_ID] = {
            id: DEMO_WORKSPACE_ID,
            email: 'guest@cryptopulse.app',
            passwordHash: '',
            passwordSalt: '',
            profile: createInitialDemoProfile(),
          };
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read store file, initializing fresh store:', err);
  }

  const initial: StoreSchema = {
    users: {
      [DEMO_WORKSPACE_ID]: {
        id: DEMO_WORKSPACE_ID,
        email: 'guest@cryptopulse.app',
        passwordHash: '',
        passwordSalt: '',
        profile: createInitialDemoProfile(),
      },
    },
    emailIndex: {},
    workspaces: {
      [DEMO_WORKSPACE_ID]: createInitialWorkspace(),
    },
  };
  saveStore(initial);
  return initial;
}

function saveStore(data: StoreSchema = store): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  if (!storedHash || !salt) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function createSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      jti: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      uid: string;
      exp: number;
    };
    if (!parsed.uid || parsed.exp < Date.now()) return null;
    if (!store.users[parsed.uid]) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

export function registerUser(params: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}): { user: UserProfile; token: string } {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (store.emailIndex[normalizedEmail]) {
    throw new Error('EMAIL_EXISTS');
  }
  const userId = `user-${crypto.randomUUID()}`;
  const { hash, salt } = hashPassword(params.password);
  const now = new Date().toISOString();
  const profile: Omit<UserProfile, 'isAuthenticated'> = {
    id: userId,
    email: normalizedEmail,
    firstName: params.firstName.trim(),
    lastName: params.lastName.trim(),
    phone: '',
    defaultCurrency: 'usd',
    defaultLanguage: 'English',
    xHandle: '',
    githubUrl: '',
    superteamUrl: '',
    bio: '',
    avatarUrl: DEFAULT_AVATAR,
    notificationsEnabled: true,
    soundEnabled: false,
    createdAt: now,
  };
  store.users[userId] = {
    id: userId,
    email: normalizedEmail,
    passwordHash: hash,
    passwordSalt: salt,
    profile,
  };
  store.emailIndex[normalizedEmail] = userId;
  store.workspaces[userId] = createInitialWorkspace();
  saveStore();
  return {
    user: { ...profile, isAuthenticated: true },
    token: createSessionToken(userId),
  };
}

export function loginUser(email: string, password: string): { user: UserProfile; token: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const userId = store.emailIndex[normalizedEmail];
  if (!userId) throw new Error('INVALID_CREDENTIALS');
  const account = store.users[userId];
  if (!account || !verifyPassword(password, account.passwordHash, account.passwordSalt)) {
    throw new Error('INVALID_CREDENTIALS');
  }
  return {
    user: { ...account.profile, isAuthenticated: true },
    token: createSessionToken(userId),
  };
}

export function getUserProfile(userId: string): UserProfile {
  const account = store.users[userId] || store.users[DEMO_WORKSPACE_ID];
  return {
    ...account.profile,
    isAuthenticated: userId !== DEMO_WORKSPACE_ID,
  };
}

export function updateUserProfile(
  userId: string,
  updates: Partial<Omit<UserProfile, 'id' | 'email' | 'isAuthenticated' | 'createdAt'>>
): UserProfile {
  const account = store.users[userId] || store.users[DEMO_WORKSPACE_ID];
  account.profile = {
    ...account.profile,
    ...updates,
  };
  saveStore();
  return {
    ...account.profile,
    isAuthenticated: userId !== DEMO_WORKSPACE_ID,
  };
}

export function updateUserPassword(
  userId: string,
  oldPassword: string,
  newPassword: string
): void {
  if (userId === DEMO_WORKSPACE_ID) {
    throw new Error('AUTH_REQUIRED');
  }
  const account = store.users[userId];
  if (!account) throw new Error('USER_NOT_FOUND');
  if (!verifyPassword(oldPassword, account.passwordHash, account.passwordSalt)) {
    throw new Error('INVALID_PASSWORD');
  }
  const { hash, salt } = hashPassword(newPassword);
  account.passwordHash = hash;
  account.passwordSalt = salt;
  saveStore();
}

export function getWorkspace(userId: string): UserWorkspaceData {
  if (!store.workspaces[userId]) {
    store.workspaces[userId] = createInitialWorkspace();
    saveStore();
  }
  return store.workspaces[userId];
}

export function getAllWorkspaceIds(): string[] {
  return Object.keys(store.workspaces);
}

export function persistStore(): void {
  saveStore();
}

export function getAdminAuthStatus(): { configuredViaEnv: boolean; claimed: boolean } {
  const configuredViaEnv = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const claimed = Boolean(store.adminCredential?.passwordHash);
  return { configuredViaEnv, claimed };
}

function createAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 12,
      jti: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function claimAdminPasscode(passcode: string): string {
  if (process.env.ADMIN_PASSCODE?.trim() || store.adminCredential?.passwordHash) {
    throw new Error('ADMIN_ALREADY_CLAIMED');
  }
  const { hash, salt } = hashPassword(passcode);
  store.adminCredential = {
    passwordHash: hash,
    passwordSalt: salt,
    claimedAt: new Date().toISOString(),
  };
  saveStore();
  return createAdminToken();
}

export function verifyAdminLogin(passcode: string): string {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = crypto.createHash('sha256').update(passcode).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    if (!crypto.timingSafeEqual(a, b)) {
      throw new Error('INVALID_ADMIN_PASSCODE');
    }
    return createAdminToken();
  }

  if (!store.adminCredential?.passwordHash) {
    throw new Error('ADMIN_NOT_CONFIGURED');
  }
  const ok = verifyPassword(
    passcode,
    store.adminCredential.passwordHash,
    store.adminCredential.passwordSalt
  );
  if (!ok) {
    throw new Error('INVALID_ADMIN_PASSCODE');
  }
  return createAdminToken();
}

export function getAdminWorkspacesSummary(): Array<{
  id: string;
  email: string;
  fullName: string;
  isDemo: boolean;
  watchlistCount: number;
  alertsCount: number;
  walletsCount: number;
  portfolioCount: number;
  createdAt: string;
}> {
  return Object.values(store.users).map((account) => {
    const ws = store.workspaces[account.id];
    return {
      id: account.id,
      email: account.email,
      fullName: `${account.profile.firstName} ${account.profile.lastName}`.trim(),
      isDemo: account.id === DEMO_WORKSPACE_ID,
      watchlistCount: ws?.watchlist.length ?? 0,
      alertsCount: ws?.alerts.length ?? 0,
      walletsCount: ws?.wallets.length ?? 0,
      portfolioCount: ws?.portfolioAssets.length ?? 0,
      createdAt: account.profile.createdAt,
    };
  });
}

export function deleteRegisteredUser(userId: string): boolean {
  if (userId === DEMO_WORKSPACE_ID) {
    throw new Error('CANNOT_DELETE_DEMO');
  }
  const account = store.users[userId];
  if (!account) return false;
  delete store.emailIndex[account.email];
  delete store.users[userId];
  delete store.workspaces[userId];
  saveStore();
  return true;
}
