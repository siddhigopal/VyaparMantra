import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type express from 'express';
import {
  persistStore,
  resetCodesMap,
  revokedTokensMap,
  userIdByIdentifier,
  usersById,
  type PersistedUserRecord,
  type StoreRole,
} from './store.ts';

const scryptAsync = promisify(crypto.scrypt);

export type UserRole = StoreRole;
export type UserRecord = PersistedUserRecord;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'siddhigopal53@gmail.com';

export interface PublicUser {
  id: string;
  fullName: string;
  businessName: string;
  identifier: string;
  role: UserRole;
  provider: 'local' | 'google' | 'microsoft' | 'firebase';
}

interface PendingOAuthState {
  nonceHash: string;
  provider: 'google' | 'microsoft';
  role: UserRole;
  expiresAt: number;
}

interface CertCacheEntry {
  certs: Record<string, string>;
  expiresAt: number;
}

interface FirebaseAppletConfig {
  projectId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
}

interface EmailAuthProbeCache {
  enabled: boolean;
  expiresAt: number;
}

interface StatelessSessionPayload {
  jti: string;
  sub: string;
  fullName: string;
  businessName: string;
  identifier: string;
  role: UserRole;
  provider: 'local' | 'google' | 'microsoft' | 'firebase';
  iat: number;
  exp: number;
}

const STATE_TTL_MS = 10 * 60 * 1000;
const RESET_TTL_MS = 10 * 60 * 1000;
const STANDARD_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const REMEMBER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_USERS = 5000;
const MAX_STATES = 1000;
const MAX_RESETS = 1000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const OAUTH_SESSION_COOKIE_NAME = 'oauth_session';

const globalStore = globalThis as typeof globalThis & {
  __vmSessionSecret?: string;
  __vmOAuthStates?: Map<string, PendingOAuthState>;
  __vmFirebaseCerts?: CertCacheEntry;
  __vmFirebaseConfig?: FirebaseAppletConfig;
  __vmFirebaseEmailAuthProbe?: EmailAuthProbeCache;
};

const sessionSecret = (globalStore.__vmSessionSecret ??=
  process.env['SESSION_SECRET']?.trim() || crypto.randomBytes(32).toString('hex'));

const pendingOAuthStates = (globalStore.__vmOAuthStates ??= new Map());

export function getFirebaseConfig(): FirebaseAppletConfig {
  if (globalStore.__vmFirebaseConfig) {
    return globalStore.__vmFirebaseConfig;
  }

  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'firebase-applet-config.json'),
  ];

  for (const cfgPath of candidatePaths) {
    try {
      const raw = fs.readFileSync(cfgPath, 'utf8');
      const parsed = JSON.parse(raw) as FirebaseAppletConfig;
      globalStore.__vmFirebaseConfig = parsed;
      return parsed;
    } catch {
      // Try next path
    }
  }

  return {};
}

export async function detectFirebaseEmailAuthEnabled(): Promise<boolean> {
  const override = process.env['FIREBASE_EMAIL_AUTH_ENABLED']?.trim().toLowerCase();
  if (override === 'true') return true;
  if (override === 'false') return false;

  const cached = globalStore.__vmFirebaseEmailAuthProbe;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.enabled;
  }

  const cfg = getFirebaseConfig();
  if (!cfg.apiKey || !cfg.projectId) {
    return false;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'vyaparmantra_probe_check@example.invalid',
          password: 'ProbeCheckPassword123!',
          returnSecureToken: false,
        }),
      },
    );
    const data = (await resp.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    const msg = String(data?.error?.message || '').toUpperCase();
    const disabled =
      msg.includes('OPERATION_NOT_ALLOWED') || msg.includes('PASSWORD_LOGIN_DISABLED');
    const enabled = !disabled && (resp.ok || msg.includes('EMAIL_NOT_FOUND') || msg.includes('INVALID_LOGIN_CREDENTIALS') || msg.includes('INVALID_PASSWORD'));

    globalStore.__vmFirebaseEmailAuthProbe = {
      enabled,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };
    return enabled;
  } catch {
    return false;
  }
}

export function getAllUsersForAdmin(): PublicUser[] {
  return Array.from(usersById.values()).map(toPublicUser);
}

