import { useCallback, useEffect, useRef, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { AuthCard } from './components/AuthCard';
import { BrandBenefits } from './components/BrandBenefits';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RetailShopIllustration } from './components/RetailShopIllustration';
import { VyaparMantraLogo } from './components/VyaparMantraLogo';
import { AccountantDashboard } from './components/dashboards/AccountantDashboard';
import { AdminDashboard } from './components/dashboards/AdminDashboard';
import { OwnerDashboard } from './components/dashboards/OwnerDashboard';
import { auth, signOutFirebase } from './lib/firebase';
import { ensureFirestoreUserProfile } from './lib/firestoreService';
import type { OAuthConfig, PublicUser, UserRole } from './types/auth';

export default function App() {
  const [role, setRole] = useState<UserRole>('owner');
  const [oauthConfig, setOauthConfig] = useState<OAuthConfig | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const roleRef = useRef<UserRole>(role);
  roleRef.current = role;

  const checkOAuthSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { user?: PublicUser; token?: string };
      if (data.user) {
        setCurrentUser(data.user);
        if (data.token) setAuthToken(data.token);
      }
    } catch {
      // Unauthenticated or transient network error
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/config', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: OAuthConfig | null) => {
        if (active && data) setOauthConfig(data);
      })
      .catch(() => {
        // Ignore initial config fetch errors
      });

    void checkOAuthSession();

    // Keep Firebase Google sessions synchronized and ID tokens fresh
    const unsubscribe = onIdTokenChanged(auth, async (fbUser) => {
      if (!active || !fbUser || !fbUser.email) return;
      try {
        const idToken = await fbUser.getIdToken();
        if (!active) return;
        setAuthToken(idToken);

        const preferredRole = roleRef.current;
        const displayName = fbUser.displayName || fbUser.email.split('@')[0] || 'VyaparMantra User';
        const defaultBiz =
          preferredRole === 'accountant'
            ? 'Advisory & Tax Practice'
            : preferredRole === 'admin'
              ? 'VyaparMantra Operations'
              : 'My Retail Enterprise';

        let resolvedRole: UserRole = preferredRole;
        if (fbUser.emailVerified) {
          resolvedRole = await ensureFirestoreUserProfile({
            uid: fbUser.uid,
            email: fbUser.email,
            fullName: displayName,
            businessName: defaultBiz,
            role: preferredRole,
          });
        }

        const resp = await fetch('/api/auth/firebase-session', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            role: resolvedRole,
            fullName: displayName,
            businessName: defaultBiz,
          }),
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as { user?: PublicUser };
        if (active && data.user) {
          setCurrentUser(data.user);
        }
      } catch {
        // Ignore transient sync errors; login flow handles explicit feedback
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [checkOAuthSession]);

  const handleLoginSuccess = (user: PublicUser, token: string) => {
    setAuthToken(token);
    setCurrentUser(user);
  };

  const handleLogout = async () => {
    try {
      await signOutFirebase().catch(() => {
        // Ignore if not signed in via Firebase
      });
      const headers: Record<string, string> = {};
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } finally {
      setAuthToken(null);
      setCurrentUser(null);
    }
  };

  if (currentUser) {
    return (
      <ErrorBoundary onSignOut={handleLogout}>
        {currentUser.role === 'owner' && (
          <OwnerDashboard user={currentUser} authToken={authToken} onLogout={handleLogout} />
        )}
        {currentUser.role === 'accountant' && (
          <AccountantDashboard user={currentUser} authToken={authToken} onLogout={handleLogout} />
        )}
        {currentUser.role === 'admin' && (
          <AdminDashboard user={currentUser} authToken={authToken} onLogout={handleLogout} />
        )}
      </ErrorBoundary>
    );
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-[#F7F3FF] via-[#EFE7FF] to-[#E5D7FF] flex items-center justify-center p-4 sm:p-6 lg:p-10">
      {/* Subtle decorative background aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-[#D9C6FF]/45 blur-3xl" />
        <div className="absolute -bottom-28 -right-20 h-[28rem] w-[28rem] rounded-full bg-[#5425B8]/10 blur-3xl" />
      </div>

      {/* Main Rounded Split-Screen Container */}
      <main className="relative z-10 w-full max-w-[1220px] rounded-[28px] border border-white/85 bg-gradient-to-br from-[#FCF9FF] via-[#F5EEFF] to-[#ECE1FF] p-5 sm:p-8 lg:p-10 shadow-[0_24px_64px_-16px_rgba(50,16,120,0.16)]">
        <div className="flex flex-col lg:flex-row lg:items-stretch gap-8 lg:gap-10">
          {/* LEFT SECTION (~60% width): Brand, Benefits, Retail Shop Illustration, Handwritten Tagline */}
          <section
            aria-label="VyaparMantra Overview"
            className="flex w-full lg:w-[59%] flex-col justify-between"
          >
            <div>
              {/* Top Logo & Tagline */}
              <VyaparMantraLogo />

              {/* Main Headline & Supporting Copy */}
              <div className="mt-7 sm:mt-8 max-w-[580px]">
                <h1 className="text-[30px] sm:text-[36px] xl:text-[42px] font-bold leading-[1.16] tracking-tight text-[#171638] text-balance">
                  Grow Your Business with{' '}
                  <span className="text-[#5425B8]">Confidence</span>
                </h1>
                <p className="mt-3 text-[15px] sm:text-[16px] leading-relaxed text-[#4D476E]">
                  Manage Billing, Track Accounts, Analyze Growth — All in One Place!
                </p>
              </div>

              {/* Benefits + Center/Right Retail Shop Illustration */}
              <div className="mt-6 sm:mt-8 grid grid-cols-1 md:grid-cols-12 items-center gap-6">
                <div className="md:col-span-5">
                  <BrandBenefits />
                </div>
                <div className="md:col-span-7 flex items-center justify-center">
                  <RetailShopIllustration />
                </div>
              </div>
            </div>

            {/* Bottom Handwritten-Style Text */}
            <div className="mt-6 pt-2 flex items-center justify-center lg:justify-start">
              <div className="inline-flex flex-col items-center lg:items-start">
                <p className="font-handwriting text-[28px] sm:text-[32px] font-bold leading-none text-[#321078] tracking-wide">
                  Your Business, Our Mantra
                </p>
                <svg
                  viewBox="0 0 210 10"
                  className="mt-1 h-2.5 w-44 text-[#E9AD36]"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 6.5C58 2 142 1.5 207 5.5"
                    stroke="currentColor"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>
          </section>

          {/* RIGHT SECTION (~40% width): White Rounded Login Card */}
          <section
            aria-label="Account Sign In"
            className="flex w-full lg:w-[41%] items-center justify-center"
          >
            <AuthCard
              role={role}
              onRoleChange={setRole}
              oauthConfig={oauthConfig}
              onLoginSuccess={handleLoginSuccess}
              onCheckOAuthSession={checkOAuthSession}
            />
          </section>
        </div>
      </main>
    </div>
  );
}
