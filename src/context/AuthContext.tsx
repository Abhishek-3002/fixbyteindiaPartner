import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { hasPermission, type PermissionCode } from '../lib/businessLogic';
import { signInWithGooglePopup, firebaseLogOut } from '../lib/firebase';

export interface PortalUser {
  id: string;
  staffCode: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  roleCode: string;
  departmentId: string | null;
  workerType: string;
  status: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  mfaVerifiedInSession: boolean;
  authMethod?: string;
  sessionId: string;
  agreementAcceptedVersion: number | null;
  overrides: Array<{ permissionCode: string; granted: boolean }>;
}

interface AuthContextValue {
  user: PortalUser | null;
  token: string | null;
  loading: boolean;
  mfaRequired: boolean;
  latestRuleVersion: number;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setSessionToken: (token: string | null, opts?: { mfaRequired?: boolean }) => Promise<void>;
  refreshUser: () => Promise<void>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
  signInWithGoogle: () => Promise<{ mfaRequired: boolean; redirectTo: string }>;
  signInFounderWithGoogle: () => Promise<{
    token: string;
    mfaRequired: boolean;
    mfaEnrollmentRequired: boolean;
    redirectTo: string;
  }>;
  logout: () => Promise<void>;
  can: (permission: PermissionCode) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Keep auth bearer token strictly in JS/React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PortalUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [latestRuleVersion, setLatestRuleVersion] = useState(1);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('fixbyte_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem('fixbyte_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const fetchMe = useCallback(async (activeToken: string | null) => {
    if (!activeToken) {
      setUser(null);
      setMfaRequired(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (!res.ok) {
        setUser(null);
        setToken(null);
        setMfaRequired(false);
        return;
      }
      const data = await res.json();
      setUser(data.user);
      setMfaRequired(Boolean(data.mfaRequired));
      setLatestRuleVersion(Number(data.latestRuleVersion ?? 1));
    } catch {
      setUser(null);
      setMfaRequired(false);
    } finally {
      setLoading(false);
    }
  }, []);

  const setSessionToken = useCallback(
    async (newToken: string | null, opts?: { mfaRequired?: boolean }) => {
      setToken(newToken);
      if (opts?.mfaRequired !== undefined) setMfaRequired(opts.mfaRequired);
      await fetchMe(newToken);
    },
    [fetchMe],
  );

  const refreshUser = useCallback(async () => {
    await fetchMe(token);
  }, [fetchMe, token]);

  const apiFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (typeof init.body === 'string' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(path, { ...init, headers });
    },
    [token],
  );

  const signInWithGoogle = useCallback(async () => {
    const credential = await signInWithGooglePopup();
    const idToken = await credential.user.getIdToken();
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Google sign-in failed.');
    }
    await setSessionToken(data.token, { mfaRequired: Boolean(data.mfaRequired) });
    return { mfaRequired: Boolean(data.mfaRequired), redirectTo: String(data.redirectTo || '/admin/dashboard') };
  }, [setSessionToken]);

  const signInFounderWithGoogle = useCallback(async () => {
    const credential = await signInWithGooglePopup();
    const idToken = await credential.user.getIdToken();
    const res = await fetch('/api/auth/super-admin/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const data = await res.json();
    if (!res.ok) {
      await firebaseLogOut().catch(() => {});
      throw new Error(data.error || 'Access Denied. Unauthorized Google account.');
    }
    await setSessionToken(data.token, { mfaRequired: Boolean(data.mfaRequired) });
    return {
      token: String(data.token),
      mfaRequired: Boolean(data.mfaRequired),
      mfaEnrollmentRequired: Boolean(data.mfaEnrollmentRequired),
      redirectTo: String(data.redirectTo || '/super-admin'),
    };
  }, [setSessionToken]);

  const logout = useCallback(async () => {
    try {
      if (token) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      await firebaseLogOut().catch(() => {});
    } finally {
      setToken(null);
      setUser(null);
      setMfaRequired(false);
    }
  }, [token]);

  const can = useCallback(
    (permission: PermissionCode) => {
      if (!user) return false;
      return hasPermission(user.roleCode, permission, user.overrides);
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        mfaRequired,
        latestRuleVersion,
        theme,
        toggleTheme,
        setSessionToken,
        refreshUser,
        apiFetch,
        signInWithGoogle,
        signInFounderWithGoogle,
        logout,
        can,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
