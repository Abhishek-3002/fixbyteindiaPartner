import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Eye, EyeOff, Lock, Shield, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';
import { parseJsonResponse } from '../lib/apiClient';
import { INDIAN_STATES, validatePasswordStrength } from '../lib/businessLogic';

const AuthShell: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => (
  <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
    {/* Left Visual Column */}
    <div className="hidden lg:flex lg:col-span-5 relative flex-col justify-between p-10 bg-slate-950 text-white overflow-hidden">
      <img
        src="/src/assets/images/fixbyte_auth_architecture_1797620562142.jpg"
        alt="FIXBYTE INDIA Enterprise Facade"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover opacity-65"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/40" />
      <div className="relative z-10">
        <Link to="/">
          <BrandMark darkText={false} />
        </Link>
      </div>
      <div className="relative z-10 max-w-md">
        <p className="text-xs font-medium text-blue-300 mb-2">Enterprise Operating System</p>
        <h2 className="text-2xl font-bold leading-snug">
          Unified sales, finance, CRM, and delivery governance across India.
        </h2>
        <p className="mt-3 text-sm text-slate-300 leading-relaxed">
          All logins, permission changes, payments, and commission transitions are recorded on the
          server with strict role-based access enforcement.
        </p>
      </div>
    </div>

    {/* Right Form Column */}
    <div className="lg:col-span-7 flex flex-col justify-center px-6 py-12 sm:px-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to home
          </Link>
          <span className="lg:hidden">
            <BrandMark compact />
          </span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>

        <div className="mt-8">{children}</div>
      </div>
    </div>
  </div>
);

// ==================== ONE-TIME SUPER ADMIN SETUP ====================

