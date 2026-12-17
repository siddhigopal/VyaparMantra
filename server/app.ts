import express from 'express';
import cookieParser from 'cookie-parser';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OAUTH_SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  type PublicUser,
  type UserRole,
  authenticateLocalUser,
  completePasswordReset,
  consumeOAuthState,
  createOAuthState,
  createPasswordResetRequest,
  createSessionToken,
  detectFirebaseEmailAuthEnabled,
  getAllUsersForAdmin,
  getOAuthRedirectUri,
  isAllowedRequestOrigin,
  isGoogleOAuthConfigured,
  isMicrosoftOAuthConfigured,
  registerLocalUser,
  renderOAuthCallbackHtml,
  revokeSessionToken,
  syncFirebaseUserRecord,
  toPublicUser,
  upsertOAuthUser,
  verifyFirebaseIdToken,
  verifySessionToken,
} from './auth.ts';
import {
  addAccountantClient,
  addAccountantInvoice,
  addOwnerInventory,
  addOwnerTransaction,
  getAccountantData,
  getAdminMetricsSummary,
  getOwnerData,
  updateAccountantInvoiceStatus,
  updateOwnerTransactionStatus,
} from './data.ts';
import {
  AiServiceError,
  type BusinessContextPayload,
  generateAccountantAiInsights,
  runBusinessAssistantChat,
} from './ai.ts';
import { ensureStoreLoaded, hasExternalKvStore } from './store.ts';

export const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Ensure persisted store is hydrated before every request (supports KV refresh in multi-instance serverless)
app.use(async (_req, _res, next) => {
  try {
    await ensureStoreLoaded(hasExternalKvStore());
  } catch (err) {
    console.warn('Store hydration warning:', err);
  }
  next();
});

function isHttpsRequest(req: express.Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
  return Boolean(
    req.secure ||
      (proto && proto.split(',')[0]?.trim().toLowerCase() === 'https') ||
      process.env['VERCEL'] === '1',
  );
}

function getSessionCookieOptions(req: express.Request, maxAge?: number) {
  const https = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: https,
    sameSite: (https ? 'none' : 'lax') as 'none' | 'lax',
    ...(https ? { partitioned: true } : {}),
    path: '/',
    ...(typeof maxAge === 'number' ? { maxAge } : {}),
  };
}

function getStateCookieOptions(req: express.Request, maxAge?: number) {
  const https = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: https,
    sameSite: (https ? 'none' : 'lax') as 'none' | 'lax',
    ...(https ? { partitioned: true } : {}),
    path: '/auth/callback',
    ...(typeof maxAge === 'number' ? { maxAge } : {}),
  };
}

function parseRole(raw: unknown): UserRole {
  if (raw === 'accountant') return 'accountant';
  if (raw === 'admin') return 'admin';
  return 'owner';
}

function extractBearerToken(req: express.Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return undefined;
}

interface AuthenticatedRequest extends express.Request {
  authUser?: PublicUser;
}

async function resolveCaller(
  req: express.Request,
): Promise<{ user: PublicUser; authMethod: 'bearer' | 'cookie' } | null> {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const localVerified = verifySessionToken(bearer);
    if (localVerified) {
      return { user: toPublicUser(localVerified.user), authMethod: 'bearer' };
    }

    // Attempt cryptographic Firebase ID token verification
    const fbVerified = await verifyFirebaseIdToken(bearer);
    if (fbVerified) {
      const requestedRole = parseRole(req.headers['x-vyaparmantra-role']);
      const synced = await syncFirebaseUserRecord({
        uid: fbVerified.uid,
        email: fbVerified.email,
        emailVerified: fbVerified.emailVerified,
        fullName: fbVerified.name || fbVerified.email.split('@')[0] || 'User',
        businessName: '',
        requestedRole,
      });
      if (synced.ok) {
        return { user: toPublicUser(synced.user), authMethod: 'bearer' };
      }
    }
  }

  const cookieToken = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
  const cookieVerified = verifySessionToken(cookieToken);
  if (cookieVerified) {
    return { user: toPublicUser(cookieVerified.user), authMethod: 'cookie' };
  }
  return null;
}

