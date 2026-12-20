import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useTheme } from '../context/ThemeContext';

const GSI_SCRIPT_ID = 'google-identity-services-script';

function loadGsiScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) {
      resolve();
      return;
    }
    const existing = document.getElementById(GSI_SCRIPT_ID);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In')));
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

export default function GoogleSignInButton({ onSuccess, onError, text = 'continue_with' }) {
  const { isDark } = useTheme();
  const wrapperRef = useRef(null);
  const containerRef = useRef(null);
  const [clientId, setClientId] = useState(import.meta.env.VITE_GOOGLE_CLIENT_ID || '');
  const [configured, setConfigured] = useState(Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID));
  const [loaded, setLoaded] = useState(false);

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

  useEffect(() => {
    if (!configured || !clientId || !containerRef.current) return;
    let cancelled = false;

    const render = () => {
      if (cancelled || !window.google?.accounts?.id || !containerRef.current) return;
      const measured = wrapperRef.current?.clientWidth || 360;
      const width = Math.max(240, Math.min(400, Math.floor(measured)));
      containerRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response?.credential) {
            onSuccess?.(response.credential);
          } else {
            onError?.('Google Sign-In did not return a credential.');
          }
        },
      });
      window.google.accounts.id.renderButton(containerRef.current, {
        theme: isDark ? 'filled_black' : 'outline',
        size: 'large',
        shape: 'rectangular',
        logo_alignment: 'center',
        text,
        width,
      });
    };

    loadGsiScript()
      .then(render)
      .catch(() => {
        if (!cancelled) onError?.('Could not load Google Sign-In script.');
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured, clientId, isDark, text]);

  if (!loaded || !configured) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div className="relative flex items-center py-0.5">
        <div className="flex-grow border-t border-slate-200 dark:border-slate-700/80" />
        <span className="mx-3 shrink-0 text-[11px] font-semibold uppercase tracking-widest text-slate-400">
          or
        </span>
        <div className="flex-grow border-t border-slate-200 dark:border-slate-700/80" />
      </div>
      <div ref={wrapperRef} className="flex w-full justify-center">
        {/* style colorScheme: 'normal' eliminates Chrome's opaque white backdrop behind Google's iframe in dark mode */}
        <div
          className="flex h-[40px] w-full items-center justify-center overflow-hidden rounded-lg border border-slate-300/80 bg-white shadow-sm dark:border-slate-700 dark:bg-[#131314]"
          style={{ colorScheme: 'normal' }}
        >
          <div ref={containerRef} className="flex items-center justify-center" />
        </div>
      </div>
    </div>
  );
}
