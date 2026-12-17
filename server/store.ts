import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type StoreRole = 'owner' | 'accountant' | 'admin';

export interface PersistedUserRecord {
  id: string;
  fullName: string;
  businessName: string;
  identifier: string;
  displayIdentifier: string;
  role: StoreRole;
  provider: 'local' | 'google' | 'microsoft' | 'firebase';
  passwordHash?: string;
  passwordSalt?: string;
  createdAt: number;
}

export interface PersistedOwnerTransaction {
  id: string;
  ownerId: string;
  type: 'sale' | 'expense' | 'purchase' | 'udhaar';
  title: string;
  partyName: string;
  category: string;
  amount: number;
  status: 'paid' | 'pending' | 'overdue';
  date: string;
}

export interface PersistedOwnerInventory {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  quantity: number;
  reorderLevel: number;
  unitPrice: number;
  unitsSold: number;
  growthPct: number;
  imageKey: string;
}

export interface PersistedAccountantClient {
  id: string;
  accountantId: string;
  businessName: string;
  contactName: string;
  gstin: string;
  status: 'active' | 'pending' | 'inactive';
  monthlyRevenue: number;
  monthlyExpenses: number;
}

export interface PersistedAccountantInvoice {
  id: string;
  accountantId: string;
  invoiceNumber: string;
  clientName: string;
  amount: number;
  verificationStatus: 'pending' | 'verified' | 'flagged';
  gstComplete: boolean;
  date: string;
}

export interface PersistedResetCode {
  identifier: string;
  userId: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

export interface StoreSnapshot {
  users: PersistedUserRecord[];
  ownerTransactions: Record<string, PersistedOwnerTransaction[]>;
  ownerInventory: Record<string, PersistedOwnerInventory[]>;
  accountantClients: Record<string, PersistedAccountantClient[]>;
  accountantInvoices: Record<string, PersistedAccountantInvoice[]>;
  resetCodes: PersistedResetCode[];
  revokedTokens: Array<{ id: string; exp: number }>;
}

const KV_KEY = 'vyaparmantra:store:v1';

export function hasExternalKvStore(): boolean {
  const url =
    process.env['KV_REST_API_URL']?.trim() ||
    process.env['UPSTASH_REDIS_REST_URL']?.trim() ||
    '';
  const token =
    process.env['KV_REST_API_TOKEN']?.trim() ||
    process.env['UPSTASH_REDIS_REST_TOKEN']?.trim() ||
    '';
  return Boolean(url && token);
}

function getKvConfig(): { url: string; token: string } | null {
  const url =
    process.env['KV_REST_API_URL']?.trim() ||
    process.env['UPSTASH_REDIS_REST_URL']?.trim() ||
    '';
  const token =
    process.env['KV_REST_API_TOKEN']?.trim() ||
    process.env['UPSTASH_REDIS_REST_TOKEN']?.trim() ||
    '';
  if (url && token) return { url: url.replace(/\/+$/, ''), token };
  return null;
}

function getLocalStorePath(): string {
  const isServerless = Boolean(process.env['VERCEL'] || process.env['AWS_LAMBDA_FUNCTION_NAME']);
  if (isServerless) {
    return path.join(os.tmpdir(), 'vyaparmantra-store.json');
  }
  return path.resolve(process.cwd(), '.data', 'vyaparmantra-store.json');
}

export function createEmptySnapshot(): StoreSnapshot {
  return {
    users: [],
    ownerTransactions: {},
    ownerInventory: {},
    accountantClients: {},
    accountantInvoices: {},
    resetCodes: [],
    revokedTokens: [],
  };
}

export async function readStoreSnapshot(): Promise<StoreSnapshot> {
  const kv = getKvConfig();
  if (kv) {
    try {
      const resp = await fetch(kv.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kv.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['GET', KV_KEY]),
      });
      if (resp.ok) {
        const body = (await resp.json()) as { result?: string | null };
        if (typeof body.result === 'string' && body.result) {
          const parsed = JSON.parse(body.result) as Partial<StoreSnapshot>;
          return { ...createEmptySnapshot(), ...parsed };
        }
      }
    } catch (err) {
      console.warn('KV store read failed, falling back to local file store:', err);
    }
  }

  try {
    const filePath = getLocalStorePath();
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreSnapshot>;
    return { ...createEmptySnapshot(), ...parsed };
  } catch {
    return createEmptySnapshot();
  }
}

export async function writeStoreSnapshot(snapshot: StoreSnapshot): Promise<void> {
  const serialized = JSON.stringify(snapshot);
  const kv = getKvConfig();
  if (kv) {
    try {
      await fetch(kv.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kv.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['SET', KV_KEY, serialized]),
      });
    } catch (err) {
      console.warn('KV store write failed:', err);
    }
  }

  try {
    const filePath = getLocalStorePath();
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, serialized, 'utf8');
  } catch (err) {
    console.warn('Local file store write warning:', err);
  }
}

