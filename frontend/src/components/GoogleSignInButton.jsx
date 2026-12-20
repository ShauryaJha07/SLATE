import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

const GSI_SCRIPT_ID = 'google-identity-services-script';

function loadGsiScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const existing = document.getElementById(GSI_SCRIPT_ID);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.id = GSI_SCRIPT_ID;
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Sign-In'));
    document.head.appendChild(script);
  });
}

function GoogleIcon() {
  return (
    <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export default function GoogleSignInButton({
  onSuccess,
  onError,
  label = 'Continue with Google',
}) {
  const tokenClientRef = useRef(null);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;

  const [clientId, setClientId] = useState(import.meta.env.VITE_GOOGLE_CLIENT_ID || '');
  const [configured, setConfigured] = useState(Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID));
  const [loaded, setLoaded] = useState(false);
  const [sdkReady, setSdkReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getAuthProviders()
      .then((res) => {
        if (!active) return;
        const id = res?.google_client_id || import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
        setClientId(id);
        setConfigured(Boolean(id));
      })
      .catch(() => {
        if (!active) return;
        setConfigured(Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID));
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Pre-initialize Google's tokenClient so handleClick() opens the popup SYNCHRONOUSLY (never blocked by Chrome!)
  useEffect(() => {
    if (!configured || !clientId) return;
    let cancelled = false;

    loadGsiScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.oauth2) return;
        tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: 'openid email profile',
          callback: (response) => {
            setBusy(false);
            if (response?.error) {
              if (response.error !== 'popup_closed_by_user' && response.error !== 'access_denied') {
                onErrorRef.current?.(`Google Sign-In failed (${response.error}). Please try again.`);
              }
              return;
            }
            if (response?.access_token) {
              onSuccessRef.current?.({ access_token: response.access_token });
            } else {
              onErrorRef.current?.('Google Sign-In did not return a valid token.');
            }
          },
          error_callback: (err) => {
            setBusy(false);
            if (err?.type === 'popup_closed') return;
            if (err?.type === 'popup_failed_to_open') {
              onErrorRef.current?.(
                'Browser blocked the Google popup. Please allow popups for this site and click again.'
              );
              return;
            }
            onErrorRef.current?.(
              `Google Sign-In could not start${err?.type ? ` (${err.type})` : ''}. Please try again.`
            );
          },
        });
        setSdkReady(true);
      })
      .catch(() => {
        if (!cancelled) setSdkReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, [configured, clientId]);

  // Synchronous click handler preserves the browser user-gesture token required for popups!
  const handleClick = () => {
    if (busy) return;
    if (!tokenClientRef.current) {
      onErrorRef.current?.('Google Sign-In is still loading. Please try again in a second.');
      return;
    }
    setBusy(true);
    try {
      tokenClientRef.current.requestAccessToken({ prompt: 'select_account' });
    } catch {
      setBusy(false);
      onErrorRef.current?.('Could not open Google Sign-In popup. Please try again.');
    }
  };

  if (!loaded || !configured) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div className="relative flex items-center py-0.5">
        <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
        <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-widest text-slate-400 dark:text-slate-500">
          or continue with
        </span>
        <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
      </div>

      <button
        type="button"
        onClick={handleClick}
        disabled={busy || !sdkReady}
        className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300/90 bg-white px-4 text-sm font-semibold text-slate-800 shadow-sm transition-all duration-150 hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700/90 dark:bg-navy-800/80 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-navy-800"
      >
        {busy ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
        ) : (
          <GoogleIcon />
        )}
        <span>{busy ? 'Opening Google...' : label}</span>
      </button>
    </div>
  );
}
