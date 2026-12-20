import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BrandMark from '../components/BrandMark';
import GoogleSignInButton from '../components/GoogleSignInButton';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { COUNTRIES, CURRENCIES } from '../lib/constants';

export default function RegisterPage() {
  const { register, loginWithGoogle } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const browserTz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  })();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [country, setCountry] = useState('US');
  const [preferredCurrency, setPreferredCurrency] = useState('USD');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const cleaned = username.trim().replace(/^@+/, '');
    if (!cleaned) {
      setUsernameStatus(null);
      return;
    }
    const timer = setTimeout(() => {
      api
        .checkUsername(cleaned)
        .then((res) => setUsernameStatus(res))
        .catch(() => setUsernameStatus(null));
    }, 280);
    return () => clearTimeout(timer);
  }, [username]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirmation password do not match.');
      return;
    }

    setLoading(true);
    try {
      await register({
        full_name: fullName.trim(),
        username: username.trim() ? username.trim().replace(/^@+/, '') : null,
        email: email.trim(),
        password,
        confirm_password: confirmPassword,
        country,
        preferred_currency: preferredCurrency,
        timezone: browserTz,
      });
      toast.success('Your SLATE account is ready!');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSuccess = async (googlePayload) => {
    setError('');
    setLoading(true);
    try {
      const body =
        typeof googlePayload === 'string'
          ? {
              credential: googlePayload,
              country,
              preferred_currency: preferredCurrency,
              timezone: browserTz,
            }
          : {
              ...googlePayload,
              country,
              preferred_currency: preferredCurrency,
              timezone: browserTz,
            };
      await loginWithGoogle(body);
      toast.success('Signed in with Google!');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 dark:bg-navy-950">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-[120px] dark:bg-emerald-500/15" />

      <div className="relative z-10 w-full max-w-lg">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link to="/" className="transition hover:opacity-90">
            <BrandMark size={42} />
          </Link>
          <h1 className="mt-5 text-[26px] font-bold tracking-tight text-slate-900 dark:text-white">
            Create your SLATE account
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Start splitting expenses fairly across any country and currency.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white/90 p-6 shadow-elevated backdrop-blur-xl sm:p-8 dark:border-slate-800/90 dark:bg-navy-900/90">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {error}
              </div>
            )}

            <div>
              <label className="slate-label">Full Name</label>
              <input
                className="slate-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Rivera"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="slate-label">Unique Username (optional)</label>
                {usernameStatus && (
                  <span
                    className={`mb-1.5 text-[11px] font-semibold ${
                      usernameStatus.available
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {usernameStatus.available
                      ? `@${usernameStatus.username} available`
                      : usernameStatus.reason}
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-2.5 text-sm font-semibold text-slate-400">
                  @
                </span>
                <input
                  className="slate-input pl-8"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                  placeholder="alex_rivera (auto-created if blank)"
                  maxLength={30}
                />
              </div>
            </div>

            <div>
              <label className="slate-label">Email Address</label>
              <input
                type="email"
                className="slate-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="slate-label">Password</label>
                <input
                  type="password"
                  className="slate-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  autoComplete="new-password"
                  required
                />
              </div>
              <div>
                <label className="slate-label">Confirm Password</label>
                <input
                  type="password"
                  className="slate-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  autoComplete="new-password"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="slate-label">Country</label>
                <select
                  className="slate-input"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="slate-label">Preferred Currency</label>
                <select
                  className="slate-input"
                  value={preferredCurrency}
                  onChange={(e) => setPreferredCurrency(e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button type="submit" className="btn-primary w-full py-3" disabled={loading}>
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <div className="mt-5">
            <GoogleSignInButton
              label="Continue with Google"
              onSuccess={handleGoogleSuccess}
              onError={(msg) => setError(msg)}
            />
          </div>

          <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
            >
              Sign in
            </Link>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400 dark:text-slate-500">
          By creating an account, you agree to our{' '}
          <Link to="/privacy" className="underline hover:text-slate-600 dark:hover:text-slate-300">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