export function getAppUrl(req?: express.Request): string {
  const configured = process.env['APP_URL']?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  if (req) {
    const forwardedHost = req.headers['x-forwarded-host'];
    const host =
      (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
    if (host) {
      const forwardedProto = req.headers['x-forwarded-proto'];
      const protoRaw = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
      const proto = protoRaw?.split(',')[0]?.trim() || (req.secure ? 'https' : 'http');
      return `${proto}://${host.split(',')[0].trim()}`;
    }
  }
  const vercelUrl = process.env['VERCEL_URL']?.trim();
  if (vercelUrl) {
    return vercelUrl.startsWith('http') ? vercelUrl.replace(/\/+$/, '') : `https://${vercelUrl}`;
  }
  return 'http://localhost:3000';
}

export function isAllowedRequestOrigin(req: express.Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return false;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const requestHosts = new Set<string>();

    const forwardedHost = req.headers['x-forwarded-host'];
    const rawForwarded = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
    if (rawForwarded) {
      for (const h of rawForwarded.split(',')) {
        if (h.trim()) requestHosts.add(h.trim().toLowerCase());
      }
    }
    if (req.headers.host) {
      requestHosts.add(req.headers.host.trim().toLowerCase());
    }

    const appUrl = getAppUrl(req);
    try {
      requestHosts.add(new URL(appUrl).host.toLowerCase());
    } catch {
      // Ignore malformed fallback URL
    }

    if (process.env['VERCEL_URL']?.trim()) {
      requestHosts.add(process.env['VERCEL_URL'].trim().toLowerCase());
    }

    return requestHosts.has(originHost);
  } catch {
    return false;
  }
}

export function getOAuthRedirectUri(provider: 'google' | 'microsoft', req?: express.Request): string {
  return `${getAppUrl(req)}/auth/callback/${provider}`;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env['GOOGLE_CLIENT_ID']?.trim() && process.env['GOOGLE_CLIENT_SECRET']?.trim());
}

export function isMicrosoftOAuthConfigured(): boolean {
  return Boolean(process.env['MICROSOFT_CLIENT_ID']?.trim() && process.env['MICROSOFT_CLIENT_SECRET']?.trim());
}

export function normalizeIdentifier(
  raw: string,
): { valid: boolean; normalized: string; kind: 'email' | 'mobile' | 'invalid' } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120) {
    return { valid: false, normalized: '', kind: 'invalid' };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (emailRegex.test(trimmed)) {
    return { valid: true, normalized: trimmed.toLowerCase(), kind: 'email' };
  }

  const digits = trimmed.replace(/[\s\-().+]/g, '');
  if (/^\d{10,15}$/.test(digits)) {
    const normalized = digits.length === 10 ? `+91${digits}` : `+${digits}`;
    return { valid: true, normalized, kind: 'mobile' };
  }

  return { valid: false, normalized: '', kind: 'invalid' };
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    fullName: user.fullName,
    businessName: user.businessName,
    identifier: user.displayIdentifier,
    role: user.role,
    provider: user.provider,
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

async function hashPassword(password: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return { hash: derived.toString('hex'), salt };
}

async function verifyPassword(password: string, expectedHashHex: string, saltHex: string): Promise<boolean> {
  const derived = (await scryptAsync(password, saltHex, 64)) as Buffer;
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createSessionToken(user: UserRecord, rememberMe = false): string {
  const now = Date.now();
  const ttl = rememberMe ? REMEMBER_SESSION_TTL_MS : STANDARD_SESSION_TTL_MS;
  const payload: StatelessSessionPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    sub: user.id,
    fullName: user.fullName,
    businessName: user.businessName,
    identifier: user.displayIdentifier,
    role: user.role,
    provider: user.provider,
    iat: now,
    exp: now + ttl,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret).update(payloadB64).digest('hex');
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(rawToken: string | undefined): { user: UserRecord; tokenId: string; exp: number } | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig || !/^[a-f0-9]{64}$/.test(sig)) {
    return null;
  }

  const expectedSig = crypto.createHmac('sha256', sessionSecret).update(payloadB64).digest('hex');
  const actualBuf = Buffer.from(sig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as StatelessSessionPayload;
    if (!payload || !payload.jti || !payload.sub || !payload.exp || payload.exp <= Date.now()) {
      return null;
    }
    if (revokedTokensMap.has(payload.jti)) {
      return null;
    }

    const storedUser = usersById.get(payload.sub);
    if (storedUser) {
      return { user: storedUser, tokenId: payload.jti, exp: payload.exp };
    }

    const reconstructed: UserRecord = {
      id: payload.sub,
      fullName: payload.fullName,
      businessName: payload.businessName,
      identifier: payload.identifier.toLowerCase(),
      displayIdentifier: payload.identifier,
      role: payload.role,
      provider: payload.provider,
      createdAt: payload.iat || Date.now(),
    };
    return { user: reconstructed, tokenId: payload.jti, exp: payload.exp };
  } catch {
    return null;
  }
}