export const InitialSetupPage: React.FC = () => {
  const navigate = useNavigate();
  const { setSessionToken } = useAuth();
  const [checking, setChecking] = useState(true);
  const [completed, setCompleted] = useState(false);

  const [fullName, setFullName] = useState('Abhishek');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailVerifiedConfirm, setEmailVerifiedConfirm] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Post-setup MFA enrollment state
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaUri, setMfaUri] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [setupToken, setSetupToken] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/setup-status')
      .then((r) => parseJsonResponse<{ setupCompleted?: boolean }>(r))
      .then((parsed) => {
        if (parsed.ok && parsed.data?.setupCompleted) {
          setCompleted(true);
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      setError(strength.message);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/initial-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          phone,
          password,
          confirmPassword,
          emailVerifiedConfirm,
        }),
      });
      const parsed = await parseJsonResponse<{
        token: string;
        mfaEnrollment: { secret: string; otpAuthUri: string };
        error?: string;
      }>(res, 'Setup failed.');
      if (!parsed.ok || !parsed.data) {
        setError(parsed.error || 'Setup failed.');
        if (res.status === 409) setCompleted(true);
        return;
      }
      setSetupToken(parsed.data.token);
      setMfaSecret(parsed.data.mfaEnrollment.secret);
      setMfaUri(parsed.data.mfaEnrollment.otpAuthUri);
      await setSessionToken(parsed.data.token, { mfaRequired: false });
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/mfa/confirm-enroll', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${setupToken}`,
        },
        body: JSON.stringify({ code: mfaCode }),
      });
      const parsed = await parseJsonResponse<{ error?: string }>(res, 'Verification failed.');
      if (!parsed.ok) {
        setError(parsed.error || 'Verification failed.');
        return;
      }
      await setSessionToken(setupToken, { mfaRequired: false });
      navigate('/admin/dashboard');
    } catch {
      setError('Unable to verify MFA code.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <AuthShell title="Checking setup status" subtitle="Verifying initialization lock...">
        <p className="text-sm text-slate-500">Please wait...</p>
      </AuthShell>
    );
  }

  if (completed && !mfaSecret) {
    return (
      <AuthShell
        title="Initial setup locked"
        subtitle="The Super Admin account has already been initialized and this route is permanently disabled."
      >
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-5 text-sm text-slate-600 dark:text-slate-300">
          For security, only one initial Super Admin setup is allowed. Please sign in through the
          Enterprise Admin Portal.
        </div>
        <Link
          to="/admin/login"
          className="mt-6 flex w-full items-center justify-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Go to Admin Login
        </Link>
      </AuthShell>
    );
  }

  if (mfaSecret) {
    return (
      <AuthShell
        title="Enable Super Admin MFA"
        subtitle="Add this secret key to your authenticator app (Google Authenticator / Authy) to protect your Founder account."
      >
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 space-y-2">
          <p className="text-xs font-medium text-slate-500">Manual Setup Key (Base32)</p>
          <p className="font-mono text-sm font-semibold tracking-wider text-slate-900 dark:text-white break-all">
            {mfaSecret}
          </p>
          {mfaUri && (
            <p className="text-xs text-slate-500 break-all pt-1">{mfaUri}</p>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleConfirmMfa} className="mt-6 space-y-4">
          <div>
            <label htmlFor="mfa-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              6-Digit Authenticator Code
            </label>
            <input
              id="mfa-code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-center font-mono text-lg tracking-widest focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || mfaCode.length !== 6}
            className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {submitting ? 'Verifying...' : 'Verify & Activate MFA'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/dashboard')}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
          >
            Continue to Dashboard & Enroll Later
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="One-Time Super Admin Setup"
      subtitle="Claim the Founder / Super Admin account. This route locks permanently after completion."
    >
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSetupSubmit} className="space-y-4">
        <div>
          <label htmlFor="setup-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Founder / Super Admin Full Name
          </label>
          <input
            id="setup-name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div>
          <label htmlFor="setup-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Official Email Address
          </label>
          <input
            id="setup-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="owner@company.in"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div>
          <label htmlFor="setup-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Mobile Number (optional)
          </label>
          <input
            id="setup-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="98XXXXXXXX"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div>
          <label htmlFor="setup-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Password
          </label>
          <div className="relative">
            <input
              id="setup-password"
              type={showPwd ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 pr-10 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            <button
              type="button"
              aria-label={showPwd ? 'Hide password' : 'Show password'}
              onClick={() => setShowPwd((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            At least 10 characters with uppercase, lowercase, number, and symbol.
          </p>
        </div>

        <div>
          <label htmlFor="setup-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Confirm Password
          </label>
          <input
            id="setup-confirm"
            type="password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={emailVerifiedConfirm}
            onChange={(e) => setEmailVerifiedConfirm(e.target.checked)}
            className="mt-0.5 rounded border-slate-300"
          />
          <span>
            I confirm this email belongs to the authorized owner of FIXBYTE INDIA and understand
            that initial setup can only be completed once.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
        >
          <Shield className="w-4 h-4" aria-hidden="true" />
          {submitting ? 'Initializing...' : 'Initialize Super Admin'}
        </button>
      </form>
    </AuthShell>
  );
};

// ==================== ENTERPRISE LOGIN PAGE ====================

export const LoginPage: React.FC<{ portal?: 'staff' | 'admin' }> = ({ portal = 'staff' }) => {
  const navigate = useNavigate();
  const { setSessionToken, signInWithGoogle, token } = useAuth();
  const [setupOpen, setSetupOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // MFA challenge state
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  // Forgot password mode
  const [mode, setMode] = useState<'login' | 'forgot'>('login');

  useEffect(() => {
    fetch('/api/auth/setup-status')
      .then((r) => parseJsonResponse<{ setupCompleted?: boolean }>(r))
      .then((parsed) => {
        if (parsed.ok && parsed.data) setSetupOpen(!parsed.data.setupCompleted);
      })
      .catch(() => {});
  }, []);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, rememberMe, portal }),
      });
      const parsed = await parseJsonResponse<{
        token?: string;
        mfaRequired?: boolean;
        redirectTo?: string;
        error?: string;
      }>(res, 'Invalid credentials.');
      if (!parsed.ok || !parsed.data?.token) {
        setError(parsed.error || 'Invalid credentials.');
        return;
      }
      if (parsed.data.mfaRequired) {
        setMfaChallengeToken(parsed.data.token);
        await setSessionToken(parsed.data.token, { mfaRequired: true });
        return;
      }
      await setSessionToken(parsed.data.token, { mfaRequired: false });
      navigate(parsed.data.redirectTo || '/admin/dashboard');
    } catch {
      setError('Unable to reach server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      const out = await signInWithGoogle();
      if (out.mfaRequired) {
        setMfaChallengeToken(out.token);
        return;
      }
      navigate(out.redirectTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const activeTok = mfaChallengeToken || token;
      const res = await fetch('/api/auth/mfa/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
        body: JSON.stringify({ code: mfaCode }),
      });
      const parsed = await parseJsonResponse<{ redirectTo?: string; error?: string }>(
        res,
        'Invalid 6-digit code.',
      );
      if (!parsed.ok) {
        setError(parsed.error || 'Invalid 6-digit code.');
        return;
      }
      await setSessionToken(activeTok, { mfaRequired: false });
      navigate(parsed.data?.redirectTo || '/admin/dashboard');
    } catch {
      setError('Unable to verify code.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const parsed = await parseJsonResponse<{ message?: string; error?: string }>(
        res,
        'Unable to process request.',
      );
      if (!parsed.ok) setError(parsed.error || 'Unable to process request.');
      else setInfo(parsed.data?.message || 'Password reset request submitted.');
    } catch {
      setError('Unable to reach server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const compactFooter = (
    <footer className="mt-6 text-center space-y-2">
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <Link to="/help-support" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
          Help &amp; Support
        </Link>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
        <Link to="/contact" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
          Contact Us
        </Link>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
        <Link to="/privacy-policy" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
          Privacy Policy
        </Link>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
        <Link to="/terms" className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
          Terms &amp; Conditions
        </Link>
      </div>
      <p className="text-[11px] text-slate-400 dark:text-slate-500">
        FIXBYTE INDIA · © {new Date().getFullYear()} All rights reserved.
      </p>
    </footer>
  );

  if (mfaChallengeToken) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F7FB] dark:bg-slate-950 px-4 py-10 text-slate-900 dark:text-slate-100">
        <div className="w-full max-w-[420px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-sm">
          <div className="flex flex-col items-center text-center mb-6">
            <BrandMark />
            <p className="mt-2 text-[11px] font-semibold tracking-[0.16em] text-blue-700 dark:text-blue-400 uppercase">
              Security Verification
            </p>
            <h1 className="mt-2 text-xl font-bold tracking-tight">Two-Factor Code</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Enter the 6-digit code from your authenticator app.
            </p>
          </div>
          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          <form onSubmit={handleVerifyMfa} className="space-y-4">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              aria-label="6-digit authenticator code"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-3 text-center font-mono text-xl tracking-[0.4em] focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            <button
              type="submit"
              disabled={loading || mfaCode.length !== 6}
              className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify & Continue'}
            </button>
          </form>
        </div>
        {compactFooter}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F7FB] dark:bg-slate-950 px-4 py-10 text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-[420px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-sm">
        <div className="flex flex-col items-center text-center mb-6">
          <BrandMark />
          <p className="mt-2.5 text-[11px] font-semibold tracking-[0.18em] text-blue-700 dark:text-blue-400 uppercase">
            {portal === 'admin' ? 'ADMIN WORKSPACE' : 'STAFF WORKSPACE'}
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {mode === 'forgot'
              ? 'Forgot Password'
              : portal === 'admin'
                ? 'Admin Login'
                : 'Staff Login'}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {mode === 'forgot'
              ? 'Enter your registered email to request a password reset.'
              : 'Sign in with your authorized FIXBYTE INDIA credentials.'}
          </p>
        </div>

        {setupOpen && (
          <div className="mb-4 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3 text-xs text-blue-900 dark:text-blue-200">
            First-time setup pending.{' '}
            <Link to="/admin/initial-setup" className="font-semibold underline">
              Initialize Super Admin
            </Link>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{info}</span>
          </div>
        )}

        {mode === 'forgot' ? (
          <form onSubmit={handleForgot} className="space-y-4">
            <div>
              <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Registered Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.in"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {loading ? 'Submitting...' : 'Send Reset Instructions'}
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setInfo(null);
                setMode('login');
              }}
              className="w-full text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-blue-700"
            >
              Back to {portal === 'admin' ? 'Admin Login' : 'Staff Login'}
            </button>
          </form>
        ) : (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Registered Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.in"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-10 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 accent-blue-700"
                />
                Remember Me
              </label>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setInfo(null);
                  setMode('forgot');
                }}
                className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
              >
                Forgot Password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogle}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Sign in with Google
            </button>

            <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              Authorized staff accounts only. No public account creation.
            </p>
          </form>
        )}

        {/* Separate Super Admin Access Button */}
        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <Link
            to="/super-admin/login"
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B192C] dark:bg-slate-800 px-4 py-2.5 text-xs font-bold tracking-wider text-white hover:bg-slate-800 dark:hover:bg-slate-700 uppercase"
          >
            <Shield className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
            SUPER ADMIN LOGIN
          </Link>
          <div className="text-center text-[11px] text-slate-400">
            {portal === 'admin' ? (
              <Link to="/staff/login" className="hover:text-blue-700 dark:hover:text-blue-400">
                Switch to Staff Login
              </Link>
            ) : (
              <Link to="/admin/login" className="hover:text-blue-700 dark:hover:text-blue-400">
                Admin &amp; Manager Login
              </Link>
            )}
          </div>
        </div>
      </div>

      {compactFooter}
    </div>
  );
};

