import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { OAuthConfig, UserRole } from '../types/auth';

interface SocialAuthButtonsProps {
  role: UserRole;
  oauthConfig: OAuthConfig | null;
  onAuthenticated: () => Promise<void>;
}

export function SocialAuthButtons({
  role,
  oauthConfig,
  onAuthenticated,
}: SocialAuthButtonsProps) {
  const [activeProvider, setActiveProvider] = useState<'google' | 'microsoft' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const showGoogle = Boolean(oauthConfig?.googleConfigured);
  const showMicrosoft = Boolean(oauthConfig?.microsoftConfigured);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setActiveProvider(null);
        setNotice(null);
        await onAuthenticated();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setActiveProvider(null);
        setNotice(
          typeof event.data.error === 'string'
            ? event.data.error
            : 'Social sign-in could not be completed.',
        );
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onAuthenticated]);

  // Keep Google and Microsoft buttons hidden until OAuth credentials are configured
  if (!showGoogle && !showMicrosoft) {
    return null;
  }

  const handleServerOAuth = async (provider: 'google' | 'microsoft') => {
    setNotice(null);
    setActiveProvider(provider);
    try {
      const response = await fetch(
        `/api/auth/oauth/url?provider=${encodeURIComponent(provider)}&role=${encodeURIComponent(role)}`,
        { credentials: 'include' },
      );
      const data = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        setActiveProvider(null);
        setNotice(data.error || 'Unable to start social authentication.');
        return;
      }

      const popup = window.open(data.url, 'vyaparmantra_oauth', 'width=560,height=680');
      if (!popup) {
        setActiveProvider(null);
        setNotice('Popup was blocked by your browser. Please allow popups and try again.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setActiveProvider(null);
        await onAuthenticated();
      }, 500);
    } catch {
      setActiveProvider(null);
      setNotice('Network error while connecting to authentication service.');
    }
  };

  return (
    <div className="space-y-3">
      {/* OR Divider */}
      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[#E6DDFB]" />
        <span className="mx-3 shrink-0 text-[12px] font-semibold tracking-wider text-[#8882A8]">
          OR
        </span>
        <div className="flex-grow border-t border-[#E6DDFB]" />
      </div>

      {/* Continue with Google (only rendered when Google OAuth is configured) */}
      {showGoogle && (
        <button
          type="button"
          onClick={() => void handleServerOAuth('google')}
          disabled={activeProvider !== null}
          className="flex min-h-[44px] w-full items-center justify-center gap-3 rounded-xl border border-[#E2D9F8] bg-white px-4 py-2.5 text-[14px] font-semibold text-[#171638] transition-all duration-150 hover:border-[#C5B3F3] hover:bg-[#FAF7FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
        >
          {activeProvider === 'google' ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#5425B8]" aria-hidden="true" />
          ) : (
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0 0 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.62H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.11Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.11C6.23 6.89 8.88 4.78 12 4.78Z"
              />
            </svg>
          )}
          <span>Continue with Google</span>
        </button>
      )}

      {/* Continue with Microsoft (only rendered when Microsoft OAuth is configured) */}
      {showMicrosoft && (
        <button
          type="button"
          onClick={() => void handleServerOAuth('microsoft')}
          disabled={activeProvider !== null}
          className="flex min-h-[44px] w-full items-center justify-center gap-3 rounded-xl border border-[#E2D9F8] bg-white px-4 py-2.5 text-[14px] font-semibold text-[#171638] transition-all duration-150 hover:border-[#C5B3F3] hover:bg-[#FAF7FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
        >
          {activeProvider === 'microsoft' ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#5425B8]" aria-hidden="true" />
          ) : (
            <svg viewBox="0 0 21 21" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
              <rect x="1" y="1" width="9" height="9" fill="#F25022" />
              <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
              <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
              <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
            </svg>
          )}
          <span>Continue with Microsoft</span>
        </button>
      )}

      {notice && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#E9AD36]/45 bg-[#FFF9EC] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#6E4D08]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C48814]" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
    </div>
  );
}