export async function revokeSessionToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const verified = verifySessionToken(rawToken);
  if (!verified) return;
  const now = Date.now();
  for (const [id, exp] of revokedTokensMap.entries()) {
    if (exp <= now) revokedTokensMap.delete(id);
  }
  revokedTokensMap.set(verified.tokenId, verified.exp);
  await persistStore();
}

// Cryptographic Firebase ID token verification using Google's public x509 certs (zero IAM needed)
async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const cached = globalStore.__vmFirebaseCerts;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.certs;
  }

  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public certificates');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  globalStore.__vmFirebaseCerts = {
    certs,
    expiresAt: Date.now() + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken | null> {
  try {
    const firebaseConfig = getFirebaseConfig();
    if (!firebaseConfig.projectId) return null;

    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    if (!headerB64 || !payloadB64 || !sigB64) return null;

    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      auth_time?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.iat || payload.iat > nowSec + 300) return null;
    if (payload.aud !== firebaseConfig.projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseConfig.projectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;

    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    const signatureValid = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
    if (!signatureValid) return null;

    return {
      uid: payload.sub,
      email: payload.email || '',
      emailVerified: Boolean(payload.email_verified),
      name: payload.name,
    };
  } catch {
    return null;
  }
}

export async function syncFirebaseUserRecord(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  businessName: string;
  requestedRole: UserRole;
  enforceRoleMatch?: boolean;
}): Promise<{ ok: true; user: UserRecord } | { ok: false; error: string }> {
  const existing = usersById.get(params.uid);
  const isBootstrappedAdmin =
    params.emailVerified && params.email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

  const safeRequestedRole: UserRole =
    params.requestedRole === 'admin' && !isBootstrappedAdmin ? 'owner' : params.requestedRole;

  if (existing) {
    if (params.enforceRoleMatch && existing.role !== safeRequestedRole) {
      const registeredRoleLabel =
        existing.role === 'owner'
          ? 'Business Owner'
          : existing.role === 'accountant'
            ? 'Accountant'
            : 'Admin';
      return {
        ok: false,
        error: `This account is registered under the ${registeredRoleLabel} role. Please select the matching role tab.`,
      };
    }
    return { ok: true, user: existing };
  }

  const user: UserRecord = {
    id: params.uid,
    fullName: params.fullName.trim() || params.email.split('@')[0] || 'VyaparMantra User',
    businessName:
      params.businessName.trim() ||
      (safeRequestedRole === 'accountant'
        ? 'Advisory & Tax Practice'
        : safeRequestedRole === 'admin'
          ? 'VyaparMantra Operations'
          : 'My Retail Enterprise'),
    identifier: params.email.trim().toLowerCase(),
    displayIdentifier: params.email.trim(),
    role: safeRequestedRole,
    provider: 'firebase',
    createdAt: Date.now(),
  };

  usersById.set(user.id, user);
  if (user.identifier) {
    userIdByIdentifier.set(user.identifier, user.id);
  }
  await persistStore();
  return { ok: true, user };
}

export async function registerLocalUser(params: {
  fullName: string;
  businessName: string;
  identifierRaw: string;
  password: string;
  role: UserRole;
}): Promise<{ ok: true; user: UserRecord; token: string } | { ok: false; error: string }> {
  const fullName = params.fullName.trim();
  const businessName = params.businessName.trim();
  if (fullName.length < 2 || fullName.length > 80) {
    return { ok: false, error: 'Please enter your full name (2–80 characters).' };
  }
  if (businessName.length < 2 || businessName.length > 100) {
    return { ok: false, error: 'Please enter your business or firm name.' };
  }
  const idCheck = normalizeIdentifier(params.identifierRaw);
  if (!idCheck.valid) {
    return { ok: false, error: 'Please enter a valid email address or 10-digit mobile number.' };
  }
  if (params.password.length < 8 || params.password.length > 128) {
    return { ok: false, error: 'Password must be between 8 and 128 characters.' };
  }
  if (params.role === 'admin' && idCheck.normalized !== BOOTSTRAPPED_ADMIN_EMAIL) {
    return { ok: false, error: 'Admin role registration is restricted to authorized administrators.' };
  }
  if (userIdByIdentifier.has(idCheck.normalized)) {
    return { ok: false, error: 'An account already exists with this email or mobile number.' };
  }

  while (usersById.size >= MAX_USERS) {
    const oldest = usersById.keys().next().value;
    if (!oldest) break;
    const oldUser = usersById.get(oldest);
    if (oldUser) userIdByIdentifier.delete(oldUser.identifier);
    usersById.delete(oldest);
  }

  const { hash, salt } = await hashPassword(params.password);
  const user: UserRecord = {
    id: crypto.randomUUID(),
    fullName,
    businessName,
    identifier: idCheck.normalized,
    displayIdentifier: params.identifierRaw.trim(),
    role: params.role,
    provider: 'local',
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: Date.now(),
  };

  usersById.set(user.id, user);
  userIdByIdentifier.set(user.identifier, user.id);
  await persistStore();
  const token = createSessionToken(user, false);
  return { ok: true, user, token };
}

