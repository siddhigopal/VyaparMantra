import crypto from 'node:crypto';
import { promisify } from 'node:util';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const scryptAsync = promisify(crypto.scrypt);

export type UserRole = 'owner' | 'accountant' | 'admin';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'siddhigopal53@gmail.com';

export interface UserRecord {
  id: string;
  fullName: string;
  businessName: string;
  identifier: string; // normalized email or phone
  displayIdentifier: string;
  role: UserRole;
  provider: 'local' | 'google' | 'microsoft' | 'firebase';
  passwordHash?: string;
  passwordSalt?: string;
  createdAt: number;
}

export interface PublicUser {
  id: string;
  fullName: string;
  businessName: string;
  identifier: string;
  role: UserRole;
  provider: 'local' | 'google' | 'microsoft' | 'firebase';
}

interface SessionEntry {
  userId: string;
  role: UserRole;
  expiresAt: number;
}

interface ResetCodeEntry {
  userId: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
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

const STATE_TTL_MS = 10 * 60 * 1000;
const RESET_TTL_MS = 10 * 60 * 1000;
const STANDARD_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const REMEMBER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_USERS = 5000;
const MAX_SESSIONS = 5000;
const MAX_STATES = 1000;
const MAX_RESETS = 1000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const OAUTH_SESSION_COOKIE_NAME = 'oauth_session';

const globalStore = globalThis as typeof globalThis & {
  __vmSessionSecret?: string;
  __vmUsers?: Map<string, UserRecord>;
  __vmIdentifierIndex?: Map<string, string>;
  __vmSessions?: Map<string, SessionEntry>;
  __vmResetCodes?: Map<string, ResetCodeEntry>;
  __vmOAuthStates?: Map<string, PendingOAuthState>;
  __vmFirebaseCerts?: CertCacheEntry;
};

const sessionSecret = (globalStore.__vmSessionSecret ??=
  process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex'));

const usersById = (globalStore.__vmUsers ??= new Map());
const userIdByIdentifier = (globalStore.__vmIdentifierIndex ??= new Map());
const sessions = (globalStore.__vmSessions ??= new Map());
const resetCodes = (globalStore.__vmResetCodes ??= new Map());
const pendingOAuthStates = (globalStore.__vmOAuthStates ??= new Map());

export function getAllUsersForAdmin(): PublicUser[] {
  return Array.from(usersById.values()).map(toPublicUser);
}

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getOAuthRedirectUri(provider: 'google' | 'microsoft'): string {
  return `${getAppUrl()}/auth/callback/${provider}`;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env['GOOGLE_CLIENT_ID']?.trim() && process.env['GOOGLE_CLIENT_SECRET']?.trim());
}

export function isMicrosoftOAuthConfigured(): boolean {
  return Boolean(process.env['MICROSOFT_CLIENT_ID']?.trim() && process.env['MICROSOFT_CLIENT_SECRET']?.trim());
}

export function normalizeIdentifier(raw: string): { valid: boolean; normalized: string; kind: 'email' | 'mobile' | 'invalid' } {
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

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [tokenId, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(tokenId);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}

export function createSessionToken(user: UserRecord, rememberMe = false): string {
  pruneExpiredSessions();
  const tokenId = crypto.randomBytes(32).toString('hex');
  const ttl = rememberMe ? REMEMBER_SESSION_TTL_MS : STANDARD_SESSION_TTL_MS;
  sessions.set(tokenId, {
    userId: user.id,
    role: user.role,
    expiresAt: Date.now() + ttl,
  });
  const sig = crypto.createHmac('sha256', sessionSecret).update(tokenId).digest('hex');
  return `${tokenId}.${sig}`;
}

export function verifySessionToken(rawToken: string | undefined): { user: UserRecord; tokenId: string } | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [tokenId, sig] = parts;
  if (!tokenId || !sig || !/^[a-f0-9]{64}$/.test(tokenId) || !/^[a-f0-9]{64}$/.test(sig)) {
    return null;
  }

  const expectedSig = crypto.createHmac('sha256', sessionSecret).update(tokenId).digest('hex');
  const actualBuf = Buffer.from(sig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  const entry = sessions.get(tokenId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(tokenId);
    return null;
  }

  const user = usersById.get(entry.userId);
  if (!user) {
    sessions.delete(tokenId);
    return null;
  }
  return { user, tokenId };
}

export function revokeSessionToken(rawToken: string | undefined): void {
  if (!rawToken) return;
  const [tokenId] = rawToken.split('.');
  if (tokenId) sessions.delete(tokenId);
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

export function syncFirebaseUserRecord(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  businessName: string;
  requestedRole: UserRole;
  enforceRoleMatch?: boolean;
}): { ok: true; user: UserRecord } | { ok: false; error: string } {
  const existing = usersById.get(params.uid);
  const isBootstrappedAdmin =
    params.emailVerified && params.email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

  // Enforce role safety: non-admins or unverified emails cannot self-assign admin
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
      error: 'This account uses Google sign-in. Please continue with Google.',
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

export function createPasswordResetRequest(identifierRaw: string):
  | { ok: true; displayIdentifier: string; previewCode: string }
  | { ok: false; error: string } {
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
  for (const [key, entry] of resetCodes.entries()) {
    if (entry.expiresAt <= now) resetCodes.delete(key);
  }
  while (resetCodes.size >= MAX_RESETS) {
    const oldest = resetCodes.keys().next().value;
    if (!oldest) break;
    resetCodes.delete(oldest);
  }

  const code = String(crypto.randomInt(100000, 1000000));
  resetCodes.set(idCheck.normalized, {
    userId: user.id,
    codeHash: sha256Hex(code),
    expiresAt: now + RESET_TTL_MS,
    attempts: 0,
  });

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

  const entry = resetCodes.get(idCheck.normalized);
  if (!entry) {
    return { ok: false, error: 'No active reset request found. Please request a new code.' };
  }
  if (entry.expiresAt <= Date.now()) {
    resetCodes.delete(idCheck.normalized);
    return { ok: false, error: 'Your verification code has expired. Please request a new one.' };
  }
  if (entry.attempts >= 5) {
    resetCodes.delete(idCheck.normalized);
    return { ok: false, error: 'Too many invalid attempts. Please request a new verification code.' };
  }

  const actualHash = Buffer.from(sha256Hex(params.code.trim()), 'utf8');
  const expectedHash = Buffer.from(entry.codeHash, 'utf8');
  const codeValid = actualHash.length === expectedHash.length && crypto.timingSafeEqual(actualHash, expectedHash);
  if (!codeValid) {
    entry.attempts += 1;
    return { ok: false, error: 'Incorrect verification code. Please check and try again.' };
  }

  const user = usersById.get(entry.userId);
  if (!user) {
    resetCodes.delete(idCheck.normalized);
    return { ok: false, error: 'Account could not be located.' };
  }

  const { hash, salt } = await hashPassword(params.newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  resetCodes.delete(idCheck.normalized);

  for (const [tokenId, session] of sessions.entries()) {
    if (session.userId === user.id) sessions.delete(tokenId);
  }

  return { ok: true };
}

export function upsertOAuthUser(params: {
  email: string;
  fullName: string;
  provider: 'google' | 'microsoft';
  role: UserRole;
}): { user: UserRecord; token: string } {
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
  }

  const token = createSessionToken(user, true);
  return { user, token };
}

export function createOAuthState(provider: 'google' | 'microsoft', role: UserRole): { state: string; nonce: string } {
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
  const valid = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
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
