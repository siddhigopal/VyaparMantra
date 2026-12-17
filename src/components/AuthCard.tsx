import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  isFirebaseConnected,
  sendFirebasePasswordReset,
  sendFirebaseVerificationEmail,
  signInWithFirebaseEmail,
  signOutFirebase,
  signUpWithFirebaseEmail,
  updateFirebaseDisplayName,
} from '../lib/firebase';
import { ensureFirestoreUserProfile } from '../lib/firestoreService';
import type { AuthMode, OAuthConfig, PublicUser, UserRole } from '../types/auth';
import { SocialAuthButtons } from './SocialAuthButtons';

interface AuthCardProps {
  role: UserRole;
  onRoleChange: (role: UserRole) => void;
  oauthConfig: OAuthConfig | null;
  onLoginSuccess: (user: PublicUser, token: string) => void;
  onCheckOAuthSession: () => Promise<void>;
}

const REMEMBERED_EMAIL_KEY = 'vyaparmantra_remembered_email';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getInitialAuthMode(): AuthMode {
  if (typeof window === 'undefined') return 'login';
  const path = window.location.pathname.toLowerCase();
  if (path === '/signup') return 'signup';
  if (path === '/forgot-password') return 'forgot';
  return 'login';
}

function getPathForMode(mode: AuthMode): string {
  if (mode === 'signup') return '/signup';
  if (mode === 'forgot') return '/forgot-password';
  return '/';
}

function validateEmailField(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Email address is required.';
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Please enter a valid email address (e.g. name@business.in).';
  }
  return null;
}