export async function authenticateLocalUser(params: {
  identifierRaw: string;
  password: string;
  role: UserRole;
  rememberMe: boolean;
}): Promise<{ ok: true; user: UserRecord; token: string } | { ok: false; error: string }> {
  const idCheck = normalizeIdentifier(params.identifierRaw);
  if (!idCheck.valid) {
    return { ok: false, error: 'Please enter a valid email address or mobile number.' };
  }
  if (!params.password) {
    return { ok: false, error: 'Please enter your password.' };
  }

  const userId = userIdByIdentifier.get(idCheck.normalized);
  if (!userId) {
    return {
      ok: false,
      error: 'No account found with this email or mobile number. Click Sign Up below to create one.',
    };
  }

  const user = usersById.get(userId);
  if (!user || !user.passwordHash || !user.passwordSalt) {
    return {
      ok: false,
      error: 'This account uses social sign-in. Please continue with your sign-in provider.',
    };
  }

  const passwordValid = await verifyPassword(params.password, user.passwordHash, user.passwordSalt);
  if (!passwordValid) {
    return { ok: false, error: 'Incorrect password. Please try again or reset your password.' };
  }

  if (user.role !== params.role) {
    const registeredRoleLabel =
      user.role === 'owner' ? 'Business Owner' : user.role === 'accountant' ? 'Accountant' : 'Admin';
    return {
      ok: false,
      error: `This account is registered under the ${registeredRoleLabel} role. Please select the matching role tab.`,
    };
  }

  const token = createSessionToken(user, params.rememberMe);
  return { ok: true, user, token };
}

export async function createPasswordResetRequest(identifierRaw: string): Promise<
  | { ok: true; displayIdentifier: string; previewCode: string }
  | { ok: false; error: string }
> {
  const idCheck = normalizeIdentifier(identifierRaw);
  if (!idCheck.valid) {
    return { ok: false, error: 'Please enter a valid registered email address or mobile number.' };
  }

  const userId = userIdByIdentifier.get(idCheck.normalized);
  if (!userId) {
    return {
      ok: false,
      error: 'No account found matching that email or mobile number. Please sign up first.',
    };
  }

  const user = usersById.get(userId);
  if (!user || user.provider !== 'local') {
    return {
      ok: false,
      error: 'Social sign-in accounts manage passwords directly through Google or Microsoft.',
    };
  }

  const now = Date.now();
  for (const [key, entry] of resetCodesMap.entries()) {
    if (entry.expiresAt <= now) resetCodesMap.delete(key);
  }
  while (resetCodesMap.size >= MAX_RESETS) {
    const oldest = resetCodesMap.keys().next().value;
    if (!oldest) break;
    resetCodesMap.delete(oldest);
  }

  const code = String(crypto.randomInt(100000, 1000000));
  resetCodesMap.set(idCheck.normalized, {
    identifier: idCheck.normalized,
    userId: user.id,
    codeHash: sha256Hex(code),
    expiresAt: now + RESET_TTL_MS,
    attempts: 0,
  });
  await persistStore();

  return {
    ok: true,
    displayIdentifier: user.displayIdentifier,
    previewCode: code,
  };
}

