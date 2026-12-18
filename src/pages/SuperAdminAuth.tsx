import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldAlert, ShieldCheck, KeyRound, Lock, ArrowLeft, AlertCircle } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';
import { parseJsonResponse } from '../lib/apiClient';

export const AccessDeniedPage: React.FC<{
  title?: string;
  message?: string;
  loginHref?: string;
  loginLabel?: string;
}> = ({
  title = 'Access Denied',
  message = 'You do not have permission to access this protected FIXBYTE INDIA control center.',
  loginHref = '/staff/login',
  loginLabel = 'Go to Staff Login',
}) => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 text-slate-900 dark:text-slate-100">
    <div className="max-w-md w-full rounded-xl border border-red-200 dark:border-red-900/70 bg-white dark:bg-slate-900 p-8 text-center">
      <div className="mx-auto mb-4 w-12 h-12 rounded-full bg-red-50 dark:bg-red-950/60 flex items-center justify-center text-red-600 dark:text-red-400">
        <ShieldAlert className="w-6 h-6" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{message}</p>
      <div className="mt-6 flex flex-col gap-2.5">
        <Link
          to={loginHref}
          className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          {loginLabel}
        </Link>
        <Link
          to="/staff/login"
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Back to Staff Login
        </Link>
      </div>
    </div>
  </div>
);

/**
 * Exclusive Super Admin / Founder Authentication Portal (/super-admin/login)
 * - Google OAuth ONLY (no password login, no public registration)
 * - Server verifies Google ID token, immutable Founder UUID & Google UID, and active role
 * - Mandatory TOTP MFA enrollment/verification before granting control center access
 */
