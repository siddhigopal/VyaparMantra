// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "gen-lang-client-0315718880",
  appId: "1:861178017989:web:4d7906133c31ff24a258ac",
  apiKey: "AIzaSyCLUyjZFhEKDzGxdsuQSDe3nVuZ4s1S2Wc",
  authDomain: "gen-lang-client-0315718880.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-vyaparmantra-da511d93-99ca-4718-a883-57b3a5d496c9",
  storageBucket: "gen-lang-client-0315718880.firebasestorage.app",
  messagingSenderId: "861178017989",
  measurementId: "",
  oAuthClientId: "861178017989-vdu0k4ikpk13a94jbpch0o09udq4m1lo.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// server/app.ts
import express from "express";
import cookieParser from "cookie-parser";

// server/auth.ts
import crypto from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// server/store.ts
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
var KV_KEY = "vyaparmantra:store:v1";
function hasExternalKvStore() {
  const url = process.env["KV_REST_API_URL"]?.trim() || process.env["UPSTASH_REDIS_REST_URL"]?.trim() || "";
  const token = process.env["KV_REST_API_TOKEN"]?.trim() || process.env["UPSTASH_REDIS_REST_TOKEN"]?.trim() || "";
  return Boolean(url && token);
}
function getKvConfig() {
  const url = process.env["KV_REST_API_URL"]?.trim() || process.env["UPSTASH_REDIS_REST_URL"]?.trim() || "";
  const token = process.env["KV_REST_API_TOKEN"]?.trim() || process.env["UPSTASH_REDIS_REST_TOKEN"]?.trim() || "";
  if (url && token) return { url: url.replace(/\/+$/, ""), token };
  return null;
}
function getLocalStorePath() {
  const isServerless = Boolean(process.env["VERCEL"] || process.env["AWS_LAMBDA_FUNCTION_NAME"]);
  if (isServerless) {
    return path.join(os.tmpdir(), "vyaparmantra-store.json");
  }
  return path.resolve(process.cwd(), ".data", "vyaparmantra-store.json");
}
function createEmptySnapshot() {
  return {
    users: [],
    ownerTransactions: {},
    ownerInventory: {},
    accountantClients: {},
    accountantInvoices: {},
    resetCodes: [],
    revokedTokens: []
  };
}
async function readStoreSnapshot() {
  const kv = getKvConfig();
  if (kv) {
    try {
      const resp = await fetch(kv.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${kv.token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(["GET", KV_KEY])
      });
      if (resp.ok) {
        const body = await resp.json();
        if (typeof body.result === "string" && body.result) {
          const parsed = JSON.parse(body.result);
          return { ...createEmptySnapshot(), ...parsed };
        }
      }
    } catch (err) {
      console.warn("KV store read failed, falling back to local file store:", err);
    }
  }
  try {
    const filePath = getLocalStorePath();
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return { ...createEmptySnapshot(), ...parsed };
  } catch {
    return createEmptySnapshot();
  }
}
async function writeStoreSnapshot(snapshot) {
  const serialized = JSON.stringify(snapshot);
  const kv = getKvConfig();
  if (kv) {
    try {
      await fetch(kv.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${kv.token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(["SET", KV_KEY, serialized])
      });
    } catch (err) {
      console.warn("KV store write failed:", err);
    }
  }
  try {
    const filePath = getLocalStorePath();
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, serialized, "utf8");
  } catch (err) {
    console.warn("Local file store write warning:", err);
  }
}
var g = globalThis;
var usersById = g.__vmUsers ??= /* @__PURE__ */ new Map();
var userIdByIdentifier = g.__vmIdentifierIndex ??= /* @__PURE__ */ new Map();
var ownerTxStore = g.__vmOwnerTx ??= /* @__PURE__ */ new Map();
var ownerInvStore = g.__vmOwnerInv ??= /* @__PURE__ */ new Map();
var acctClientStore = g.__vmAcctClients ??= /* @__PURE__ */ new Map();
var acctInvoiceStore = g.__vmAcctInvoices ??= /* @__PURE__ */ new Map();
var resetCodesMap = g.__vmResetCodesMap ??= /* @__PURE__ */ new Map();
var revokedTokensMap = g.__vmRevokedTokens ??= /* @__PURE__ */ new Map();
function applySnapshot(snapshot) {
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
async function ensureStoreLoaded(forceRefresh = false) {
  if (g.__vmStoreHydrated && !forceRefresh && !hasExternalKvStore()) {
    return;
  }
  if (!forceRefresh && g.__vmHydratePromise) {
    await g.__vmHydratePromise;
    return;
  }
  g.__vmHydratePromise = (async () => {
    const snapshot = await readStoreSnapshot();
    if (forceRefresh || !g.__vmStoreHydrated || snapshot.users.length > 0 || Object.keys(snapshot.ownerTransactions).length > 0 || Object.keys(snapshot.accountantClients).length > 0) {
      applySnapshot(snapshot);
    }
    g.__vmStoreHydrated = true;
  })();
  try {
    await g.__vmHydratePromise;
  } finally {
    g.__vmHydratePromise = void 0;
  }
}
async function persistStore() {
  const now = Date.now();
  const snapshot = {
    users: Array.from(usersById.values()),
    ownerTransactions: Object.fromEntries(ownerTxStore.entries()),
    ownerInventory: Object.fromEntries(ownerInvStore.entries()),
    accountantClients: Object.fromEntries(acctClientStore.entries()),
    accountantInvoices: Object.fromEntries(acctInvoiceStore.entries()),
    resetCodes: Array.from(resetCodesMap.values()).filter((rc) => rc.expiresAt > now),
    revokedTokens: Array.from(revokedTokensMap.entries()).filter(([, exp]) => exp > now).map(([id, exp]) => ({ id, exp }))
  };
  await writeStoreSnapshot(snapshot);
}

// server/auth.ts
var scryptAsync = promisify(crypto.scrypt);
var BOOTSTRAPPED_ADMIN_EMAIL = "siddhigopal53@gmail.com";
var STATE_TTL_MS = 10 * 60 * 1e3;
var RESET_TTL_MS = 10 * 60 * 1e3;
var STANDARD_SESSION_TTL_MS = 24 * 60 * 60 * 1e3;
var REMEMBER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1e3;
var MAX_USERS = 5e3;
var MAX_STATES = 1e3;
var MAX_RESETS = 1e3;
var STATE_COOKIE_NAME = "oauth_state_nonce";
var OAUTH_SESSION_COOKIE_NAME = "oauth_session";
var globalStore = globalThis;
var sessionSecret = globalStore.__vmSessionSecret ??= process.env["SESSION_SECRET"]?.trim() || crypto.randomBytes(32).toString("hex");
var pendingOAuthStates = globalStore.__vmOAuthStates ??= /* @__PURE__ */ new Map();
function getFirebaseConfig() {
  if (globalStore.__vmFirebaseConfig) {
    return globalStore.__vmFirebaseConfig;
  }
  const candidatePaths = [
    path2.resolve(process.cwd(), "firebase-applet-config.json"),
    path2.resolve(path2.dirname(fileURLToPath(import.meta.url)), "..", "firebase-applet-config.json")
  ];
  for (const cfgPath of candidatePaths) {
    try {
      const raw = fs2.readFileSync(cfgPath, "utf8");
      const parsed = JSON.parse(raw);
      globalStore.__vmFirebaseConfig = parsed;
      return parsed;
    } catch {
    }
  }
  return {};
}
async function detectFirebaseEmailAuthEnabled() {
  const override = process.env["FIREBASE_EMAIL_AUTH_ENABLED"]?.trim().toLowerCase();
  if (override === "true") return true;
  if (override === "false") return false;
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
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "vyaparmantra_probe_check@example.invalid",
          password: "ProbeCheckPassword123!",
          returnSecureToken: false
        })
      }
    );
    const data = await resp.json().catch(() => ({}));
    const msg = String(data?.error?.message || "").toUpperCase();
    const disabled = msg.includes("OPERATION_NOT_ALLOWED") || msg.includes("PASSWORD_LOGIN_DISABLED");
    const enabled = !disabled && (resp.ok || msg.includes("EMAIL_NOT_FOUND") || msg.includes("INVALID_LOGIN_CREDENTIALS") || msg.includes("INVALID_PASSWORD"));
    globalStore.__vmFirebaseEmailAuthProbe = {
      enabled,
      expiresAt: Date.now() + 5 * 60 * 1e3
    };
    return enabled;
  } catch {
    return false;
  }
}
function getAllUsersForAdmin() {
  return Array.from(usersById.values()).map(toPublicUser);
}
function getAppUrl(req) {
  const configured = process.env["APP_URL"]?.trim();
  if (configured && configured !== "MY_APP_URL") {
    return configured.replace(/\/+$/, "");
  }
  if (req) {
    const forwardedHost = req.headers["x-forwarded-host"];
    const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
    if (host) {
      const forwardedProto = req.headers["x-forwarded-proto"];
      const protoRaw = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
      const proto = protoRaw?.split(",")[0]?.trim() || (req.secure ? "https" : "http");
      return `${proto}://${host.split(",")[0].trim()}`;
    }
  }
  const vercelUrl = process.env["VERCEL_URL"]?.trim();
  if (vercelUrl) {
    return vercelUrl.startsWith("http") ? vercelUrl.replace(/\/+$/, "") : `https://${vercelUrl}`;
  }
  return "http://localhost:3000";
}
function isAllowedRequestOrigin(req) {
  const originHeader = req.headers.origin;
  if (!originHeader) return false;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const requestHosts = /* @__PURE__ */ new Set();
    const forwardedHost = req.headers["x-forwarded-host"];
    const rawForwarded = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
    if (rawForwarded) {
      for (const h of rawForwarded.split(",")) {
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
    }
    if (process.env["VERCEL_URL"]?.trim()) {
      requestHosts.add(process.env["VERCEL_URL"].trim().toLowerCase());
    }
    return requestHosts.has(originHost);
  } catch {
    return false;
  }
}
function getOAuthRedirectUri(provider, req) {
  return `${getAppUrl(req)}/auth/callback/${provider}`;
}
function isGoogleOAuthConfigured() {
  return Boolean(process.env["GOOGLE_CLIENT_ID"]?.trim() && process.env["GOOGLE_CLIENT_SECRET"]?.trim());
}
function isMicrosoftOAuthConfigured() {
  return Boolean(process.env["MICROSOFT_CLIENT_ID"]?.trim() && process.env["MICROSOFT_CLIENT_SECRET"]?.trim());
}
function normalizeIdentifier(raw) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120) {
    return { valid: false, normalized: "", kind: "invalid" };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (emailRegex.test(trimmed)) {
    return { valid: true, normalized: trimmed.toLowerCase(), kind: "email" };
  }
  const digits = trimmed.replace(/[\s\-().+]/g, "");
  if (/^\d{10,15}$/.test(digits)) {
    const normalized = digits.length === 10 ? `+91${digits}` : `+${digits}`;
    return { valid: true, normalized, kind: "mobile" };
  }
  return { valid: false, normalized: "", kind: "invalid" };
}
function toPublicUser(user) {
  return {
    id: user.id,
    fullName: user.fullName,
    businessName: user.businessName,
    identifier: user.displayIdentifier,
    role: user.role,
    provider: user.provider
  };
}
function sha256Hex(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}
async function hashPassword(password, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, 64);
  return { hash: derived.toString("hex"), salt };
}
async function verifyPassword(password, expectedHashHex, saltHex) {
  const derived = await scryptAsync(password, saltHex, 64);
  const expected = Buffer.from(expectedHashHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
function createSessionToken(user, rememberMe = false) {
  const now = Date.now();
  const ttl = rememberMe ? REMEMBER_SESSION_TTL_MS : STANDARD_SESSION_TTL_MS;
  const payload = {
    jti: crypto.randomBytes(16).toString("hex"),
    sub: user.id,
    fullName: user.fullName,
    businessName: user.businessName,
    identifier: user.displayIdentifier,
    role: user.role,
    provider: user.provider,
    iat: now,
    exp: now + ttl
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", sessionSecret).update(payloadB64).digest("hex");
  return `${payloadB64}.${sig}`;
}
function verifySessionToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return null;
  const parts = rawToken.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig || !/^[a-f0-9]{64}$/.test(sig)) {
    return null;
  }
  const expectedSig = crypto.createHmac("sha256", sessionSecret).update(payloadB64).digest("hex");
  const actualBuf = Buffer.from(sig, "hex");
  const expectedBuf = Buffer.from(expectedSig, "hex");
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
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
    const reconstructed = {
      id: payload.sub,
      fullName: payload.fullName,
      businessName: payload.businessName,
      identifier: payload.identifier.toLowerCase(),
      displayIdentifier: payload.identifier,
      role: payload.role,
      provider: payload.provider,
      createdAt: payload.iat || Date.now()
    };
    return { user: reconstructed, tokenId: payload.jti, exp: payload.exp };
  } catch {
    return null;
  }
}
async function revokeSessionToken(rawToken) {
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
async function getFirebasePublicCerts() {
  const cached = globalStore.__vmFirebaseCerts;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.certs;
  }
  const resp = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
  );
  if (!resp.ok) {
    throw new Error("Failed to fetch Firebase public certificates");
  }
  const certs = await resp.json();
  const cacheControl = resp.headers.get("cache-control") || "";
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  globalStore.__vmFirebaseCerts = {
    certs,
    expiresAt: Date.now() + Math.max(60, maxAgeSec) * 1e3
  };
  return certs;
}
async function verifyFirebaseIdToken(idToken) {
  try {
    const firebaseConfig = getFirebaseConfig();
    if (!firebaseConfig.projectId) return null;
    const parts = idToken.split(".");
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    if (!headerB64 || !payloadB64 || !sigB64) return null;
    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (header.alg !== "RS256" || !header.kid) return null;
    const nowSec = Math.floor(Date.now() / 1e3);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.iat || payload.iat > nowSec + 300) return null;
    if (payload.aud !== firebaseConfig.projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseConfig.projectId}`) return null;
    if (!payload.sub || typeof payload.sub !== "string" || payload.sub.length > 128) return null;
    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${payloadB64}`);
    const signatureValid = verifier.verify(cert, Buffer.from(sigB64, "base64url"));
    if (!signatureValid) return null;
    return {
      uid: payload.sub,
      email: payload.email || "",
      emailVerified: Boolean(payload.email_verified),
      name: payload.name
    };
  } catch {
    return null;
  }
}
async function syncFirebaseUserRecord(params) {
  const existing = usersById.get(params.uid);
  const isBootstrappedAdmin = params.emailVerified && params.email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
  const safeRequestedRole = params.requestedRole === "admin" && !isBootstrappedAdmin ? "owner" : params.requestedRole;
  if (existing) {
    if (params.enforceRoleMatch && existing.role !== safeRequestedRole) {
      const registeredRoleLabel = existing.role === "owner" ? "Business Owner" : existing.role === "accountant" ? "Accountant" : "Admin";
      return {
        ok: false,
        error: `This account is registered under the ${registeredRoleLabel} role. Please select the matching role tab.`
      };
    }
    return { ok: true, user: existing };
  }
  const user = {
    id: params.uid,
    fullName: params.fullName.trim() || params.email.split("@")[0] || "VyaparMantra User",
    businessName: params.businessName.trim() || (safeRequestedRole === "accountant" ? "Advisory & Tax Practice" : safeRequestedRole === "admin" ? "VyaparMantra Operations" : "My Retail Enterprise"),
    identifier: params.email.trim().toLowerCase(),
    displayIdentifier: params.email.trim(),
    role: safeRequestedRole,
    provider: "firebase",
    createdAt: Date.now()
  };
  usersById.set(user.id, user);
  if (user.identifier) {
    userIdByIdentifier.set(user.identifier, user.id);
  }
  await persistStore();
  return { ok: true, user };
}
async function registerLocalUser(params) {
  const fullName = params.fullName.trim();
  const businessName = params.businessName.trim();
  if (fullName.length < 2 || fullName.length > 80) {
    return { ok: false, error: "Please enter your full name (2\u201380 characters)." };
  }
  if (businessName.length < 2 || businessName.length > 100) {
    return { ok: false, error: "Please enter your business or firm name." };
  }
  const idCheck = normalizeIdentifier(params.identifierRaw);
  if (!idCheck.valid) {
    return { ok: false, error: "Please enter a valid email address or 10-digit mobile number." };
  }
  if (params.password.length < 8 || params.password.length > 128) {
    return { ok: false, error: "Password must be between 8 and 128 characters." };
  }
  if (params.role === "admin" && idCheck.normalized !== BOOTSTRAPPED_ADMIN_EMAIL) {
    return { ok: false, error: "Admin role registration is restricted to authorized administrators." };
  }
  if (userIdByIdentifier.has(idCheck.normalized)) {
    return { ok: false, error: "An account already exists with this email or mobile number." };
  }
  while (usersById.size >= MAX_USERS) {
    const oldest = usersById.keys().next().value;
    if (!oldest) break;
    const oldUser = usersById.get(oldest);
    if (oldUser) userIdByIdentifier.delete(oldUser.identifier);
    usersById.delete(oldest);
  }
  const { hash, salt } = await hashPassword(params.password);
  const user = {
    id: crypto.randomUUID(),
    fullName,
    businessName,
    identifier: idCheck.normalized,
    displayIdentifier: params.identifierRaw.trim(),
    role: params.role,
    provider: "local",
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: Date.now()
  };
  usersById.set(user.id, user);
  userIdByIdentifier.set(user.identifier, user.id);
  await persistStore();
  const token = createSessionToken(user, false);
  return { ok: true, user, token };
}
async function authenticateLocalUser(params) {
  const idCheck = normalizeIdentifier(params.identifierRaw);
  if (!idCheck.valid) {
    return { ok: false, error: "Please enter a valid email address or mobile number." };
  }
  if (!params.password) {
    return { ok: false, error: "Please enter your password." };
  }
  const userId = userIdByIdentifier.get(idCheck.normalized);
  if (!userId) {
    return {
      ok: false,
      error: "No account found with this email or mobile number. Click Sign Up below to create one."
    };
  }
  const user = usersById.get(userId);
  if (!user || !user.passwordHash || !user.passwordSalt) {
    return {
      ok: false,
      error: "This account uses social sign-in. Please continue with your sign-in provider."
    };
  }
  const passwordValid = await verifyPassword(params.password, user.passwordHash, user.passwordSalt);
  if (!passwordValid) {
    return { ok: false, error: "Incorrect password. Please try again or reset your password." };
  }
  if (user.role !== params.role) {
    const registeredRoleLabel = user.role === "owner" ? "Business Owner" : user.role === "accountant" ? "Accountant" : "Admin";
    return {
      ok: false,
      error: `This account is registered under the ${registeredRoleLabel} role. Please select the matching role tab.`
    };
  }
  const token = createSessionToken(user, params.rememberMe);
  return { ok: true, user, token };
}
async function createPasswordResetRequest(identifierRaw) {
  const idCheck = normalizeIdentifier(identifierRaw);
  if (!idCheck.valid) {
    return { ok: false, error: "Please enter a valid registered email address or mobile number." };
  }
  const userId = userIdByIdentifier.get(idCheck.normalized);
  if (!userId) {
    return {
      ok: false,
      error: "No account found matching that email or mobile number. Please sign up first."
    };
  }
  const user = usersById.get(userId);
  if (!user || user.provider !== "local") {
    return {
      ok: false,
      error: "Social sign-in accounts manage passwords directly through Google or Microsoft."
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
  const code = String(crypto.randomInt(1e5, 1e6));
  resetCodesMap.set(idCheck.normalized, {
    identifier: idCheck.normalized,
    userId: user.id,
    codeHash: sha256Hex(code),
    expiresAt: now + RESET_TTL_MS,
    attempts: 0
  });
  await persistStore();
  return {
    ok: true,
    displayIdentifier: user.displayIdentifier,
    previewCode: code
  };
}
async function completePasswordReset(params) {
  const idCheck = normalizeIdentifier(params.identifierRaw);
  if (!idCheck.valid) {
    return { ok: false, error: "Invalid email or mobile number." };
  }
  if (!/^\d{6}$/.test(params.code.trim())) {
    return { ok: false, error: "Please enter the 6-digit verification code." };
  }
  if (params.newPassword.length < 8 || params.newPassword.length > 128) {
    return { ok: false, error: "New password must be between 8 and 128 characters." };
  }
  const entry = resetCodesMap.get(idCheck.normalized);
  if (!entry) {
    return { ok: false, error: "No active reset request found. Please request a new code." };
  }
  if (entry.expiresAt <= Date.now()) {
    resetCodesMap.delete(idCheck.normalized);
    await persistStore();
    return { ok: false, error: "Your verification code has expired. Please request a new one." };
  }
  if (entry.attempts >= 5) {
    resetCodesMap.delete(idCheck.normalized);
    await persistStore();
    return { ok: false, error: "Too many invalid attempts. Please request a new verification code." };
  }
  const actualHash = Buffer.from(sha256Hex(params.code.trim()), "utf8");
  const expectedHash = Buffer.from(entry.codeHash, "utf8");
  const codeValid = actualHash.length === expectedHash.length && crypto.timingSafeEqual(actualHash, expectedHash);
  if (!codeValid) {
    entry.attempts += 1;
    await persistStore();
    return { ok: false, error: "Incorrect verification code. Please check and try again." };
  }
  const user = usersById.get(entry.userId);
  if (!user) {
    resetCodesMap.delete(idCheck.normalized);
    await persistStore();
    return { ok: false, error: "Account could not be located." };
  }
  const { hash, salt } = await hashPassword(params.newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  resetCodesMap.delete(idCheck.normalized);
  await persistStore();
  return { ok: true };
}
async function upsertOAuthUser(params) {
  const normalized = params.email.trim().toLowerCase();
  const isBootstrappedAdmin = normalized === BOOTSTRAPPED_ADMIN_EMAIL;
  const safeRole = params.role === "admin" && !isBootstrappedAdmin ? "owner" : params.role;
  const existingId = userIdByIdentifier.get(normalized);
  let user = existingId ? usersById.get(existingId) : void 0;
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
      fullName: params.fullName || normalized.split("@")[0] || "VyaparMantra User",
      businessName: safeRole === "owner" ? "My Retail Enterprise" : safeRole === "accountant" ? "Advisory & Tax Practice" : "VyaparMantra Operations",
      identifier: normalized,
      displayIdentifier: params.email.trim(),
      role: safeRole,
      provider: params.provider,
      createdAt: Date.now()
    };
    usersById.set(user.id, user);
    userIdByIdentifier.set(user.identifier, user.id);
    await persistStore();
  }
  const token = createSessionToken(user, true);
  return { user, token };
}
function createOAuthState(provider, role) {
  const now = Date.now();
  for (const [key, entry] of pendingOAuthStates.entries()) {
    if (entry.expiresAt <= now) pendingOAuthStates.delete(key);
  }
  while (pendingOAuthStates.size >= MAX_STATES) {
    const oldest = pendingOAuthStates.keys().next().value;
    if (!oldest) break;
    pendingOAuthStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  pendingOAuthStates.set(state, {
    nonceHash: sha256Hex(nonce),
    provider,
    role,
    expiresAt: now + STATE_TTL_MS
  });
  return { state, nonce };
}
function consumeOAuthState(incomingState, cookieNonce, expectedProvider) {
  if (!incomingState || !cookieNonce) return { valid: false, role: "owner" };
  const entry = pendingOAuthStates.get(incomingState);
  if (!entry) return { valid: false, role: "owner" };
  pendingOAuthStates.delete(incomingState);
  if (entry.expiresAt <= Date.now() || entry.provider !== expectedProvider) {
    return { valid: false, role: "owner" };
  }
  const expectedBuf = Buffer.from(entry.nonceHash, "utf8");
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), "utf8");
  const valid = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  return { valid, role: entry.role };
}
function renderOAuthCallbackHtml(success, errorMessage) {
  const payload = success ? { type: "OAUTH_AUTH_SUCCESS" } : { type: "OAUTH_AUTH_ERROR", error: errorMessage || "Authentication failed" };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const statusText = success ? "Authentication successful. This window will close automatically." : "Authentication could not be completed. You may close this window.";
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

// server/data.ts
import crypto2 from "node:crypto";
function getOwnerData(ownerId) {
  return {
    transactions: ownerTxStore.get(ownerId) || [],
    inventory: ownerInvStore.get(ownerId) || []
  };
}
async function addOwnerTransaction(ownerId, input) {
  const list = ownerTxStore.get(ownerId) || [];
  const item = {
    ...input,
    id: crypto2.randomUUID(),
    ownerId
  };
  ownerTxStore.set(ownerId, [item, ...list].slice(0, 500));
  await persistStore();
  return item;
}
async function updateOwnerTransactionStatus(ownerId, txId, status) {
  const list = ownerTxStore.get(ownerId) || [];
  const target = list.find((t) => t.id === txId);
  if (!target) return null;
  target.status = status;
  await persistStore();
  return target;
}
async function addOwnerInventory(ownerId, input) {
  const list = ownerInvStore.get(ownerId) || [];
  const item = {
    ...input,
    id: crypto2.randomUUID(),
    ownerId
  };
  ownerInvStore.set(ownerId, [item, ...list].slice(0, 500));
  await persistStore();
  return item;
}
function getAccountantData(accountantId) {
  return {
    clients: acctClientStore.get(accountantId) || [],
    invoices: acctInvoiceStore.get(accountantId) || []
  };
}
async function addAccountantClient(accountantId, input) {
  const list = acctClientStore.get(accountantId) || [];
  const client = {
    ...input,
    id: crypto2.randomUUID(),
    accountantId
  };
  acctClientStore.set(accountantId, [client, ...list].slice(0, 500));
  await persistStore();
  return client;
}
async function addAccountantInvoice(accountantId, input) {
  const list = acctInvoiceStore.get(accountantId) || [];
  const invoice = {
    ...input,
    id: crypto2.randomUUID(),
    accountantId
  };
  acctInvoiceStore.set(accountantId, [invoice, ...list].slice(0, 500));
  await persistStore();
  return invoice;
}
async function updateAccountantInvoiceStatus(accountantId, invoiceId, verificationStatus) {
  const list = acctInvoiceStore.get(accountantId) || [];
  const target = list.find((inv) => inv.id === invoiceId);
  if (!target) return null;
  target.verificationStatus = verificationStatus;
  await persistStore();
  return target;
}
function getAdminMetricsSummary() {
  let totalTransactions = 0;
  for (const list of ownerTxStore.values()) totalTransactions += list.length;
  let totalInventory = 0;
  for (const list of ownerInvStore.values()) totalInventory += list.length;
  let totalClients = 0;
  for (const list of acctClientStore.values()) totalClients += list.length;
  let totalInvoices = 0;
  for (const list of acctInvoiceStore.values()) totalInvoices += list.length;
  return {
    totalTransactions,
    totalInventory,
    totalClients,
    totalInvoices
  };
}

// server/ai.ts
import { GoogleGenAI } from "@google/genai";
var AiServiceError = class extends Error {
  constructor(message, statusCode = 500, code = "AI_ERROR") {
    super(message);
    this.name = "AiServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
};
function getGeminiClient() {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new AiServiceError(
      "AI Assistant is not configured yet. Please add a valid GEMINI_API_KEY in Settings > Secrets.",
      503,
      "MISSING_API_KEY"
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
function isTransientUpstreamError(err) {
  const status = err?.status;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return status === 503 || status === 502 || status === 504 || status === 429 || msg.includes("503") || msg.includes("high demand") || msg.includes("unavailable") || msg.includes("timeout") || msg.includes("econnreset") || msg.includes("fetch failed");
}
function mapGeminiError(err) {
  if (err instanceof AiServiceError) return err;
  const status = err?.status;
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();
  if (status === 400 && (lower.includes("api key") || lower.includes("api_key_invalid"))) {
    return new AiServiceError(
      "The configured Gemini API key appears invalid. Please verify GEMINI_API_KEY in Settings > Secrets.",
      502,
      "INVALID_API_KEY"
    );
  }
  if (status === 403 || lower.includes("permission_denied")) {
    return new AiServiceError(
      "Gemini API access was denied for the configured key. Please check key permissions in Settings > Secrets.",
      502,
      "PERMISSION_DENIED"
    );
  }
  if (status === 429 || lower.includes("resource_exhausted") || lower.includes("quota")) {
    return new AiServiceError(
      "AI Assistant reached its temporary rate limit. Please wait a moment and try again.",
      429,
      "RATE_LIMITED"
    );
  }
  if (status === 503 || status === 502 || status === 504 || lower.includes("high demand") || lower.includes("unavailable") || lower.includes("timeout")) {
    return new AiServiceError(
      "The AI model is experiencing temporary high demand. Please click Retry in a few seconds.",
      503,
      "UPSTREAM_UNAVAILABLE"
    );
  }
  return new AiServiceError(
    rawMessage || "Unable to generate an AI response right now. Please try again.",
    500,
    "AI_ERROR"
  );
}
async function withTimeout(promise, ms) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Request timeout waiting for AI model")), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
async function createInteractionWithRetry(ai, params) {
  const attempts = [
    { model: "gemini-3.5-flash-lite", timeoutMs: 12e3, delayBeforeMs: 0 },
    { model: "gemini-4-hydrogen", timeoutMs: 12e3, delayBeforeMs: 300 },
    { model: "gemini-3.5-flash-lite", timeoutMs: 15e3, delayBeforeMs: 700 }
  ];
  let lastError;
  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleep(attempt.delayBeforeMs);
    }
    try {
      return await withTimeout(
        ai.interactions.create({
          model: attempt.model,
          input: params.input,
          system_instruction: params.system_instruction,
          generation_config: { thinking_level: "low" },
          store: false,
          ...params.response_format ? { response_format: params.response_format } : {}
        }),
        attempt.timeoutMs
      );
    } catch (err) {
      lastError = err;
      if (!isTransientUpstreamError(err)) {
        throw mapGeminiError(err);
      }
    }
  }
  throw mapGeminiError(lastError);
}
async function runBusinessAssistantChat(question, context) {
  const ai = getGeminiClient();
  const historyText = (context.history || []).slice(-10).map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`).join("\n");
  const systemInstruction = `You are VyaparMantra AI Business Assistant \u2014 an expert Indian SMB financial, inventory, GST, and accounting copilot.

Capabilities you handle seamlessly:
1. Sales & revenue analysis (daily, weekly, monthly, and selected-period trends)
2. Profit & loss calculations (sales minus expenses and procurement purchases)
3. Inventory & stock management + low-stock alerts (exact SKU, stock left vs reorder level)
4. Customer & party management (top customers, pending Udhaar credit dues)
5. Invoice tracking & unpaid/overdue payment follow-ups (and GST verification status for accountants)
6. Expense analysis by category
7. Practical business growth suggestions grounded in the user's real product performance, margins, and receivables
8. Weekly and monthly executive business reports

Strict Accuracy & Grounding Rules:
- Answer using ONLY the provided Business Data JSON below and the conversation history.
- NEVER invent, estimate, or hallucinate sales figures, product quantities, customer names, or invoice amounts.
- If a metric or category has zero records or is unavailable in the user's live workspace (for example, no sales or no inventory SKUs added yet), clearly tell the user that no matching live data is recorded yet and suggest adding entries (or toggling Demo Mode to explore sample insights).
- When Demo Mode is active, clearly mention once that figures come from Demo Mode sample data.
- Format Indian currency clearly using the \u20B9 symbol and Indian numbering (e.g., \u20B91,45,200).
- Match the user's language: if they ask in Hinglish or Hindi (e.g., "Mera is month ka total profit kitna hai?"), reply warmly in clear Hinglish; if in English, reply in crisp, helpful business English.
- Keep responses well-structured, concise, and easy to scan with short bullet points when listing items or invoices.`;
  const prompt = `Workspace Mode: ${context.isDemoMode ? "DEMO MODE (Sample Retail/Audit Data)" : "LIVE WORKSPACE RECORDS"}
Authenticated User: ${context.userName} (Role: ${context.role})
Business / Firm: ${context.businessName}
Current Date: ${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}

Business Data JSON:
${JSON.stringify(context.summary, null, 2)}

${historyText ? `Conversation History:
${historyText}
` : ""}
User Question: ${question}`;
  const interaction = await createInteractionWithRetry(ai, {
    input: prompt,
    system_instruction: systemInstruction
  });
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new AiServiceError("AI Assistant returned an empty response. Please try again.", 502, "EMPTY_RESPONSE");
  }
  return text;
}
async function generateAccountantAiInsights(summary, isDemoMode) {
  const ai = getGeminiClient();
  const interaction = await createInteractionWithRetry(ai, {
    input: `Analyze this ${isDemoMode ? "DEMO MODE sample" : "LIVE"} Chartered Accountant client & invoice portfolio and produce up to 4 concrete, actionable audit/bookkeeping insights covering missing GST details, client payment trends, unusual transactions, and bookkeeping alerts:
${JSON.stringify(summary, null, 2)}`,
    system_instruction: "You are an Indian CA & GST compliance auditor assistant for VyaparMantra. Ground every insight strictly in the supplied portfolio JSON. Never invent numbers or clients.",
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            category: {
              type: "string",
              enum: ["missing_gst", "payment_trend", "unusual_tx", "bookkeeping"]
            },
            title: { type: "string" },
            detail: { type: "string" },
            severity: { type: "string", enum: ["info", "warning", "critical"] }
          },
          required: ["id", "category", "title", "detail", "severity"]
        }
      }
    }
  });
  const raw = interaction.output_text?.trim() || "[]";
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
}

// server/app.ts
var app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(async (_req, _res, next) => {
  try {
    await ensureStoreLoaded(hasExternalKvStore());
  } catch (err) {
    console.warn("Store hydration warning:", err);
  }
  next();
});
function isHttpsRequest(req) {
  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
  return Boolean(
    req.secure || proto && proto.split(",")[0]?.trim().toLowerCase() === "https" || process.env["VERCEL"] === "1"
  );
}
function getSessionCookieOptions(req, maxAge) {
  const https = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: https,
    sameSite: https ? "none" : "lax",
    ...https ? { partitioned: true } : {},
    path: "/",
    ...typeof maxAge === "number" ? { maxAge } : {}
  };
}
function getStateCookieOptions(req, maxAge) {
  const https = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: https,
    sameSite: https ? "none" : "lax",
    ...https ? { partitioned: true } : {},
    path: "/auth/callback",
    ...typeof maxAge === "number" ? { maxAge } : {}
  };
}
function parseRole(raw) {
  if (raw === "accountant") return "accountant";
  if (raw === "admin") return "admin";
  return "owner";
}
function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return void 0;
}
async function resolveCaller(req) {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const localVerified = verifySessionToken(bearer);
    if (localVerified) {
      return { user: toPublicUser(localVerified.user), authMethod: "bearer" };
    }
    const fbVerified = await verifyFirebaseIdToken(bearer);
    if (fbVerified) {
      const requestedRole = parseRole(req.headers["x-vyaparmantra-role"]);
      const synced = await syncFirebaseUserRecord({
        uid: fbVerified.uid,
        email: fbVerified.email,
        emailVerified: fbVerified.emailVerified,
        fullName: fbVerified.name || fbVerified.email.split("@")[0] || "User",
        businessName: "",
        requestedRole
      });
      if (synced.ok) {
        return { user: toPublicUser(synced.user), authMethod: "bearer" };
      }
    }
  }
  const cookieToken = req.cookies?.[OAUTH_SESSION_COOKIE_NAME];
  const cookieVerified = verifySessionToken(cookieToken);
  if (cookieVerified) {
    return { user: toPublicUser(cookieVerified.user), authMethod: "cookie" };
  }
  return null;
}
function requireRole(allowedRoles) {
  return async (req, res, next) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      res.status(401).json({ error: "Unauthorized: Sign-in required." });
      return;
    }
    const isMutating = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase());
    if (isMutating && caller.authMethod === "cookie") {
      const hasCustomHeader = Boolean(req.headers["x-requested-with"]);
      if (!hasCustomHeader && !isAllowedRequestOrigin(req)) {
        res.status(403).json({ error: "Forbidden origin for cookie-authenticated mutation." });
        return;
      }
    }
    if (!allowedRoles.includes(caller.user.role)) {
      res.status(403).json({
        error: `Forbidden: ${caller.user.role} accounts cannot access this resource.`
      });
      return;
    }
    req.authUser = caller.user;
    next();
  };
}
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});
app.get("/api/auth/config", async (req, res) => {
  const firebaseEmailAuthEnabled = await detectFirebaseEmailAuthEnabled();
  res.json({
    googleConfigured: isGoogleOAuthConfigured(),
    microsoftConfigured: isMicrosoftOAuthConfigured(),
    firebaseGoogleEnabled: false,
    firebaseEmailAuthEnabled,
    googleRedirectUri: getOAuthRedirectUri("google", req),
    microsoftRedirectUri: getOAuthRedirectUri("microsoft", req)
  });
});
app.post("/api/auth/firebase-session", async (req, res) => {
  const bearer = extractBearerToken(req);
  if (!bearer) {
    res.status(401).json({ error: "Missing Firebase ID token." });
    return;
  }
  const verified = await verifyFirebaseIdToken(bearer);
  if (!verified) {
    res.status(401).json({ error: "Invalid or expired Firebase ID token." });
    return;
  }
  const body = req.body;
  const requestedRole = parseRole(body?.["role"]);
  const enforceRoleMatch = Boolean(body?.["enforceRoleMatch"]);
  const businessName = typeof body?.["businessName"] === "string" ? body["businessName"] : "";
  const fullName = typeof body?.["fullName"] === "string" && body["fullName"].trim() ? body["fullName"] : verified.name || verified.email.split("@")[0] || "User";
  const synced = await syncFirebaseUserRecord({
    uid: verified.uid,
    email: verified.email,
    emailVerified: verified.emailVerified,
    fullName,
    businessName,
    requestedRole,
    enforceRoleMatch
  });
  if (!synced.ok) {
    res.status(403).json({ error: synced.error });
    return;
  }
  const sessionToken = createSessionToken(synced.user, true);
  res.cookie(
    OAUTH_SESSION_COOKIE_NAME,
    sessionToken,
    getSessionCookieOptions(req, 30 * 24 * 60 * 60 * 1e3)
  );
  res.json({ user: toPublicUser(synced.user) });
});
app.post("/api/auth/login", async (req, res) => {
  const body = req.body;
  const identifier = typeof body?.["identifier"] === "string" ? body["identifier"] : "";
  const password = typeof body?.["password"] === "string" ? body["password"] : "";
  const role = parseRole(body?.["role"]);
  const rememberMe = Boolean(body?.["rememberMe"]);
  const result = await authenticateLocalUser({
    identifierRaw: identifier,
    password,
    role,
    rememberMe
  });
  if (!result.ok) {
    res.status(401).json({ error: result.error });
    return;
  }
  const maxAge = rememberMe ? 30 * 24 * 60 * 60 * 1e3 : 24 * 60 * 60 * 1e3;
  res.cookie(OAUTH_SESSION_COOKIE_NAME, result.token, getSessionCookieOptions(req, maxAge));
  res.json({
    token: result.token,
    user: toPublicUser(result.user)
  });
});
app.post("/api/auth/register", async (req, res) => {
  const body = req.body;
  const fullName = typeof body?.["fullName"] === "string" ? body["fullName"] : "";
  const businessName = typeof body?.["businessName"] === "string" ? body["businessName"] : "";
  const identifier = typeof body?.["identifier"] === "string" ? body["identifier"] : "";
  const password = typeof body?.["password"] === "string" ? body["password"] : "";
  const role = parseRole(body?.["role"]);
  const result = await registerLocalUser({
    fullName,
    businessName,
    identifierRaw: identifier,
    password,
    role
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.cookie(
    OAUTH_SESSION_COOKIE_NAME,
    result.token,
    getSessionCookieOptions(req, 24 * 60 * 60 * 1e3)
  );
  res.status(201).json({
    token: result.token,
    user: toPublicUser(result.user)
  });
});
app.post("/api/auth/forgot-password", async (req, res) => {
  const body = req.body;
  const identifier = typeof body?.["identifier"] === "string" ? body["identifier"] : "";
  const result = await createPasswordResetRequest(identifier);
  if (!result.ok) {
    res.status(404).json({ error: result.error });
    return;
  }
  res.json({
    ok: true,
    identifier: result.displayIdentifier,
    previewCode: result.previewCode,
    message: `Verification code generated for ${result.displayIdentifier}.`
  });
});
app.post("/api/auth/reset-password", async (req, res) => {
  const body = req.body;
  const identifier = typeof body?.["identifier"] === "string" ? body["identifier"] : "";
  const code = typeof body?.["code"] === "string" ? body["code"] : "";
  const newPassword = typeof body?.["newPassword"] === "string" ? body["newPassword"] : "";
  const result = await completePasswordReset({
    identifierRaw: identifier,
    code,
    newPassword
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({
    ok: true,
    message: "Password updated successfully. You can now sign in with your new password."
  });
});
app.get("/api/auth/me", async (req, res) => {
  const caller = await resolveCaller(req);
  if (!caller) {
    res.json({ authenticated: false, user: null });
    return;
  }
  const bearer = extractBearerToken(req);
  const cookieToken = req.cookies?.[OAUTH_SESSION_COOKIE_NAME];
  res.json({ authenticated: true, user: caller.user, token: bearer || cookieToken });
});
app.post("/api/auth/logout", async (req, res) => {
  const cookieToken = req.cookies?.[OAUTH_SESSION_COOKIE_NAME];
  if (cookieToken && req.headers.origin && !isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: "Forbidden origin" });
    return;
  }
  const bearer = extractBearerToken(req);
  await revokeSessionToken(bearer);
  await revokeSessionToken(cookieToken);
  res.clearCookie(OAUTH_SESSION_COOKIE_NAME, getSessionCookieOptions(req));
  res.json({ ok: true });
});
app.get("/api/owner/data", requireRole(["owner", "admin"]), (req, res) => {
  const ownerId = req.authUser.id;
  res.json(getOwnerData(ownerId));
});
app.post("/api/owner/transactions", requireRole(["owner", "admin"]), async (req, res) => {
  const body = req.body;
  const type = body?.["type"];
  const status = body?.["status"];
  const title = typeof body?.["title"] === "string" ? body["title"].trim() : "";
  const partyName = typeof body?.["partyName"] === "string" ? body["partyName"].trim() : "";
  const category = typeof body?.["category"] === "string" ? body["category"].trim() : "";
  const date = typeof body?.["date"] === "string" ? body["date"].trim() : "";
  const amount = Number(body?.["amount"]);
  if (!["sale", "expense", "purchase", "udhaar"].includes(String(type)) || !["paid", "pending", "overdue"].includes(String(status)) || title.length < 1 || title.length > 120 || partyName.length < 1 || partyName.length > 100 || !Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: "Invalid transaction payload." });
    return;
  }
  const created = await addOwnerTransaction(req.authUser.id, {
    type,
    title,
    partyName,
    category: category || "General",
    amount,
    status,
    date
  });
  res.status(201).json({ transaction: created });
});
app.patch("/api/owner/transactions/:id", requireRole(["owner", "admin"]), async (req, res) => {
  const body = req.body;
  const status = body?.["status"];
  if (!["paid", "pending", "overdue"].includes(String(status))) {
    res.status(400).json({ error: "Invalid status." });
    return;
  }
  const updated = await updateOwnerTransactionStatus(
    req.authUser.id,
    String(req.params["id"]),
    status
  );
  if (!updated) {
    res.status(404).json({ error: "Transaction not found." });
    return;
  }
  res.json({ transaction: updated });
});
app.post("/api/owner/inventory", requireRole(["owner", "admin"]), async (req, res) => {
  const body = req.body;
  const name = typeof body?.["name"] === "string" ? body["name"].trim() : "";
  const sku = typeof body?.["sku"] === "string" ? body["sku"].trim() : "";
  const quantity = Number(body?.["quantity"]);
  const reorderLevel = Number(body?.["reorderLevel"]);
  const unitPrice = Number(body?.["unitPrice"]);
  const unitsSold = Number(body?.["unitsSold"] ?? 0);
  const growthPct = Number(body?.["growthPct"] ?? 0);
  const imageKey = typeof body?.["imageKey"] === "string" ? body["imageKey"].trim() : "";
  if (name.length < 1 || name.length > 100 || sku.length < 1 || sku.length > 40 || !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(reorderLevel) || reorderLevel < 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
    res.status(400).json({ error: "Invalid inventory payload." });
    return;
  }
  const item = await addOwnerInventory(req.authUser.id, {
    name,
    sku,
    quantity,
    reorderLevel,
    unitPrice,
    unitsSold: Number.isFinite(unitsSold) ? unitsSold : 0,
    growthPct: Number.isFinite(growthPct) ? growthPct : 0,
    imageKey
  });
  res.status(201).json({ item });
});
app.get("/api/accountant/data", requireRole(["accountant", "admin"]), (req, res) => {
  res.json(getAccountantData(req.authUser.id));
});
app.post("/api/accountant/clients", requireRole(["accountant", "admin"]), async (req, res) => {
  const body = req.body;
  const businessName = typeof body?.["businessName"] === "string" ? body["businessName"].trim() : "";
  const contactName = typeof body?.["contactName"] === "string" ? body["contactName"].trim() : "";
  const gstin = typeof body?.["gstin"] === "string" ? body["gstin"].trim().toUpperCase() : "";
  const status = body?.["status"];
  const monthlyRevenue = Number(body?.["monthlyRevenue"] ?? 0);
  const monthlyExpenses = Number(body?.["monthlyExpenses"] ?? 0);
  if (businessName.length < 2 || businessName.length > 120 || contactName.length < 2 || contactName.length > 80 || !["active", "pending", "inactive"].includes(String(status)) || !Number.isFinite(monthlyRevenue) || monthlyRevenue < 0 || !Number.isFinite(monthlyExpenses) || monthlyExpenses < 0) {
    res.status(400).json({ error: "Invalid client payload." });
    return;
  }
  const client = await addAccountantClient(req.authUser.id, {
    businessName,
    contactName,
    gstin,
    status,
    monthlyRevenue,
    monthlyExpenses
  });
  res.status(201).json({ client });
});
app.post("/api/accountant/invoices", requireRole(["accountant", "admin"]), async (req, res) => {
  const body = req.body;
  const invoiceNumber = typeof body?.["invoiceNumber"] === "string" ? body["invoiceNumber"].trim() : "";
  const clientName = typeof body?.["clientName"] === "string" ? body["clientName"].trim() : "";
  const amount = Number(body?.["amount"]);
  const verificationStatus = body?.["verificationStatus"] ?? "pending";
  const gstComplete = Boolean(body?.["gstComplete"]);
  const date = typeof body?.["date"] === "string" ? body["date"].trim() : "";
  if (invoiceNumber.length < 1 || invoiceNumber.length > 40 || clientName.length < 2 || clientName.length > 120 || !Number.isFinite(amount) || amount <= 0 || !["pending", "verified", "flagged"].includes(String(verificationStatus)) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: "Invalid invoice payload." });
    return;
  }
  const invoice = await addAccountantInvoice(req.authUser.id, {
    invoiceNumber,
    clientName,
    amount,
    verificationStatus,
    gstComplete,
    date
  });
  res.status(201).json({ invoice });
});
app.patch("/api/accountant/invoices/:id", requireRole(["accountant", "admin"]), async (req, res) => {
  const body = req.body;
  const verificationStatus = body?.["verificationStatus"];
  if (!["pending", "verified", "flagged"].includes(String(verificationStatus))) {
    res.status(400).json({ error: "Invalid verification status." });
    return;
  }
  const updated = await updateAccountantInvoiceStatus(
    req.authUser.id,
    String(req.params["id"]),
    verificationStatus
  );
  if (!updated) {
    res.status(404).json({ error: "Invoice not found." });
    return;
  }
  res.json({ invoice: updated });
});
app.get("/api/admin/overview", requireRole(["admin"]), (req, res) => {
  if (req.authUser.role !== "admin" && req.authUser.identifier.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL) {
    res.status(403).json({ error: "Forbidden: Admin access required." });
    return;
  }
  res.json({
    users: getAllUsersForAdmin(),
    metrics: getAdminMetricsSummary()
  });
});
app.post("/api/ai/chat", requireRole(["owner", "accountant", "admin"]), async (req, res) => {
  const body = req.body;
  const question = typeof body?.["question"] === "string" ? body["question"].trim() : "";
  const isDemoMode = Boolean(body?.["isDemoMode"]);
  const clientSummary = body?.["summary"] && typeof body["summary"] === "object" && !Array.isArray(body["summary"]) ? body["summary"] : {};
  const rawHistory = Array.isArray(body?.["history"]) ? body["history"] : [];
  const history = rawHistory.filter(
    (item) => Boolean(item) && typeof item === "object" && (item.role === "user" || item.role === "assistant") && typeof item.text === "string"
  ).slice(-12).map((item) => ({
    role: item.role,
    text: item.text.slice(0, 2e3)
  }));
  if (!question || question.length > 1e3) {
    res.status(400).json({ error: "Please enter a question between 1 and 1000 characters." });
    return;
  }
  let mergedSummary = { ...clientSummary };
  if (!isDemoMode) {
    if (req.authUser.role === "owner") {
      const dbData = getOwnerData(req.authUser.id);
      if (dbData.transactions.length > 0 || dbData.inventory.length > 0) {
        mergedSummary = {
          ...mergedSummary,
          serverDatabaseRecords: {
            transactionsCount: dbData.transactions.length,
            inventoryCount: dbData.inventory.length,
            transactions: dbData.transactions.slice(0, 40),
            inventory: dbData.inventory.slice(0, 40)
          }
        };
      }
    } else if (req.authUser.role === "accountant") {
      const dbData = getAccountantData(req.authUser.id);
      if (dbData.clients.length > 0 || dbData.invoices.length > 0) {
        mergedSummary = {
          ...mergedSummary,
          serverDatabaseRecords: {
            clientsCount: dbData.clients.length,
            invoicesCount: dbData.invoices.length,
            clients: dbData.clients.slice(0, 40),
            invoices: dbData.invoices.slice(0, 40)
          }
        };
      }
    } else if (req.authUser.role === "admin") {
      mergedSummary = {
        ...mergedSummary,
        platformMetrics: getAdminMetricsSummary()
      };
    }
  }
  try {
    const context = {
      role: req.authUser.role,
      businessName: req.authUser.businessName,
      userName: req.authUser.fullName,
      isDemoMode,
      summary: mergedSummary,
      history
    };
    const reply = await runBusinessAssistantChat(question, context);
    res.json({ reply });
  } catch (err) {
    console.error("Gemini AI chat error:", err);
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : "AI service unavailable.";
    res.status(500).json({ error: message });
  }
});
app.post("/api/ai/insights", requireRole(["accountant", "admin"]), async (req, res) => {
  const body = req.body;
  const isDemoMode = Boolean(body?.["isDemoMode"]);
  const clientSummary = body?.["summary"] && typeof body["summary"] === "object" && !Array.isArray(body["summary"]) ? body["summary"] : {};
  let mergedSummary = { ...clientSummary };
  if (!isDemoMode && req.authUser.role === "accountant") {
    const dbData = getAccountantData(req.authUser.id);
    if (dbData.clients.length > 0 || dbData.invoices.length > 0) {
      mergedSummary = {
        ...mergedSummary,
        serverClients: dbData.clients,
        serverInvoices: dbData.invoices
      };
    }
  }
  try {
    const insights = await generateAccountantAiInsights(mergedSummary, isDemoMode);
    res.json({ insights });
  } catch (err) {
    console.error("Gemini AI insights error:", err);
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : "AI insights generation failed.";
    res.status(500).json({ error: message });
  }
});
app.get("/api/auth/oauth/url", (req, res) => {
  const provider = req.query["provider"] === "microsoft" ? "microsoft" : req.query["provider"] === "google" ? "google" : null;
  const role = parseRole(req.query["role"]);
  if (!provider) {
    res.status(400).json({ error: "Unsupported OAuth provider." });
    return;
  }
  if (provider === "google") {
    if (!isGoogleOAuthConfigured()) {
      res.status(400).json({
        configured: false,
        error: "Google OAuth client credentials are not configured."
      });
      return;
    }
    const { state: state2, nonce: nonce2 } = createOAuthState("google", role);
    res.cookie(STATE_COOKIE_NAME, nonce2, getStateCookieOptions(req, 10 * 60 * 1e3));
    const params2 = new URLSearchParams({
      client_id: process.env["GOOGLE_CLIENT_ID"] || "",
      redirect_uri: getOAuthRedirectUri("google", req),
      response_type: "code",
      scope: "openid email profile",
      state: state2,
      prompt: "select_account"
    });
    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params2.toString()}` });
    return;
  }
  if (!isMicrosoftOAuthConfigured()) {
    res.status(400).json({
      configured: false,
      error: "Microsoft Sign-In is not configured. Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Settings > Secrets."
    });
    return;
  }
  const { state, nonce } = createOAuthState("microsoft", role);
  res.cookie(STATE_COOKIE_NAME, nonce, getStateCookieOptions(req, 10 * 60 * 1e3));
  const params = new URLSearchParams({
    client_id: process.env["MICROSOFT_CLIENT_ID"] || "",
    redirect_uri: getOAuthRedirectUri("microsoft", req),
    response_type: "code",
    scope: "openid profile email User.Read",
    state,
    prompt: "select_account"
  });
  res.json({ url: `https://login.microsoftonline.com/common/oauth2/v2/authorize?${params.toString()}` });
});
app.get(["/auth/callback/google", "/auth/callback/google/"], async (req, res) => {
  const error = typeof req.query["error"] === "string" ? req.query["error"] : void 0;
  const code = typeof req.query["code"] === "string" ? req.query["code"] : void 0;
  const state = typeof req.query["state"] === "string" ? req.query["state"] : void 0;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME];
  res.clearCookie(STATE_COOKIE_NAME, getStateCookieOptions(req));
  const stateCheck = consumeOAuthState(state, stateNonce, "google");
  if (error || !code || !stateCheck.valid || !isGoogleOAuthConfigured()) {
    res.status(400).type("html").send(renderOAuthCallbackHtml(false, error || "Invalid Google OAuth state"));
    return;
  }
  try {
    const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env["GOOGLE_CLIENT_ID"] || "",
        client_secret: process.env["GOOGLE_CLIENT_SECRET"] || "",
        code,
        redirect_uri: getOAuthRedirectUri("google", req)
      })
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || "Google token exchange failed");
    }
    const profileResp = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const profile = await profileResp.json();
    if (!profileResp.ok || !profile.email) {
      throw new Error("Failed to fetch Google user profile");
    }
    const { token } = await upsertOAuthUser({
      email: profile.email,
      fullName: profile.name || profile.email,
      provider: "google",
      role: stateCheck.role
    });
    res.cookie(OAUTH_SESSION_COOKIE_NAME, token, getSessionCookieOptions(req, 30 * 24 * 60 * 60 * 1e3));
    res.type("html").send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    res.status(500).type("html").send(renderOAuthCallbackHtml(false, "Google sign-in could not be completed."));
  }
});
app.get(["/auth/callback/microsoft", "/auth/callback/microsoft/"], async (req, res) => {
  const error = typeof req.query["error"] === "string" ? req.query["error"] : void 0;
  const code = typeof req.query["code"] === "string" ? req.query["code"] : void 0;
  const state = typeof req.query["state"] === "string" ? req.query["state"] : void 0;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME];
  res.clearCookie(STATE_COOKIE_NAME, getStateCookieOptions(req));
  const stateCheck = consumeOAuthState(state, stateNonce, "microsoft");
  if (error || !code || !stateCheck.valid || !isMicrosoftOAuthConfigured()) {
    res.status(400).type("html").send(renderOAuthCallbackHtml(false, error || "Invalid Microsoft OAuth state"));
    return;
  }
  try {
    const tokenResp = await fetch("https://login.microsoftonline.com/common/oauth2/v2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env["MICROSOFT_CLIENT_ID"] || "",
        client_secret: process.env["MICROSOFT_CLIENT_SECRET"] || "",
        code,
        redirect_uri: getOAuthRedirectUri("microsoft", req)
      })
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || "Microsoft token exchange failed");
    }
    const profileResp = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const profile = await profileResp.json();
    const email = profile.mail || profile.userPrincipalName;
    if (!profileResp.ok || !email) {
      throw new Error("Failed to fetch Microsoft user profile");
    }
    const { token } = await upsertOAuthUser({
      email,
      fullName: profile.displayName || email,
      provider: "microsoft",
      role: stateCheck.role
    });
    res.cookie(OAUTH_SESSION_COOKIE_NAME, token, getSessionCookieOptions(req, 30 * 24 * 60 * 60 * 1e3));
    res.type("html").send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error("Microsoft OAuth callback error:", err);
    res.status(500).type("html").send(renderOAuthCallbackHtml(false, "Microsoft sign-in could not be completed."));
  }
});

// server/vercel-handler.ts
var globalCache = globalThis;
globalCache.__vmFirebaseConfig ??= firebase_applet_config_default;
function handler(req, res) {
  try {
    const parsed = new URL(req.url || "/", "http://localhost");
    const rewrittenPath = parsed.searchParams.get("__path");
    if (rewrittenPath) {
      parsed.searchParams.delete("__path");
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${rewrittenPath}?${qs}` : rewrittenPath;
    } else if (parsed.pathname.startsWith("/api/auth/callback/")) {
      const targetPath = parsed.pathname.replace(/^\/api/, "");
      req.url = `${targetPath}${parsed.search}`;
    }
  } catch {
  }
  return app(req, res);
}
export {
  handler as default
};