function requireRole(allowedRoles: UserRole[]) {
  return async (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized: Sign-in required.' });
      return;
    }

    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    if (isMutating && caller.authMethod === 'cookie') {
      const hasCustomHeader = Boolean(req.headers['x-requested-with']);
      if (!hasCustomHeader && !isAllowedRequestOrigin(req)) {
        res.status(403).json({ error: 'Forbidden origin for cookie-authenticated mutation.' });
        return;
      }
    }

    if (!allowedRoles.includes(caller.user.role)) {
      res.status(403).json({
        error: `Forbidden: ${caller.user.role} accounts cannot access this resource.`,
      });
      return;
    }
    req.authUser = caller.user;
    next();
  };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// 1. Report OAuth and Firebase Email Auth capability status without exposing secrets
app.get('/api/auth/config', async (req, res) => {
  const firebaseEmailAuthEnabled = await detectFirebaseEmailAuthEnabled();
  res.json({
    googleConfigured: isGoogleOAuthConfigured(),
    microsoftConfigured: isMicrosoftOAuthConfigured(),
    firebaseGoogleEnabled: false,
    firebaseEmailAuthEnabled,
    googleRedirectUri: getOAuthRedirectUri('google', req),
    microsoftRedirectUri: getOAuthRedirectUri('microsoft', req),
  });
});

// 2. Firebase ID token session sync
app.post('/api/auth/firebase-session', async (req, res) => {
  const bearer = extractBearerToken(req);
  if (!bearer) {
    res.status(401).json({ error: 'Missing Firebase ID token.' });
    return;
  }
  const verified = await verifyFirebaseIdToken(bearer);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
    return;
  }
  const body = req.body as Record<string, unknown> | undefined;
  const requestedRole = parseRole(body?.['role']);
  const enforceRoleMatch = Boolean(body?.['enforceRoleMatch']);
  const businessName = typeof body?.['businessName'] === 'string' ? body['businessName'] : '';
  const fullName =
    typeof body?.['fullName'] === 'string' && body['fullName'].trim()
      ? body['fullName']
      : verified.name || verified.email.split('@')[0] || 'User';

  const synced = await syncFirebaseUserRecord({
    uid: verified.uid,
    email: verified.email,
    emailVerified: verified.emailVerified,
    fullName,
    businessName,
    requestedRole,
    enforceRoleMatch,
  });

  if (!synced.ok) {
    res.status(403).json({ error: synced.error });
    return;
  }

  const sessionToken = createSessionToken(synced.user, true);
  res.cookie(
    OAUTH_SESSION_COOKIE_NAME,
    sessionToken,
    getSessionCookieOptions(req, 30 * 24 * 60 * 60 * 1000),
  );

  res.json({ user: toPublicUser(synced.user) });
});

// 3. Local Login
app.post('/api/auth/login', async (req, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const identifier = typeof body?.['identifier'] === 'string' ? body['identifier'] : '';
  const password = typeof body?.['password'] === 'string' ? body['password'] : '';
  const role = parseRole(body?.['role']);
  const rememberMe = Boolean(body?.['rememberMe']);

  const result = await authenticateLocalUser({
    identifierRaw: identifier,
    password,
    role,
    rememberMe,
  });

  if (!result.ok) {
    res.status(401).json({ error: result.error });
    return;
  }

  const maxAge = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  res.cookie(OAUTH_SESSION_COOKIE_NAME, result.token, getSessionCookieOptions(req, maxAge));

  res.json({
    token: result.token,
    user: toPublicUser(result.user),
  });
});