// ==================== PUBLIC STAFF APPLICATION ====================

export const StaffApplyPage: React.FC = () => {
  const [form, setForm] = useState({
    fullName: '',
    mobile: '',
    email: '',
    state: 'Maharashtra',
    city: '',
    address: '',
    preferredWorkType: 'Sales Partner',
    experience: '',
    skills: '',
    communicationLanguage: 'English, Hindi',
    resumeUrl: '',
    reasonForJoining: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appCode, setAppCode] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const parsed = await parseJsonResponse<{
        application?: { applicationCode: string };
        error?: string;
      }>(res, 'Application could not be submitted.');
      if (!parsed.ok || !parsed.data?.application) {
        setError(parsed.error || 'Application could not be submitted.');
        return;
      }
      setAppCode(parsed.data.application.applicationCode);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-6">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center justify-between">
          <Link to="/">
            <BrandMark />
          </Link>
          <Link to="/admin/login" className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">
            Staff Login
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          {appCode ? (
            <div className="text-center py-8">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">Application Received</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Reference ID: <span className="font-mono font-semibold text-slate-900 dark:text-white">{appCode}</span>
              </p>
              <p className="mt-2 text-xs text-slate-500 max-w-md mx-auto">
                All applications require Admin review and approval before account activation and rules acceptance.
              </p>
              <Link
                to="/"
                className="mt-6 inline-block rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Return Home
              </Link>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-bold tracking-tight">PAN-India Staff & Partner Application</h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Applications are reviewed by FIXBYTE INDIA administration. Independent Sales Partners and full-time employees are onboarded separately.
              </p>

              {error && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Full Name *</label>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Mobile Number *</label>
                  <input
                    required
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Preferred Work Type *</label>
                  <select
                    value={form.preferredWorkType}
                    onChange={(e) => setForm({ ...form, preferredWorkType: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option>Sales Partner</option>
                    <option>Sales Executive</option>
                    <option>Field Sales Executive</option>
                    <option>Developer</option>
                    <option>Support Executive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">State *</label>
                  <select
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">City *</label>
                  <input
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Full Address *</label>
                  <input
                    required
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Experience *</label>
                  <input
                    required
                    placeholder="e.g., 2 years B2B sales"
                    value={form.experience}
                    onChange={(e) => setForm({ ...form, experience: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Communication Languages *</label>
                  <input
                    required
                    value={form.communicationLanguage}
                    onChange={(e) => setForm({ ...form, communicationLanguage: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Key Skills *</label>
                  <input
                    required
                    placeholder="e.g., Cold calling, React, Design"
                    value={form.skills}
                    onChange={(e) => setForm({ ...form, skills: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Resume / Portfolio URL (optional)</label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={form.resumeUrl}
                    onChange={(e) => setForm({ ...form, resumeUrl: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Why do you want to join FIXBYTE INDIA? *</label>
                  <textarea
                    required
                    rows={3}
                    value={form.reasonForJoining}
                    onChange={(e) => setForm({ ...form, reasonForJoining: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    {submitting ? 'Submitting Application...' : 'Submit Application'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ==================== INVITATION ACCEPTANCE ====================

export const InviteAcceptPage: React.FC = () => {
  const { token } = useParams();
  const [invite, setInvite] = useState<{ fullName: string; email: string; roleCode: string; workerType: string } | null>(null);
  const [rules, setRules] = useState<Array<{ ruleNumber: number; title: string; content: string }>>([]);
  const [password, setPassword] = useState('');
  const [acceptRules, setAcceptRules] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneCode, setDoneCode] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/public/invite/${token}`)
      .then((r) =>
        parseJsonResponse<{
          invitation?: { fullName: string; email: string; roleCode: string; workerType: string };
          error?: string;
        }>(r, 'Could not verify invitation link.'),
      )
      .then((parsed) => {
        if (!parsed.ok) setError(parsed.error || 'Could not verify invitation link.');
        else if (parsed.data?.invitation) setInvite(parsed.data.invitation);
      })
      .catch(() => setError('Unable to reach server.'));
    fetch('/api/public/rules')
      .then((r) =>
        parseJsonResponse<{ rules?: Array<{ ruleNumber: number; title: string; content: string }> }>(r),
      )
      .then((parsed) => {
        if (parsed.ok && parsed.data?.rules) setRules(parsed.data.rules);
      })
      .catch(() => {});
  }, [token]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch(`/api/public/invite/${token}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, acceptRules }),
      });
      const parsed = await parseJsonResponse<{ staffCode?: string; error?: string }>(
        res,
        'Could not activate account.',
      );
      if (!parsed.ok || !parsed.data?.staffCode) {
        setError(parsed.error || 'Could not activate account.');
      } else {
        setDoneCode(parsed.data.staffCode);
      }
    } catch {
      setError('Unable to reach server. Please try again.');
    }
  };

  return (
    <AuthShell
      title={doneCode ? 'Account Activated' : 'Accept Staff Invitation'}
      subtitle={
        doneCode
          ? `Your unique Staff ID is ${doneCode}.`
          : invite
            ? `Welcome ${invite.fullName}. Set your password and accept the company agreement.`
            : 'Verifying invitation link...'
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>
      )}
      {doneCode ? (
        <Link
          to="/admin/login"
          className="flex w-full justify-center rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Proceed to Sign In
        </Link>
      ) : (
        invite && (
          <form onSubmit={handleAccept} className="space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-3 text-xs">
              <p className="font-semibold">{invite.email}</p>
              <p className="text-slate-500 mt-0.5">{invite.roleCode} · {invite.workerType}</p>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Create Strong Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>
            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
              {rules.map((r) => (
                <div key={r.ruleNumber}>
                  <strong className="text-slate-900 dark:text-slate-200">{r.ruleNumber}. {r.title}:</strong> {r.content}
                </div>
              ))}
            </div>
            <label className="flex items-start gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={acceptRules} onChange={(e) => setAcceptRules(e.target.checked)} className="mt-0.5" />
              <span>I accept the FIXBYTE INDIA Staff Rules & Agreement.</span>
            </label>
            <button type="submit" className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800">
              Activate Account
            </button>
          </form>
        )
      )}
    </AuthShell>
  );
};