// Shared memory state hydrated from persistent storage
const g = globalThis as typeof globalThis & {
  __vmUsers?: Map<string, PersistedUserRecord>;
  __vmIdentifierIndex?: Map<string, string>;
  __vmOwnerTx?: Map<string, PersistedOwnerTransaction[]>;
  __vmOwnerInv?: Map<string, PersistedOwnerInventory[]>;
  __vmAcctClients?: Map<string, PersistedAccountantClient[]>;
  __vmAcctInvoices?: Map<string, PersistedAccountantInvoice[]>;
  __vmResetCodesMap?: Map<string, PersistedResetCode>;
  __vmRevokedTokens?: Map<string, number>;
  __vmStoreHydrated?: boolean;
  __vmHydratePromise?: Promise<void>;
};

export const usersById: Map<string, PersistedUserRecord> = (g.__vmUsers ??= new Map());
export const userIdByIdentifier: Map<string, string> = (g.__vmIdentifierIndex ??= new Map());
export const ownerTxStore: Map<string, PersistedOwnerTransaction[]> = (g.__vmOwnerTx ??= new Map());
export const ownerInvStore: Map<string, PersistedOwnerInventory[]> = (g.__vmOwnerInv ??= new Map());
export const acctClientStore: Map<string, PersistedAccountantClient[]> = (g.__vmAcctClients ??= new Map());
export const acctInvoiceStore: Map<string, PersistedAccountantInvoice[]> = (g.__vmAcctInvoices ??= new Map());
export const resetCodesMap: Map<string, PersistedResetCode> = (g.__vmResetCodesMap ??= new Map());
export const revokedTokensMap: Map<string, number> = (g.__vmRevokedTokens ??= new Map());

function applySnapshot(snapshot: StoreSnapshot): void {
  usersById.clear();
  userIdByIdentifier.clear();
  for (const u of snapshot.users) {
    usersById.set(u.id, u);
    if (u.identifier) {
      userIdByIdentifier.set(u.identifier, u.id);
    }
  }

  ownerTxStore.clear();
  for (const [k, v] of Object.entries(snapshot.ownerTransactions)) {
    ownerTxStore.set(k, v);
  }

  ownerInvStore.clear();
  for (const [k, v] of Object.entries(snapshot.ownerInventory)) {
    ownerInvStore.set(k, v);
  }

  acctClientStore.clear();
  for (const [k, v] of Object.entries(snapshot.accountantClients)) {
    acctClientStore.set(k, v);
  }

  acctInvoiceStore.clear();
  for (const [k, v] of Object.entries(snapshot.accountantInvoices)) {
    acctInvoiceStore.set(k, v);
  }

  resetCodesMap.clear();
  const now = Date.now();
  for (const rc of snapshot.resetCodes) {
    if (rc.expiresAt > now) {
      resetCodesMap.set(rc.identifier, rc);
    }
  }

  revokedTokensMap.clear();
  for (const rt of snapshot.revokedTokens) {
    if (rt.exp > now) {
      revokedTokensMap.set(rt.id, rt.exp);
    }
  }
}

export async function ensureStoreLoaded(forceRefresh = false): Promise<void> {
  if (g.__vmStoreHydrated && !forceRefresh && !hasExternalKvStore()) {
    return;
  }
  if (!forceRefresh && g.__vmHydratePromise) {
    await g.__vmHydratePromise;
    return;
  }

  g.__vmHydratePromise = (async () => {
    const snapshot = await readStoreSnapshot();
    // Only overwrite non-empty or external store so active warm memory isn't wiped if file doesn't exist yet
    if (
      forceRefresh ||
      !g.__vmStoreHydrated ||
      snapshot.users.length > 0 ||
      Object.keys(snapshot.ownerTransactions).length > 0 ||
      Object.keys(snapshot.accountantClients).length > 0
    ) {
      applySnapshot(snapshot);
    }
    g.__vmStoreHydrated = true;
  })();

  try {
    await g.__vmHydratePromise;
  } finally {
    g.__vmHydratePromise = undefined;
  }
}

export async function persistStore(): Promise<void> {
  const now = Date.now();
  const snapshot: StoreSnapshot = {
    users: Array.from(usersById.values()),
    ownerTransactions: Object.fromEntries(ownerTxStore.entries()),
    ownerInventory: Object.fromEntries(ownerInvStore.entries()),
    accountantClients: Object.fromEntries(acctClientStore.entries()),
    accountantInvoices: Object.fromEntries(acctInvoiceStore.entries()),
    resetCodes: Array.from(resetCodesMap.values()).filter((rc) => rc.expiresAt > now),
    revokedTokens: Array.from(revokedTokensMap.entries())
      .filter(([, exp]) => exp > now)
      .map(([id, exp]) => ({ id, exp })),
  };
  await writeStoreSnapshot(snapshot);
}