function validateStrongPassword(value: string): string | null {
  if (!value) return 'Password is required.';
  if (value.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

type FieldErrors = Partial<
  Record<'fullName' | 'businessName' | 'email' | 'password' | 'confirmPassword' | 'resetCode' | 'newPassword', string>
>;

export function AuthCard({
  role,
  onRoleChange,
  oauthConfig,
  onLoginSuccess,
  onCheckOAuthSession,
}: AuthCardProps) {
  const [mode, setMode] = useState<AuthMode>(() => getInitialAuthMode());

  // Shared Email / Login state
  const [email, setEmail] = useState<string>(() => {
    try {
      return window.localStorage.getItem(REMEMBERED_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState<boolean>(() => {
    try {
      return Boolean(window.localStorage.getItem(REMEMBERED_EMAIL_KEY));
    } catch {
      return false;
    }
  });

  // Sign Up state
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Forgot Password state
  const [resetStep, setResetStep] = useState<'request' | 'verify' | 'firebase_sent'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);

  // Validation & feedback
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const resolveFirebaseEmailAuth = async (): Promise<boolean> => {
    if (!isFirebaseConnected) return false;
    if (oauthConfig && typeof oauthConfig.firebaseEmailAuthEnabled === 'boolean') {
      return oauthConfig.firebaseEmailAuthEnabled;
    }
    try {
      const cfgResp = await fetch('/api/auth/config', { credentials: 'include' });
      if (cfgResp.ok) {
        const cfg = (await cfgResp.json()) as OAuthConfig;
        return Boolean(cfg.firebaseEmailAuthEnabled);
      }
    } catch {
      // Ignore config probe failure and use server auth
    }
    return false;
  };

  useEffect(() => {
    const handlePopState = () => {
      setMode(getInitialAuthMode());
      setFieldErrors({});
      setErrorMessage(null);
      setSuccessMessage(null);
      setResetStep('request');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    if (nextMode === 'signup' && role === 'admin') {
      onRoleChange('owner');
    }
    setFieldErrors({});
    setErrorMessage(null);
    setSuccessMessage(null);
    setResetStep('request');
    setResetCode('');
    setNewPassword('');
    setPreviewResetCode(null);

    const targetPath = getPathForMode(nextMode);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ authMode: nextMode }, '', targetPath);
    }
  };

  const clearFieldError = (field: keyof FieldErrors) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const persistRememberedEmail = (trimmedEmail: string) => {
    try {
      if (rememberMe) {
        window.localStorage.setItem(REMEMBERED_EMAIL_KEY, trimmedEmail);
      } else {
        window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      }
    } catch {
      // Ignore storage restrictions
    }
  };

  const completeAuthenticatedSession = (user: PublicUser, token: string) => {
    if (window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
    }
    onLoginSuccess(user, token);
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const errors: FieldErrors = {};
    const emailErr = validateEmailField(email);
    if (emailErr) errors.email = emailErr;
    if (!password) errors.password = 'Password is required.';

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    const trimmedEmail = email.trim();
    setSubmitting(true);

    try {
      // 1. Try Firebase Email/Password authentication only when enabled in Firebase Console
      const useFirebaseEmailAuth = await resolveFirebaseEmailAuth();
      if (useFirebaseEmailAuth) {
        try {
          const cred = await signInWithFirebaseEmail(trimmedEmail, password);
          const fbUser = cred.user;
          let resolvedRole: UserRole = role;

          if (fbUser.emailVerified) {
            resolvedRole = await ensureFirestoreUserProfile({
              uid: fbUser.uid,
              email: fbUser.email || trimmedEmail,
              fullName: fbUser.displayName || trimmedEmail.split('@')[0] || 'VyaparMantra User',
              businessName:
                role === 'accountant'
                  ? 'Advisory & Tax Practice'
                  : role === 'admin'
                    ? 'VyaparMantra Operations'
                    : 'My Retail Enterprise',
              role,
            });
            if (resolvedRole !== role) {
              await signOutFirebase().catch(() => {});
              const label =
                resolvedRole === 'owner'
                  ? 'Business Owner'
                  : resolvedRole === 'accountant'
                    ? 'Accountant'
                    : 'Admin';
              setErrorMessage(
                `This account is registered under the ${label} role. Please select the matching role tab.`,
              );
              return;
            }
          }

          const idToken = await fbUser.getIdToken();
          const sessionResp = await fetch('/api/auth/firebase-session', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              role,
              enforceRoleMatch: true,
              fullName: fbUser.displayName || trimmedEmail.split('@')[0] || 'VyaparMantra User',
              businessName:
                resolvedRole === 'accountant'
                  ? 'Advisory & Tax Practice'
                  : resolvedRole === 'admin'
                    ? 'VyaparMantra Operations'
                    : 'My Retail Enterprise',
            }),
          });

          const sessionData = await parseJsonSafe<{ user?: PublicUser; error?: string }>(sessionResp);
          if (!sessionResp.ok || !sessionData?.user) {
            await signOutFirebase().catch(() => {});
            setErrorMessage(
              sessionData?.error || 'Unable to verify role access for this account.',
            );
            return;
          }

          if (sessionData.user.role !== role) {
            await signOutFirebase().catch(() => {});
            const label =
              sessionData.user.role === 'owner'
                ? 'Business Owner'
                : sessionData.user.role === 'accountant'
                  ? 'Accountant'
                  : 'Admin';
            setErrorMessage(
              `This account is registered under the ${label} role. Please select the matching role tab.`,
            );
            return;
          }

          persistRememberedEmail(trimmedEmail);
          completeAuthenticatedSession(sessionData.user, idToken);
          return;
        } catch (fbErr) {
          const code = (fbErr as { code?: string })?.code || '';
          if (code === 'auth/too-many-requests') {
            setErrorMessage('Too many failed login attempts. Please wait a few minutes or reset your password.');
            return;
          }
          // For auth/operation-not-allowed or local-only accounts, continue to backend scrypt auth
          if (
            code !== 'auth/operation-not-allowed' &&
            code !== 'auth/configuration-not-found' &&
            code !== 'auth/user-not-found' &&
            code !== 'auth/invalid-credential' &&
            code !== 'auth/wrong-password'
          ) {
            setErrorMessage(
              fbErr instanceof Error ? fbErr.message : 'Unable to sign in right now.',
            );
            return;
          }
        }
      }

      // 2. Express backend scrypt authentication (supports local accounts & preview mode)
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: trimmedEmail,
          password,
          role,
          rememberMe,
        }),
      });
      const data = await parseJsonSafe<{
        user?: PublicUser;
        token?: string;
        error?: string;
      }>(response);

      if (!response.ok || !data?.user || !data?.token) {
        setErrorMessage(
          data?.error ||
            (!response.ok
              ? `Login service returned HTTP ${response.status}. Please try again.`
              : 'Invalid email or password. Please check your credentials.'),
        );
        return;
      }

      persistRememberedEmail(trimmedEmail);
      completeAuthenticatedSession(data.user, data.token);
    } catch {
      setErrorMessage('Unable to reach the authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const errors: FieldErrors = {};
    if (fullName.trim().length < 2) {
      errors.fullName = 'Please enter your full name (at least 2 characters).';
    }
    if (businessName.trim().length < 2) {
      errors.businessName =
        role === 'owner'
          ? 'Please enter your business or store name.'
          : 'Please enter your accounting firm name.';
    }
    const emailErr = validateEmailField(email);
    if (emailErr) errors.email = emailErr;

    const passErr = validateStrongPassword(password);
    if (passErr) errors.password = passErr;

    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    const trimmedBiz = businessName.trim();
    setSubmitting(true);

    try {
      // 1. Create account in Firebase Auth only when Email/Password provider is enabled
      const useFirebaseEmailAuth = await resolveFirebaseEmailAuth();
      if (useFirebaseEmailAuth) {
        try {
          const cred = await signUpWithFirebaseEmail(trimmedEmail, password);
          await updateFirebaseDisplayName(cred.user, trimmedName).catch(() => {});
          void sendFirebaseVerificationEmail(cred.user).catch(() => {});

          const idToken = await cred.user.getIdToken();
          const sessionResp = await fetch('/api/auth/firebase-session', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              role,
              fullName: trimmedName,
              businessName: trimmedBiz,
            }),
          });
          const sessionData = await parseJsonSafe<{ user?: PublicUser; error?: string }>(sessionResp);
          if (!sessionResp.ok || !sessionData?.user) {
            await signOutFirebase().catch(() => {});
            setErrorMessage(sessionData?.error || 'Could not initialize your account profile.');
            return;
          }

          completeAuthenticatedSession(sessionData.user, idToken);
          return;
        } catch (fbErr) {
          const code = (fbErr as { code?: string })?.code || '';
          if (code === 'auth/email-already-in-use') {
            setErrorMessage('An account already exists with this email address. Please login instead.');
            return;
          }
          if (code === 'auth/weak-password') {
            setFieldErrors({ password: 'Password is too weak. Use at least 8 characters with letters and numbers.' });
            return;
          }
          if (
            code !== 'auth/operation-not-allowed' &&
            code !== 'auth/configuration-not-found'
          ) {
            setErrorMessage(
              fbErr instanceof Error ? fbErr.message : 'Unable to create Firebase account.',
            );
            return;
          }
          // Fall through cleanly to backend scrypt registration when Email/Password isn't toggled in Console yet
        }
      }

      // 2. Backend scrypt registration fallback
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: trimmedName,
          businessName: trimmedBiz,
          identifier: trimmedEmail,
          password,
          role,
        }),
      });
      const data = await parseJsonSafe<{
        user?: PublicUser;
        token?: string;
        error?: string;
      }>(response);

      if (!response.ok || !data?.user || !data?.token) {
        setErrorMessage(
          data?.error ||
            (!response.ok
              ? `Registration service returned HTTP ${response.status}. Please try again.`
              : 'Could not create account.'),
        );
        return;
      }

      completeAuthenticatedSession(data.user, data.token);
    } catch {
      setErrorMessage('Unable to reach the registration server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const emailErr = validateEmailField(email);
    if (emailErr) {
      setFieldErrors({ email: emailErr });
      return;
    }
    setFieldErrors({});

    const trimmedEmail = email.trim();
    setSubmitting(true);

    try {
      const useFirebaseEmailAuth = await resolveFirebaseEmailAuth();
      if (useFirebaseEmailAuth) {
        try {
          await sendFirebasePasswordReset(trimmedEmail);
          setResetStep('firebase_sent');
          setSuccessMessage(
            `Password reset instructions have been sent to ${trimmedEmail}. Check your inbox and return to login once updated.`,
          );
          return;
        } catch (fbErr) {
          const code = (fbErr as { code?: string })?.code || '';
          if (
            code !== 'auth/operation-not-allowed' &&
            code !== 'auth/configuration-not-found' &&
            code !== 'auth/user-not-found'
          ) {
            setErrorMessage(
              fbErr instanceof Error ? fbErr.message : 'Could not send password reset email.',
            );
            return;
          }
          // Otherwise check local scrypt accounts via backend reset flow
        }
      }

      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: trimmedEmail }),
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        message?: string;
        previewCode?: string;
        error?: string;
      }>(response);

      if (!response.ok || !data?.ok) {
        setErrorMessage(data?.error || 'No account found matching that email address.');
        return;
      }

      setPreviewResetCode(data.previewCode || null);
      setResetStep('verify');
      setSuccessMessage(data.message || 'Verification code generated.');
    } catch {
      setErrorMessage('Network error while requesting password reset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const errors: FieldErrors = {};
    if (!/^\d{6}$/.test(resetCode.trim())) {
      errors.resetCode = 'Please enter the 6-digit verification code.';
    }
    const passErr = validateStrongPassword(newPassword);
    if (passErr) {
      errors.newPassword = passErr;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: email.trim(),
          code: resetCode.trim(),
          newPassword,
        }),
      });
      const data = await parseJsonSafe<{ ok?: boolean; message?: string; error?: string }>(response);

      if (!response.ok || !data?.ok) {
        setErrorMessage(data?.error || 'Could not verify code.');
        return;
      }

      setPassword('');
      switchMode('login');
      setSuccessMessage(data.message || 'Password updated. Please login with your new password.');
    } catch {
      setErrorMessage('Network error while resetting password.');
    } finally {
      setSubmitting(false);
    }
  };

  const passwordHasMinLen = password.length >= 8;
  const passwordHasLetterAndNumber = /[A-Za-z]/.test(password) && /\d/.test(password);

  return (
    <div className="w-full rounded-[24px] border border-[#E9DEFF] bg-white p-6 sm:p-8 shadow-[0_20px_50px_-14px_rgba(50,16,120,0.14)]">
      {/* Role Selection Tabs */}
      <div
        role="tablist"
        aria-label="Account Role"
        className="mb-6 grid grid-cols-2 gap-1.5 rounded-xl border border-[#E9DEFF] bg-[#F7F3FF] p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={role === 'owner'}
          onClick={() => {
            onRoleChange('owner');
            setErrorMessage(null);
          }}
          className={`min-h-[40px] rounded-lg px-3 py-2 text-[13.5px] font-semibold transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] ${
            role === 'owner'
              ? 'bg-[#5425B8] text-white shadow-[0_4px_12px_-2px_rgba(84,37,184,0.4)]'
              : 'text-[#4D476E] hover:bg-white/70 hover:text-[#171638]'
          }`}
        >
          Business Owner
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={role === 'accountant'}
          onClick={() => {
            onRoleChange('accountant');
            setErrorMessage(null);
          }}
          className={`min-h-[40px] rounded-lg px-3 py-2 text-[13.5px] font-semibold transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] ${
            role === 'accountant'
              ? 'bg-[#5425B8] text-white shadow-[0_4px_12px_-2px_rgba(84,37,184,0.4)]'
              : 'text-[#4D476E] hover:bg-white/70 hover:text-[#171638]'
          }`}
        >
          Accountant
        </button>
      </div>

      {role === 'admin' && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-[#D8C5FF] bg-[#F7F3FF] px-3.5 py-2 text-[12.5px] text-[#321078]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <ShieldCheck className="h-4 w-4 text-[#5425B8]" aria-hidden="true" />
            Platform Admin Sign-In Selected
          </span>
          <button
            type="button"
            onClick={() => onRoleChange('owner')}
            className="font-bold text-[#5425B8] hover:underline"
          >
            Exit
          </button>
        </div>
      )}

      {/* Inline Feedback Banners */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-[13px] font-medium text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 text-[13px] font-medium text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* LOGIN PAGE */}
      {mode === 'login' && (
        <>
          <div className="mb-6">
            <h2 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-[#171638]">
              Welcome Back! <span aria-hidden="true">👋</span>
            </h2>
            <p className="mt-1 text-[14px] text-[#5D577E]">
              Login to continue with VyaparMantra
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
            {/* Email Address */}
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-[13px] font-semibold text-[#171638]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError('email');
                  }}
                  placeholder="Enter your email address"
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-4 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                    fieldErrors.email
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                      : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                  }`}
                />
              </div>
              {fieldErrors.email && (
                <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.email}</p>
              )}
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-[13px] font-semibold text-[#171638]"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearFieldError('password');
                  }}
                  placeholder="Enter your password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-11 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                    fieldErrors.password
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                      : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#6F6896] transition-colors hover:bg-[#EFE7FF] hover:text-[#321078] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4.5 w-4.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4.5 w-4.5" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.password}</p>
              )}
            </div>

            {/* Remember Me & Forgot Password */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[#4A456A] select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBBDF5] text-[#5425B8] accent-[#5425B8] focus:ring-2 focus:ring-[#5425B8]/30"
                />
                <span>Remember Me</span>
              </label>

              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-[13px] font-semibold text-[#5425B8] transition-colors hover:text-[#321078] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] rounded px-1 py-0.5 whitespace-nowrap"
              >
                Forgot Password?
              </button>
            </div>

            {/* Primary Login Button */}
            <button
              type="submit"
              disabled={submitting}
              className="mt-1 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-5 py-3 text-[15px] font-semibold text-white shadow-[0_12px_24px_-8px_rgba(84,37,184,0.55)] transition-all duration-150 hover:from-[#481EA4] hover:to-[#270B60] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65 whitespace-nowrap"
            >
              <span>{submitting ? 'Signing In...' : 'Login'}</span>
              {!submitting && <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />}
            </button>
          </form>

          {/* OAuth buttons remain hidden until server credentials are configured */}
          <div className="mt-4">
            <SocialAuthButtons
              role={role}
              oauthConfig={oauthConfig}
              onAuthenticated={onCheckOAuthSession}
            />
          </div>

          <p className="mt-5 text-center text-[13.5px] text-[#5D577E]">
            Don&apos;t have an account?{' '}
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className="font-bold text-[#5425B8] transition-colors hover:text-[#321078] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] rounded px-1"
            >
              Sign Up
            </button>
          </p>

          {role !== 'admin' && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => {
                  onRoleChange('admin');
                  setErrorMessage(null);
                }}
                className="text-[12px] font-medium text-[#7C75A1] hover:text-[#5425B8] hover:underline"
              >
                Platform Admin Sign In
              </button>
            </div>
          )}
        </>
      )}

      {/* SIGN UP PAGE */}
      {mode === 'signup' && (
        <>
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#5425B8] transition-colors hover:text-[#321078] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] rounded px-1 py-0.5"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Login</span>
          </button>

          <div className="mb-5">
            <h2 className="text-[24px] font-bold tracking-tight text-[#171638]">
              Create Account
            </h2>
            <p className="mt-1 text-[13.5px] text-[#5D577E]">
              Sign up as a {role === 'accountant' ? 'Accountant' : 'Business Owner'} on VyaparMantra
            </p>
          </div>

          <form onSubmit={handleSignUpSubmit} noValidate className="space-y-3.5">
            <div>
              <label
                htmlFor="signup-name"
                className="mb-1 block text-[13px] font-semibold text-[#171638]"
              >
                Full Name
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                  aria-hidden="true"
                />
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    clearFieldError('fullName');
                  }}
                  placeholder="Enter your full name"
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-4 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                    fieldErrors.fullName
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                      : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                  }`}
                />
              </div>
              {fieldErrors.fullName && (
                <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.fullName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="signup-business"
                className="mb-1 block text-[13px] font-semibold text-[#171638]"
              >
                {role === 'accountant' ? 'Accounting Firm Name' : 'Business / Store Name'}
              </label>
              <div className="relative">
                <Building2
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                  aria-hidden="true"
                />
                <input
                  id="signup-business"
                  type="text"
                  value={businessName}
                  onChange={(e) => {
                    setBusinessName(e.target.value);
                    clearFieldError('businessName');
                  }}
                  placeholder={role === 'accountant' ? 'e.g. Mehta & Associates' : 'e.g. Sharma Retail Mart'}
                  aria-invalid={Boolean(fieldErrors.businessName)}
                  className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-4 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                    fieldErrors.businessName
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                      : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                  }`}
                />
              </div>
              {fieldErrors.businessName && (
                <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.businessName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="signup-email"
                className="mb-1 block text-[13px] font-semibold text-[#171638]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                  aria-hidden="true"
                />
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError('email');
                  }}
                  placeholder="Enter your email address"
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-4 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                    fieldErrors.email
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                      : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                  }`}
                />
              </div>
              {fieldErrors.email && (
                <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="signup-password"
                className="mb-1 block text-[13px] font-semibold text-[#171638]"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                  aria-hidden="true"
                />
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearFieldError('password');
                  }}
                  placeholder="Minimum 8 characters"
                  aria-invalid={Boolean(fieldErrors.password)}
                  className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-11 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                    fieldErrors.password
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                      : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#6F6896] transition-colors hover:bg-[#EFE7FF] hover:text-[#321078] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8]"
                >
                  {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.password}</p>
              )}
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
                <span className={`inline-flex items-center gap-1 ${passwordHasMinLen ? 'text-emerald-700 font-semibold' : 'text-[#6B648E]'}`}>
                  <Check className="h-3 w-3" aria-hidden="true" />
                  8+ characters
                </span>
                <span className={`inline-flex items-center gap-1 ${passwordHasLetterAndNumber ? 'text-emerald-700 font-semibold' : 'text-[#6B648E]'}`}>
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Letters &amp; numbers
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="signup-confirm-password"
                className="mb-1 block text-[13px] font-semibold text-[#171638]"
              >
                Confirm Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                  aria-hidden="true"
                />
                <input
                  id="signup-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    clearFieldError('confirmPassword');
                  }}
                  placeholder="Re-enter your password"
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-11 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                    fieldErrors.confirmPassword
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                      : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#6F6896] transition-colors hover:bg-[#EFE7FF] hover:text-[#321078] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8]"
                >
                  {showConfirmPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.confirmPassword}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-5 py-3 text-[15px] font-semibold text-white shadow-[0_12px_24px_-8px_rgba(84,37,184,0.55)] transition-all duration-150 hover:from-[#481EA4] hover:to-[#270B60] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65 whitespace-nowrap"
            >
              <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
              {!submitting && <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />}
            </button>
          </form>

          <p className="mt-5 text-center text-[13.5px] text-[#5D577E]">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="font-bold text-[#5425B8] transition-colors hover:text-[#321078] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] rounded px-1"
            >
              Login
            </button>
          </p>
        </>
      )}

      {/* FORGOT PASSWORD PAGE */}
      {mode === 'forgot' && (
        <>
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#5425B8] transition-colors hover:text-[#321078] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] rounded px-1 py-0.5"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Login</span>
          </button>

          <div className="mb-5">
            <h2 className="text-[23px] font-bold tracking-tight text-[#171638]">
              Reset Password
            </h2>
            <p className="mt-1 text-[13.5px] text-[#5D577E]">
              {resetStep === 'request'
                ? 'Enter your registered email address to receive password reset instructions.'
                : resetStep === 'firebase_sent'
                  ? 'Check your email inbox for the password reset link.'
                  : 'Enter the 6-digit verification code and choose a new password.'}
            </p>
          </div>

          {resetStep === 'firebase_sent' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#D8C5FF] bg-[#F7F3FF] p-4 text-[13px] leading-relaxed text-[#321078]">
                We sent a password reset link to <strong className="font-bold">{email.trim()}</strong>. Open the link in your email to choose a new password, then return here to login.
              </div>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-5 py-3 text-[15px] font-semibold text-white shadow-[0_12px_24px_-8px_rgba(84,37,184,0.55)] hover:from-[#481EA4] hover:to-[#270B60]"
              >
                <span>Return to Login</span>
                <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>
          ) : resetStep === 'request' ? (
            <form onSubmit={handleForgotRequest} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="forgot-email"
                  className="mb-1.5 block text-[13px] font-semibold text-[#171638]"
                >
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                    aria-hidden="true"
                  />
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError('email');
                    }}
                    placeholder="Enter your registered email"
                    aria-invalid={Boolean(fieldErrors.email)}
                    className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-4 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                      fieldErrors.email
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                        : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.email}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-5 py-3 text-[15px] font-semibold text-white shadow-[0_12px_24px_-8px_rgba(84,37,184,0.55)] transition-all duration-150 hover:from-[#481EA4] hover:to-[#270B60] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65 whitespace-nowrap"
              >
                <span>{submitting ? 'Sending Instructions...' : 'Send Reset Link'}</span>
                {!submitting && <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetConfirm} noValidate className="space-y-4">
              {previewResetCode && (
                <div className="rounded-xl border border-[#D8C5FF] bg-[#F7F3FF] px-3.5 py-2.5 text-[12.5px] text-[#321078]">
                  <span className="font-semibold">Verification Code: </span>
                  <span className="font-mono text-[14px] font-bold tracking-widest text-[#5425B8]">
                    {previewResetCode}
                  </span>
                </div>
              )}

              <div>
                <label
                  htmlFor="reset-code"
                  className="mb-1.5 block text-[13px] font-semibold text-[#171638]"
                >
                  6-Digit Verification Code
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                    aria-hidden="true"
                  />
                  <input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetCode}
                    onChange={(e) => {
                      setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      clearFieldError('resetCode');
                    }}
                    placeholder="Enter 6-digit code"
                    aria-invalid={Boolean(fieldErrors.resetCode)}
                    className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-4 text-[14px] tracking-widest text-[#171638] placeholder:tracking-normal placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                      fieldErrors.resetCode
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                        : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                    }`}
                  />
                </div>
                {fieldErrors.resetCode && (
                  <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.resetCode}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="reset-new-password"
                  className="mb-1.5 block text-[13px] font-semibold text-[#171638]"
                >
                  New Password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#7A739D]"
                    aria-hidden="true"
                  />
                  <input
                    id="reset-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      clearFieldError('newPassword');
                    }}
                    placeholder="Min 8 chars with letter & number"
                    aria-invalid={Boolean(fieldErrors.newPassword)}
                    className={`h-11 w-full rounded-xl border bg-[#FAF8FF] pl-10 pr-11 text-[14px] text-[#171638] placeholder:text-[#9690B5] transition-colors focus:bg-white focus:outline-none focus:ring-2 ${
                      fieldErrors.newPassword
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
                        : 'border-[#DFD5FA] focus:border-[#5425B8] focus:ring-[#5425B8]/20'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#6F6896] transition-colors hover:bg-[#EFE7FF] hover:text-[#321078] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8]"
                  >
                    {showNewPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                  </button>
                </div>
                {fieldErrors.newPassword && (
                  <p className="mt-1 text-[12px] font-medium text-red-600">{fieldErrors.newPassword}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-5 py-3 text-[15px] font-semibold text-white shadow-[0_12px_24px_-8px_rgba(84,37,184,0.55)] transition-all duration-150 hover:from-[#481EA4] hover:to-[#270B60] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65 whitespace-nowrap"
              >
                <span>{submitting ? 'Updating Password...' : 'Reset Password'}</span>
                {!submitting && <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