export async function completePasswordReset(params: {
  identifierRaw: string;
  code: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const idCheck = normalizeIdentifier(params.identifierRaw);
  if (!idCheck.valid) {
    return { ok: false, error: 'Invalid email or mobile number.' };
  }
  if (!/^\d{6}$/.test(params.code.trim())) {
    return { ok: false, error: 'Please enter the 6-digit verification code.' };
  }
  if (params.newPassword.length < 8 || params.newPassword.length > 128) {
    return { ok: false, error: 'New password must be between 8 and 128 characters.' };
  }

  const entry = resetCodesMap.get(idCheck.normalized);
  if (!entry) {
    return { ok: false, error: 'No active reset request found. Please request a new code.' };
  }
  if (entry.expiresAt <= Date.now()) {
    resetCodesMap.delete(idCheck.normalized);
    await persistStore();
    return { ok: false, error: 'Your verification code has expired. Please request a new one.' };
  }
  if (entry.attempts >= 5) {
    resetCodesMap.delete(idCheck.normalized);
    await persistStore();
    return { ok: false, error: 'Too many invalid attempts. Please request a new verification code.' };
  }

  const actualHash = Buffer.from(sha256Hex(params.code.trim()), 'utf8');
  const expectedHash = Buffer.from(entry.codeHash, 'utf8');
  const codeValid =
    actualHash.length === expectedHash.length && crypto.timingSafeEqual(actualHash, expectedHash);
  if (!codeValid) {
    entry.attempts += 1;
    await persistStore();
    return { ok: false, error: 'Incorrect verification code. Please check and try again.' };
  }

  const user = usersById.get(entry.userId);
  if (!user) {
    resetCodesMap.delete(idCheck.normalized);
    await persistStore();
    return { ok: false, error: 'Account could not be located.' };
  }

  const { hash, salt } = await hashPassword(params.newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  resetCodesMap.delete(idCheck.normalized);
  await persistStore();

  return { ok: true };
}

export async function upsertOAuthUser(params: {
  email: string;
  fullName: string;
  provider: 'google' | 'microsoft';
  role: UserRole;
}): Promise<{ user: UserRecord; token: string }> {
  const normalized = params.email.trim().toLowerCase();
  const isBootstrappedAdmin = normalized === BOOTSTRAPPED_ADMIN_EMAIL;
  const safeRole: UserRole =
    params.role === 'admin' && !isBootstrappedAdmin ? 'owner' : params.role;

  const existingId = userIdByIdentifier.get(normalized);
  let user = existingId ? usersById.get(existingId) : undefined;

  if (!user) {
    while (usersById.size >= MAX_USERS) {
      const oldest = usersById.keys().next().value;
      if (!oldest) break;
      const oldUser = usersById.get(oldest);
      if (oldUser) userIdByIdentifier.delete(oldUser.identifier);
      usersById.delete(oldest);
    }

    user = {
      id: crypto.randomUUID(),
      fullName: params.fullName || normalized.split('@')[0] || 'VyaparMantra User',
      businessName:
        safeRole === 'owner'
          ? 'My Retail Enterprise'
          : safeRole === 'accountant'
            ? 'Advisory & Tax Practice'
            : 'VyaparMantra Operations',
      identifier: normalized,
      displayIdentifier: params.email.trim(),
      role: safeRole,
      provider: params.provider,
      createdAt: Date.now(),
    };
    usersById.set(user.id, user);
    userIdByIdentifier.set(user.identifier, user.id);
    await persistStore();
  }

  const token = createSessionToken(user, true);
  return { user, token };
}

export function createOAuthState(
  provider: 'google' | 'microsoft',
  role: UserRole,
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingOAuthStates.entries()) {
    if (entry.expiresAt <= now) pendingOAuthStates.delete(key);
  }
  while (pendingOAuthStates.size >= MAX_STATES) {
    const oldest = pendingOAuthStates.keys().next().value;
    if (!oldest) break;
    pendingOAuthStates.delete(oldest);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingOAuthStates.set(state, {
    nonceHash: sha256Hex(nonce),
    provider,
    role,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  expectedProvider: 'google' | 'microsoft',
): { valid: boolean; role: UserRole } {
  if (!incomingState || !cookieNonce) return { valid: false, role: 'owner' };
  const entry = pendingOAuthStates.get(incomingState);
  if (!entry) return { valid: false, role: 'owner' };
  pendingOAuthStates.delete(incomingState);
  if (entry.expiresAt <= Date.now() || entry.provider !== expectedProvider) {
    return { valid: false, role: 'owner' };
  }

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  return { valid, role: entry.role };
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication could not be completed. You may close this window.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>VyaparMantra Sign-In</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 2rem; color: #171638; background: #F7F3FF;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