// 4. Local Sign Up
app.post('/api/auth/register', async (req, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const fullName = typeof body?.['fullName'] === 'string' ? body['fullName'] : '';
  const businessName = typeof body?.['businessName'] === 'string' ? body['businessName'] : '';
  const identifier = typeof body?.['identifier'] === 'string' ? body['identifier'] : '';
  const password = typeof body?.['password'] === 'string' ? body['password'] : '';
  const role = parseRole(body?.['role']);

  const result = await registerLocalUser({
    fullName,
    businessName,
    identifierRaw: identifier,
    password,
    role,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.cookie(
    OAUTH_SESSION_COOKIE_NAME,
    result.token,
    getSessionCookieOptions(req, 24 * 60 * 60 * 1000),
  );

  res.status(201).json({
    token: result.token,
    user: toPublicUser(result.user),
  });
});

// 5. Forgot Password - Request OTP
app.post('/api/auth/forgot-password', async (req, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const identifier = typeof body?.['identifier'] === 'string' ? body['identifier'] : '';

  const result = await createPasswordResetRequest(identifier);
  if (!result.ok) {
    res.status(404).json({ error: result.error });
    return;
  }

  res.json({
    ok: true,
    identifier: result.displayIdentifier,
    previewCode: result.previewCode,
    message: `Verification code generated for ${result.displayIdentifier}.`,
  });
});

// 6. Forgot Password - Verify OTP & Set New Password
app.post('/api/auth/reset-password', async (req, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const identifier = typeof body?.['identifier'] === 'string' ? body['identifier'] : '';
  const code = typeof body?.['code'] === 'string' ? body['code'] : '';
  const newPassword = typeof body?.['newPassword'] === 'string' ? body['newPassword'] : '';

  const result = await completePasswordReset({
    identifierRaw: identifier,
    code,
    newPassword,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.json({
    ok: true,
    message: 'Password updated successfully. You can now sign in with your new password.',
  });
});

// 7. Verify Current Session
app.get('/api/auth/me', async (req, res) => {
  const caller = await resolveCaller(req);
  if (!caller) {
    res.json({ authenticated: false, user: null });
    return;
  }
  const bearer = extractBearerToken(req);
  const cookieToken = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
  res.json({ authenticated: true, user: caller.user, token: bearer || cookieToken });
});

// 8. Logout
app.post('/api/auth/logout', async (req, res) => {
  const cookieToken = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
  if (cookieToken && req.headers.origin && !isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const bearer = extractBearerToken(req);
  await revokeSessionToken(bearer);
  await revokeSessionToken(cookieToken);
  res.clearCookie(OAUTH_SESSION_COOKIE_NAME, getSessionCookieOptions(req));
  res.json({ ok: true });
});

// 9. Role-Protected Business Owner Endpoints
app.get('/api/owner/data', requireRole(['owner', 'admin']), (req: AuthenticatedRequest, res) => {
  const ownerId = req.authUser!.id;
  res.json(getOwnerData(ownerId));
});

app.post('/api/owner/transactions', requireRole(['owner', 'admin']), async (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const type = body?.['type'];
  const status = body?.['status'];
  const title = typeof body?.['title'] === 'string' ? body['title'].trim() : '';
  const partyName = typeof body?.['partyName'] === 'string' ? body['partyName'].trim() : '';
  const category = typeof body?.['category'] === 'string' ? body['category'].trim() : '';
  const date = typeof body?.['date'] === 'string' ? body['date'].trim() : '';
  const amount = Number(body?.['amount']);

  if (
    !['sale', 'expense', 'purchase', 'udhaar'].includes(String(type)) ||
    !['paid', 'pending', 'overdue'].includes(String(status)) ||
    title.length < 1 ||
    title.length > 120 ||
    partyName.length < 1 ||
    partyName.length > 100 ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    res.status(400).json({ error: 'Invalid transaction payload.' });
    return;
  }

  const created = await addOwnerTransaction(req.authUser!.id, {
    type: type as 'sale' | 'expense' | 'purchase' | 'udhaar',
    title,
    partyName,
    category: category || 'General',
    amount,
    status: status as 'paid' | 'pending' | 'overdue',
    date,
  });
  res.status(201).json({ transaction: created });
});

app.patch('/api/owner/transactions/:id', requireRole(['owner', 'admin']), async (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const status = body?.['status'];
  if (!['paid', 'pending', 'overdue'].includes(String(status))) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  const updated = await updateOwnerTransactionStatus(
    req.authUser!.id,
    String(req.params['id']),
    status as 'paid' | 'pending' | 'overdue',
  );
  if (!updated) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }
  res.json({ transaction: updated });
});

app.post('/api/owner/inventory', requireRole(['owner', 'admin']), async (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const name = typeof body?.['name'] === 'string' ? body['name'].trim() : '';
  const sku = typeof body?.['sku'] === 'string' ? body['sku'].trim() : '';
  const quantity = Number(body?.['quantity']);
  const reorderLevel = Number(body?.['reorderLevel']);
  const unitPrice = Number(body?.['unitPrice']);
  const unitsSold = Number(body?.['unitsSold'] ?? 0);
  const growthPct = Number(body?.['growthPct'] ?? 0);
  const imageKey = typeof body?.['imageKey'] === 'string' ? body['imageKey'].trim() : '';

  if (
    name.length < 1 ||
    name.length > 100 ||
    sku.length < 1 ||
    sku.length > 40 ||
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    !Number.isFinite(reorderLevel) ||
    reorderLevel < 0 ||
    !Number.isFinite(unitPrice) ||
    unitPrice <= 0
  ) {
    res.status(400).json({ error: 'Invalid inventory payload.' });
    return;
  }

  const item = await addOwnerInventory(req.authUser!.id, {
    name,
    sku,
    quantity,
    reorderLevel,
    unitPrice,
    unitsSold: Number.isFinite(unitsSold) ? unitsSold : 0,
    growthPct: Number.isFinite(growthPct) ? growthPct : 0,
    imageKey,
  });
  res.status(201).json({ item });
});

// 10. Role-Protected Accountant Endpoints
app.get('/api/accountant/data', requireRole(['accountant', 'admin']), (req: AuthenticatedRequest, res) => {
  res.json(getAccountantData(req.authUser!.id));
});

app.post('/api/accountant/clients', requireRole(['accountant', 'admin']), async (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const businessName = typeof body?.['businessName'] === 'string' ? body['businessName'].trim() : '';
  const contactName = typeof body?.['contactName'] === 'string' ? body['contactName'].trim() : '';
  const gstin = typeof body?.['gstin'] === 'string' ? body['gstin'].trim().toUpperCase() : '';
  const status = body?.['status'];
  const monthlyRevenue = Number(body?.['monthlyRevenue'] ?? 0);
  const monthlyExpenses = Number(body?.['monthlyExpenses'] ?? 0);

  if (
    businessName.length < 2 ||
    businessName.length > 120 ||
    contactName.length < 2 ||
    contactName.length > 80 ||
    !['active', 'pending', 'inactive'].includes(String(status)) ||
    !Number.isFinite(monthlyRevenue) ||
    monthlyRevenue < 0 ||
    !Number.isFinite(monthlyExpenses) ||
    monthlyExpenses < 0
  ) {
    res.status(400).json({ error: 'Invalid client payload.' });
    return;
  }

  const client = await addAccountantClient(req.authUser!.id, {
    businessName,
    contactName,
    gstin,
    status: status as 'active' | 'pending' | 'inactive',
    monthlyRevenue,
    monthlyExpenses,
  });
  res.status(201).json({ client });
});

app.post('/api/accountant/invoices', requireRole(['accountant', 'admin']), async (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const invoiceNumber = typeof body?.['invoiceNumber'] === 'string' ? body['invoiceNumber'].trim() : '';
  const clientName = typeof body?.['clientName'] === 'string' ? body['clientName'].trim() : '';
  const amount = Number(body?.['amount']);
  const verificationStatus = body?.['verificationStatus'] ?? 'pending';
  const gstComplete = Boolean(body?.['gstComplete']);
  const date = typeof body?.['date'] === 'string' ? body['date'].trim() : '';

  if (
    invoiceNumber.length < 1 ||
    invoiceNumber.length > 40 ||
    clientName.length < 2 ||
    clientName.length > 120 ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !['pending', 'verified', 'flagged'].includes(String(verificationStatus)) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    res.status(400).json({ error: 'Invalid invoice payload.' });
    return;
  }

  const invoice = await addAccountantInvoice(req.authUser!.id, {
    invoiceNumber,
    clientName,
    amount,
    verificationStatus: verificationStatus as 'pending' | 'verified' | 'flagged',
    gstComplete,
    date,
  });
  res.status(201).json({ invoice });
});

app.patch('/api/accountant/invoices/:id', requireRole(['accountant', 'admin']), async (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const verificationStatus = body?.['verificationStatus'];
  if (!['pending', 'verified', 'flagged'].includes(String(verificationStatus))) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  const updated = await updateAccountantInvoiceStatus(
    req.authUser!.id,
    String(req.params['id']),
    verificationStatus as 'pending' | 'verified' | 'flagged',
  );
  if (!updated) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }
  res.json({ invoice: updated });
});

// 11. Role-Protected Admin Overview Endpoint
app.get('/api/admin/overview', requireRole(['admin']), (req: AuthenticatedRequest, res) => {
  if (
    req.authUser!.role !== 'admin' &&
    req.authUser!.identifier.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL
  ) {
    res.status(403).json({ error: 'Forbidden: Admin access required.' });
    return;
  }
  res.json({
    users: getAllUsersForAdmin(),
    metrics: getAdminMetricsSummary(),
  });
});

// 12. Server-Side Gemini AI Assistant & Accountant AI Insights
app.post('/api/ai/chat', requireRole(['owner', 'accountant', 'admin']), async (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const question = typeof body?.['question'] === 'string' ? body['question'].trim() : '';
  const isDemoMode = Boolean(body?.['isDemoMode']);
  const clientSummary =
    body?.['summary'] && typeof body['summary'] === 'object' && !Array.isArray(body['summary'])
      ? (body['summary'] as Record<string, unknown>)
      : {};
  const rawHistory = Array.isArray(body?.['history']) ? body['history'] : [];
  const history = rawHistory
    .filter(
      (item): item is { role: 'user' | 'assistant'; text: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        ((item as { role?: unknown }).role === 'user' || (item as { role?: unknown }).role === 'assistant') &&
        typeof (item as { text?: unknown }).text === 'string',
    )
    .slice(-12)
    .map((item) => ({
      role: item.role,
      text: item.text.slice(0, 2000),
    }));

  if (!question || question.length > 1000) {
    res.status(400).json({ error: 'Please enter a question between 1 and 1000 characters.' });
    return;
  }

  let mergedSummary: Record<string, unknown> = { ...clientSummary };

  if (!isDemoMode) {
    if (req.authUser!.role === 'owner') {
      const dbData = getOwnerData(req.authUser!.id);
      if (dbData.transactions.length > 0 || dbData.inventory.length > 0) {
        mergedSummary = {
          ...mergedSummary,
          serverDatabaseRecords: {
            transactionsCount: dbData.transactions.length,
            inventoryCount: dbData.inventory.length,
            transactions: dbData.transactions.slice(0, 40),
            inventory: dbData.inventory.slice(0, 40),
          },
        };
      }
    } else if (req.authUser!.role === 'accountant') {
      const dbData = getAccountantData(req.authUser!.id);
      if (dbData.clients.length > 0 || dbData.invoices.length > 0) {
        mergedSummary = {
          ...mergedSummary,
          serverDatabaseRecords: {
            clientsCount: dbData.clients.length,
            invoicesCount: dbData.invoices.length,
            clients: dbData.clients.slice(0, 40),
            invoices: dbData.invoices.slice(0, 40),
          },
        };
      }
    } else if (req.authUser!.role === 'admin') {
      mergedSummary = {
        ...mergedSummary,
        platformMetrics: getAdminMetricsSummary(),
      };
    }
  }

  try {
    const context: BusinessContextPayload = {
      role: req.authUser!.role,
      businessName: req.authUser!.businessName,
      userName: req.authUser!.fullName,
      isDemoMode,
      summary: mergedSummary,
      history,
    };
    const reply = await runBusinessAssistantChat(question, context);
    res.json({ reply });
  } catch (err) {
    console.error('Gemini AI chat error:', err);
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : 'AI service unavailable.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/ai/insights', requireRole(['accountant', 'admin']), async (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const isDemoMode = Boolean(body?.['isDemoMode']);
  const clientSummary =
    body?.['summary'] && typeof body['summary'] === 'object' && !Array.isArray(body['summary'])
      ? (body['summary'] as Record<string, unknown>)
      : {};

  let mergedSummary: Record<string, unknown> = { ...clientSummary };
  if (!isDemoMode && req.authUser!.role === 'accountant') {
    const dbData = getAccountantData(req.authUser!.id);
    if (dbData.clients.length > 0 || dbData.invoices.length > 0) {
      mergedSummary = {
        ...mergedSummary,
        serverClients: dbData.clients,
        serverInvoices: dbData.invoices,
      };
    }
  }

  try {
    const insights = await generateAccountantAiInsights(mergedSummary, isDemoMode);
    res.json({ insights });
  } catch (err) {
    console.error('Gemini AI insights error:', err);
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : 'AI insights generation failed.';
    res.status(500).json({ error: message });
  }
});

// 13. Third-Party OAuth Endpoints (only when configured)
app.get('/api/auth/oauth/url', (req, res) => {
  const provider =
    req.query['provider'] === 'microsoft'
      ? 'microsoft'
      : req.query['provider'] === 'google'
        ? 'google'
        : null;
  const role = parseRole(req.query['role']);

  if (!provider) {
    res.status(400).json({ error: 'Unsupported OAuth provider.' });
    return;
  }

  if (provider === 'google') {
    if (!isGoogleOAuthConfigured()) {
      res.status(400).json({
        configured: false,
        error: 'Google OAuth client credentials are not configured.',
      });
      return;
    }

    const { state, nonce } = createOAuthState('google', role);
    res.cookie(STATE_COOKIE_NAME, nonce, getStateCookieOptions(req, 10 * 60 * 1000));

    const params = new URLSearchParams({
      client_id: process.env['GOOGLE_CLIENT_ID'] || '',
      redirect_uri: getOAuthRedirectUri('google', req),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });

    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
    return;
  }

  if (!isMicrosoftOAuthConfigured()) {
    res.status(400).json({
      configured: false,
      error:
        'Microsoft Sign-In is not configured. Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce } = createOAuthState('microsoft', role);
  res.cookie(STATE_COOKIE_NAME, nonce, getStateCookieOptions(req, 10 * 60 * 1000));

  const params = new URLSearchParams({
    client_id: process.env['MICROSOFT_CLIENT_ID'] || '',
    redirect_uri: getOAuthRedirectUri('microsoft', req),
    response_type: 'code',
    scope: 'openid profile email User.Read',
    state,
    prompt: 'select_account',
  });

  res.json({ url: `https://login.microsoftonline.com/common/oauth2/v2/authorize?${params.toString()}` });
});

app.get(['/auth/callback/google', '/auth/callback/google/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, getStateCookieOptions(req));

  const stateCheck = consumeOAuthState(state, stateNonce, 'google');
  if (error || !code || !stateCheck.valid || !isGoogleOAuthConfigured()) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid Google OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env['GOOGLE_CLIENT_ID'] || '',
        client_secret: process.env['GOOGLE_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getOAuthRedirectUri('google', req),
      }),
    });

    const tokenData = (await tokenResp.json()) as { access_token?: string; error_description?: string };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || 'Google token exchange failed');
    }

    const profileResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await profileResp.json()) as { email?: string; name?: string };
    if (!profileResp.ok || !profile.email) {
      throw new Error('Failed to fetch Google user profile');
    }

    const { token } = await upsertOAuthUser({
      email: profile.email,
      fullName: profile.name || profile.email,
      provider: 'google',
      role: stateCheck.role,
    });

    res.cookie(OAUTH_SESSION_COOKIE_NAME, token, getSessionCookieOptions(req, 30 * 24 * 60 * 60 * 1000));
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Google sign-in could not be completed.'));
  }
});

app.get(['/auth/callback/microsoft', '/auth/callback/microsoft/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, getStateCookieOptions(req));

  const stateCheck = consumeOAuthState(state, stateNonce, 'microsoft');
  if (error || !code || !stateCheck.valid || !isMicrosoftOAuthConfigured()) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid Microsoft OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch('https://login.microsoftonline.com/common/oauth2/v2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env['MICROSOFT_CLIENT_ID'] || '',
        client_secret: process.env['MICROSOFT_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getOAuthRedirectUri('microsoft', req),
      }),
    });

    const tokenData = (await tokenResp.json()) as { access_token?: string; error_description?: string };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || 'Microsoft token exchange failed');
    }

    const profileResp = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await profileResp.json()) as {
      mail?: string;
      userPrincipalName?: string;
      displayName?: string;
    };
    const email = profile.mail || profile.userPrincipalName;
    if (!profileResp.ok || !email) {
      throw new Error('Failed to fetch Microsoft user profile');
    }

    const { token } = await upsertOAuthUser({
      email,
      fullName: profile.displayName || email,
      provider: 'microsoft',
      role: stateCheck.role,
    });

    res.cookie(OAUTH_SESSION_COOKIE_NAME, token, getSessionCookieOptions(req, 30 * 24 * 60 * 60 * 1000));
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Microsoft OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Microsoft sign-in could not be completed.'));
  }
});