export const SuperAdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { signInFounderWithGoogle, setSessionToken, token, user } = useAuth();
  const [status, setStatus] = useState<{
    initialized: boolean;
    googleOAuthRequired: boolean;
    mfaRequired: boolean;
    googleIdentityBound: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // MFA step state
  const [stage, setStage] = useState<'google' | 'enroll' | 'verify'>('google');
  const [activeToken, setActiveToken] = useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaUri, setMfaUri] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  useEffect(() => {
    fetch('/api/auth/super-admin/status')
      .then((r) =>
        parseJsonResponse<{
          initialized: boolean;
          googleOAuthRequired: boolean;
          mfaRequired: boolean;
          googleIdentityBound: boolean;
        }>(r),
      )
      .then((parsed) => {
        if (parsed.ok && parsed.data) setStatus(parsed.data);
      })
      .catch(() => {});
  }, []);

  // If a non-Super Admin signed-in staff user opens /super-admin/login, warn explicitly
  const isWrongRoleSignedIn = Boolean(user && user.roleCode !== 'SUPER_ADMIN');

  const startEnrollment = async (sessionTok: string) => {
    const res = await fetch('/api/auth/mfa/enroll', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessionTok}` },
    });
    const parsed = await parseJsonResponse<{
      secret?: string;
      otpAuthUri?: string;
      error?: string;
    }>(res, 'Could not start MFA enrollment.');
    if (!parsed.ok || !parsed.data?.secret) {
      throw new Error(parsed.error || 'Could not start MFA enrollment.');
    }
    setMfaSecret(parsed.data.secret);
    setMfaUri(parsed.data.otpAuthUri ?? null);
    setStage('enroll');
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const result = await signInFounderWithGoogle();
      setActiveToken(result.token);
      if (result.mfaEnrollmentRequired) {
        await startEnrollment(result.token);
      } else if (result.mfaRequired) {
        setStage('verify');
      } else {
        navigate('/super-admin/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Access Denied.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const tok = activeToken || token;
      const res = await fetch('/api/auth/mfa/confirm-enroll', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ code: mfaCode }),
      });
      const parsed = await parseJsonResponse<{ error?: string }>(
        res,
        'Invalid 6-digit authenticator code.',
      );
      if (!parsed.ok) {
        setError(parsed.error || 'Invalid 6-digit authenticator code.');
        return;
      }
      await setSessionToken(tok, { mfaRequired: false });
      navigate('/super-admin/dashboard');
    } catch {
      setError('Unable to verify MFA enrollment.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const tok = activeToken || token;
      const res = await fetch('/api/auth/mfa/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ code: mfaCode }),
      });
      const parsed = await parseJsonResponse<{ error?: string }>(
        res,
        'Invalid 6-digit verification code.',
      );
      if (!parsed.ok) {
        setError(parsed.error || 'Invalid 6-digit verification code.');
        return;
      }
      await setSessionToken(tok, { mfaRequired: false });
      navigate('/super-admin/dashboard');
    } catch {
      setError('Unable to verify MFA code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#07111E] text-white">
      <div className="hidden lg:flex lg:col-span-5 relative flex-col justify-between p-10 overflow-hidden border-r border-slate-800/80">
        <img
          src="/src/assets/images/fixbyte_auth_architecture_1797620562142.jpg"
          alt="FIXBYTE INDIA Sovereign Control Center"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07111E] via-[#07111E]/75 to-[#07111E]/60" />
        <div className="relative z-10">
          <Link to="/staff/login">
            <BrandMark darkText={false} />
          </Link>
        </div>
        <div className="relative z-10 max-w-md space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-300 tracking-wider uppercase">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            Founder-Only Access Boundary
          </div>
          <h2 className="text-2xl font-bold leading-snug">
            Enterprise Super Admin Control Center
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Restricted strictly to the pre-authorized Founder Google account verified server-side
            against the immutable Founder UUID, active database role, and mandatory TOTP MFA.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-2 text-xs text-slate-300">
            <div className="rounded-lg border border-slate-700/80 bg-slate-900/60 p-3">
              <p className="font-semibold text-white">Google OAuth Only</p>
              <p className="text-slate-400 mt-0.5">No password form or public signup</p>
            </div>
            <div className="rounded-lg border border-slate-700/80 bg-slate-900/60 p-3">
              <p className="font-semibold text-white">Mandatory MFA</p>
              <p className="text-slate-400 mt-0.5">Verified on every privileged session</p>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 flex flex-col justify-center px-6 py-12 sm:px-12 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between">
            <Link
              to="/staff/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Staff Login
            </Link>
            <div className="flex items-center gap-3 text-xs">
              <Link to="/admin/login" className="text-slate-500 hover:text-blue-700">Admin Login</Link>
            </div>
          </div>

          <h1 className="text-2xl font-bold tracking-tight">
            {stage === 'enroll'
              ? 'Enroll Mandatory Founder MFA'
              : stage === 'verify'
                ? 'Verify Founder MFA'
                : 'Super Admin Sign In'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {stage === 'enroll'
              ? 'Scan or copy the Base32 key into Google Authenticator or Authy, then confirm your 6-digit code.'
              : stage === 'verify'
                ? 'Google identity verified. Enter your 6-digit authenticator code to unlock the Control Center.'
                : 'Authenticate exclusively with the authorized Founder Google account.'}
          </p>

          {isWrongRoleSignedIn && stage === 'google' && (
            <div className="mt-5 flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs text-amber-800 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                You are currently signed in with a non-Super Admin account ({user?.roleCode}). Staff
                and normal Admins cannot access Super Admin controls.
              </span>
            </div>
          )}

          {error && (
            <div className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {stage === 'google' && (
            <div className="mt-8 space-y-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Authority Lock</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 text-right">
                    {status?.initialized ? 'Active & Immutable' : 'Checking...'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Google Identity Binding</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                    {status?.googleIdentityBound ? 'UID Locked' : 'Binds on First Sign-In'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Multi-Factor Authentication</span>
                  <span className="font-semibold text-blue-700 dark:text-blue-400 text-right">Mandatory</span>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg bg-[#0B192C] dark:bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-800 disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                {loading ? 'Verifying Google identity...' : 'Continue with Authorized Founder Google'}
              </button>

              <p className="text-[11px] text-center text-slate-500 leading-relaxed">
                Unauthorized Gmail accounts, staff sessions, and normal Admins are automatically
                rejected and logged in the Security Center. Public Super Admin registration is disabled.
              </p>
            </div>
          )}

          {stage === 'enroll' && mfaSecret && (
            <form onSubmit={handleConfirmEnroll} className="mt-6 space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 space-y-1.5">
                <p className="text-xs font-medium text-slate-500">Manual Authenticator Key (Base32)</p>
                <p className="font-mono text-sm font-semibold tracking-wider break-all">{mfaSecret}</p>
                {mfaUri && <p className="text-[11px] text-slate-500 break-all pt-1">{mfaUri}</p>}
              </div>
              <div>
                <label htmlFor="sa-mfa-enroll" className="block text-xs font-medium mb-1.5">
                  6-Digit Authenticator Code
                </label>
                <input
                  id="sa-mfa-enroll"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-center font-mono text-xl tracking-[0.4em]"
                />
              </div>
              <button
                type="submit"
                disabled={loading || mfaCode.length !== 6}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Activating MFA...' : 'Activate MFA & Enter Control Center'}
              </button>
            </form>
          )}

          {stage === 'verify' && (
            <form onSubmit={handleVerifyMfa} className="mt-6 space-y-4">
              <div>
                <label htmlFor="sa-mfa-verify" className="block text-xs font-medium mb-1.5">
                  6-Digit Verification Code
                </label>
                <input
                  id="sa-mfa-verify"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-center font-mono text-xl tracking-[0.4em]"
                />
              </div>
              <button
                type="submit"
                disabled={loading || mfaCode.length !== 6}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Verifying...' : 'Verify & Unlock Super Admin'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
