import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  adminSetupStatus,
  departments,
  founderAuthority,
  profiles,
  ruleAcceptances,
  staffRules,
  userSessions,
} from '../../db/schema.ts';
import { and, count, desc, eq } from 'drizzle-orm';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  formatCode,
  getDashboardRouteForRole,
  isPrivilegedRole,
  validatePasswordStrength,
} from '../../lib/businessLogic.ts';
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from '../../lib/totp.ts';
import {
  createSession,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  recordLoginAttempt,
  requireSession,
  verifyPassword,
  writeAuditLog,
  writeSecurityEvent,
  type AuthRequest,
} from '../authUtils.ts';
import { ensureSystemDefaults } from '../seedDefaults.ts';

export const authRouter = Router();

// Simple in-memory IP rate limiter for auth endpoints
const ipAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxAttempts = 25, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = ipAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    ipAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) return false;
  entry.count += 1;
  return true;
}

authRouter.get('/setup-status', async (_req, res) => {
  try {
    await ensureSystemDefaults();
    const [status] = await db
      .select({
        isCompleted: adminSetupStatus.isCompleted,
        completedAt: adminSetupStatus.completedAt,
      })
      .from(adminSetupStatus)
      .where(eq(adminSetupStatus.id, 1))
      .limit(1);

    const [{ value: superAdminCount }] = await db
      .select({ value: count() })
      .from(profiles)
      .where(eq(profiles.roleCode, 'SUPER_ADMIN'));

    res.json({
      setupCompleted: Boolean(status?.isCompleted) || Number(superAdminCount) > 0,
      completedAt: status?.completedAt ?? null,
    });
  } catch (err) {
    console.error('Setup status error:', err);
    res.status(500).json({ error: 'Unable to check setup status.' });
  }
});

const initialSetupSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(10).max(20).optional().or(z.literal('')),
  password: z.string().min(10).max(128),
  confirmPassword: z.string().min(10).max(128),
  emailVerifiedConfirm: z.boolean().refine((v) => v === true, {
    message: 'Please confirm email ownership.',
  }),
  firebaseIdToken: z.string().optional(),
});

authRouter.post('/initial-setup', async (req, res) => {
  try {
    await ensureSystemDefaults();
    const parsed = initialSetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid setup data.' });
      return;
    }

    const { fullName, email, phone, password, confirmPassword, firebaseIdToken } = parsed.data;
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      res.status(400).json({ error: strength.message });
      return;
    }

    // If Firebase ID token provided (Google Sign-In verification), cryptographically verify it
    let verifiedFirebaseUid: string | null = null;
    if (firebaseIdToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(firebaseIdToken);
        if (decoded.email?.toLowerCase() === email.toLowerCase()) {
          verifiedFirebaseUid = decoded.uid;
        }
      } catch (e) {
        console.error('Optional Firebase token verify failed during setup:', e);
      }
    }

    const normalizedEmail = email.toLowerCase();
    const passwordHash = hashPassword(password);
    const pendingMfaSecret = generateTotpSecret();

    // Atomic single-use transaction with row lock on admin_setup_status (id = 1)
    const result = await db.transaction(async (tx) => {
      const lockedRows = await tx
        .select()
        .from(adminSetupStatus)
        .where(eq(adminSetupStatus.id, 1))
        .for('update');

      const currentStatus = lockedRows[0];
      if (!currentStatus || currentStatus.isCompleted) {
        return { alreadyCompleted: true as const };
      }

      const [{ value: existingSuper }] = await tx
        .select({ value: count() })
        .from(profiles)
        .where(eq(profiles.roleCode, 'SUPER_ADMIN'));

      if (Number(existingSuper) > 0) {
        await tx
          .update(adminSetupStatus)
          .set({ isCompleted: true, completedAt: new Date(), updatedAt: new Date() })
          .where(eq(adminSetupStatus.id, 1));
        return { alreadyCompleted: true as const };
      }

      const [execDept] = await tx
        .select({ id: departments.id })
        .from(departments)
        .where(eq(departments.code, 'EXEC'))
        .limit(1);

      const [created] = await tx
        .insert(profiles)
        .values({
          firebaseUid: verifiedFirebaseUid,
          staffCode: formatCode('FB-ADM', 1, 3),
          fullName,
          email: normalizedEmail,
          phone: phone || null,
          passwordHash,
          emailVerified: true,
          roleCode: 'SUPER_ADMIN',
          departmentId: execDept?.id ?? null,
          workerType: 'EMPLOYEE',
          status: 'ACTIVE',
          mfaEnabled: false,
          mfaPendingSecret: pendingMfaSecret,
          lastLoginAt: new Date(),
        })
        .returning({
          id: profiles.id,
          staffCode: profiles.staffCode,
          fullName: profiles.fullName,
          email: profiles.email,
          roleCode: profiles.roleCode,
        });

      await tx
        .update(adminSetupStatus)
        .set({
          isCompleted: true,
          completedAt: new Date(),
          completedByUserId: created.id,
          setupNote: 'Initial Super Admin claimed via one-time setup flow.',
          updatedAt: new Date(),
        })
        .where(eq(adminSetupStatus.id, 1));

      return { alreadyCompleted: false as const, user: created };
    });

    if (result.alreadyCompleted) {
      await writeSecurityEvent({
        eventType: 'DUPLICATE_SETUP_BLOCKED',
        severity: 'WARNING',
        description: `Blocked attempt to re-run initial setup for ${normalizedEmail}.`,
        req,
      });
      res.status(409).json({
        error: 'Initial Super Admin setup has already been completed and is permanently locked.',
      });
      return;
    }

    const session = await createSession({
      userId: result.user.id,
      req,
      rememberMe: false,
      mfaVerified: false,
    });

    await recordLoginAttempt({
      userId: result.user.id,
      email: normalizedEmail,
      success: true,
      method: 'SETUP',
      req,
    });

    await writeSecurityEvent({
      eventType: 'SUPER_ADMIN_INITIALIZED',
      severity: 'INFO',
      actorId: result.user.id,
      targetUserId: result.user.id,
      description: `Initial Super Admin account created for ${result.user.fullName} (${result.user.email}).`,
      req,
    });

    await writeAuditLog({
      actor: result.user,
      action: 'INITIAL_SUPER_ADMIN_SETUP',
      entityType: 'profile',
      entityId: result.user.id,
      req,
    });

    res.status(201).json({
      token: session.token,
      user: {
        ...result.user,
        mfaEnabled: false,
        mfaSetupRequired: true,
      },
      mfaEnrollment: {
        secret: pendingMfaSecret,
        otpAuthUri: buildOtpAuthUri(pendingMfaSecret, normalizedEmail),
      },
      redirectTo: '/admin/dashboard',
    });
  } catch (err: unknown) {
    console.error('Initial setup error:', err);
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Unable to complete initial setup.' });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
  portal: z.enum(['staff', 'admin']).optional(),
});

authRouter.post('/login', async (req, res) => {
  try {
    await ensureSystemDefaults();
    const rateKey = `login:${req.ip ?? 'unknown'}`;
    if (!checkRateLimit(rateKey, 20, 60_000)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute and try again.' });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email address and password.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const { password, rememberMe, portal } = parsed.data;

    const [user] = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    if (!user || !user.passwordHash) {
      await recordLoginAttempt({
        email,
        success: false,
        method: 'PASSWORD',
        failureReason: 'Invalid credentials',
        req,
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    // Strict Super Admin separation: Founder MUST authenticate at /super-admin/login via Google OAuth + MFA
    if (user.roleCode === 'SUPER_ADMIN') {
      await writeSecurityEvent({
        eventType: 'SUPER_ADMIN_STANDARD_LOGIN_BLOCKED',
        severity: 'WARNING',
        targetUserId: user.id,
        description: `Blocked password login attempt for Super Admin account on /${portal ?? 'staff'}/login.`,
        req,
      });
      res.status(403).json({
        error: 'Super Admin authentication is exclusively available at /super-admin/login with verified Google OAuth and MFA.',
        code: 'USE_SUPER_ADMIN_LOGIN',
      });
      return;
    }

    if (portal === 'admin' && !['ADMIN', 'SALES_MANAGER', 'FINANCE_MANAGER', 'OPERATIONS_MANAGER', 'HR_MANAGER', 'PROJECT_MANAGER'].includes(user.roleCode)) {
      await writeSecurityEvent({
        eventType: 'ADMIN_PORTAL_ACCESS_DENIED',
        severity: 'WARNING',
        targetUserId: user.id,
        description: `Staff account ${email} (${user.roleCode}) attempted to sign in via /admin/login.`,
        req,
      });
      res.status(403).json({
        error: 'Access denied. Staff and partners must sign in at /staff/login.',
      });
      return;
    }

    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      await recordLoginAttempt({
        userId: user.id,
        email,
        success: false,
        method: 'PASSWORD',
        failureReason: 'Account temporarily locked',
        req,
      });
      res.status(423).json({
        error: 'Account temporarily locked due to repeated failed attempts. Please try again later.',
      });
      return;
    }

    if (user.status === 'SUSPENDED' || user.status === 'EXITED') {
      await recordLoginAttempt({
        userId: user.id,
        email,
        success: false,
        method: 'PASSWORD',
        failureReason: `Account status: ${user.status}`,
        req,
      });
      res.status(403).json({ error: 'This account has been suspended. Contact the Super Admin.' });
      return;
    }

    if (user.status === 'PENDING') {
      res.status(403).json({ error: 'Your account is pending Admin approval.' });
      return;
    }

    const passwordValid = verifyPassword(password, user.passwordHash);
    if (!passwordValid) {
      const nextAttempts = (user.failedLoginAttempts ?? 0) + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
      await db
        .update(profiles)
        .set({
          failedLoginAttempts: nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, user.id));

      await recordLoginAttempt({
        userId: user.id,
        email,
        success: false,
        method: 'PASSWORD',
        failureReason: shouldLock ? 'Locked after 5 failed attempts' : 'Wrong password',
        req,
      });

      if (shouldLock) {
        await writeSecurityEvent({
          eventType: 'ACCOUNT_LOCKED',
          severity: 'CRITICAL',
          targetUserId: user.id,
          description: `Account ${email} locked after ${MAX_FAILED_LOGIN_ATTEMPTS} failed login attempts.`,
          req,
        });
      }

      res.status(401).json({
        error: shouldLock
          ? 'Too many failed attempts. Account locked for 15 minutes.'
          : 'Invalid email or password.',
      });
      return;
    }

    // Reset failed counter on valid password
    await db
      .update(profiles)
      .set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(profiles.id, user.id));

    const mfaRequired = user.mfaEnabled;
    const session = await createSession({
      userId: user.id,
      req,
      rememberMe: Boolean(rememberMe),
      authMethod: 'PASSWORD',
      mfaVerified: !mfaRequired,
    });

    await recordLoginAttempt({
      userId: user.id,
      email,
      success: true,
      method: 'PASSWORD',
      failureReason: mfaRequired ? 'Awaiting MFA verification' : null,
      req,
    });

    res.json({
      token: session.token,
      mfaRequired,
      user: {
        id: user.id,
        staffCode: user.staffCode,
        fullName: user.fullName,
        email: user.email,
        roleCode: user.roleCode,
        mfaEnabled: user.mfaEnabled,
        workerType: user.workerType,
        agreementAcceptedVersion: user.agreementAcceptedVersion,
      },
      redirectTo: getDashboardRouteForRole(user.roleCode),
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

authRouter.post('/google', async (req, res) => {
  try {
    await ensureSystemDefaults();
    const idToken = String(req.body?.idToken ?? '');
    if (!idToken) {
      res.status(400).json({ error: 'Missing Google sign-in token.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = decoded.email?.toLowerCase();
    if (!email || !decoded.email_verified) {
      res.status(403).json({ error: 'A verified Google email address is required.' });
      return;
    }

    const [user] = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    if (!user) {
      await recordLoginAttempt({
        email,
        success: false,
        method: 'GOOGLE',
        failureReason: 'No staff profile registered for this email',
        req,
      });
      res.status(403).json({
        error: 'No approved FIXBYTE INDIA account exists for this Google email. Please apply or ask Admin for an invitation.',
      });
      return;
    }

    if (user.status !== 'ACTIVE') {
      res.status(403).json({ error: `Account is currently ${user.status.toLowerCase()}.` });
      return;
    }

    // Strict separation: Founder must use /super-admin/login
    if (user.roleCode === 'SUPER_ADMIN') {
      res.status(403).json({
        error: 'Super Admin authentication is exclusively available at /super-admin/login with mandatory MFA.',
        code: 'USE_SUPER_ADMIN_LOGIN',
      });
      return;
    }

    await db
      .update(profiles)
      .set({
        firebaseUid: decoded.uid,
        emailVerified: true,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, user.id));

    const mfaRequired = user.mfaEnabled;
    const session = await createSession({
      userId: user.id,
      req,
      rememberMe: true,
      authMethod: 'GOOGLE',
      mfaVerified: !mfaRequired,
    });

    await recordLoginAttempt({
      userId: user.id,
      email,
      success: true,
      method: 'GOOGLE',
      req,
    });

    res.json({
      token: session.token,
      mfaRequired,
      user: {
        id: user.id,
        staffCode: user.staffCode,
        fullName: user.fullName,
        email: user.email,
        roleCode: user.roleCode,
        mfaEnabled: user.mfaEnabled,
        workerType: user.workerType,
        agreementAcceptedVersion: user.agreementAcceptedVersion,
      },
      redirectTo: getDashboardRouteForRole(user.roleCode),
    });
  } catch (err) {
    console.error('Google auth error:', err);
    res.status(401).json({ error: 'Unable to verify Google sign-in token.' });
  }
});

// ==================== EXCLUSIVE SUPER ADMIN GOOGLE AUTH ====================

authRouter.get('/super-admin/status', async (_req, res) => {
  try {
    await ensureSystemDefaults();
    const [authority] = await db
      .select({
        isLocked: founderAuthority.isLocked,
        requireGoogleOAuth: founderAuthority.requireGoogleOAuth,
        requireMfa: founderAuthority.requireMfa,
        hasBoundGoogleUid: founderAuthority.authorizedGoogleUid,
      })
      .from(founderAuthority)
      .where(eq(founderAuthority.id, 1))
      .limit(1);

    // Never expose Founder email or UUID publicly!
    res.json({
      initialized: Boolean(authority),
      googleOAuthRequired: authority?.requireGoogleOAuth ?? true,
      mfaRequired: authority?.requireMfa ?? true,
      googleIdentityBound: Boolean(authority?.hasBoundGoogleUid),
    });
  } catch (err) {
    console.error('Super Admin status error:', err);
    res.status(500).json({ error: 'Unable to check Super Admin authentication status.' });
  }
});

authRouter.post('/super-admin/google', async (req, res) => {
  try {
    await ensureSystemDefaults();
    const rateKey = `sa_google:${req.ip ?? 'unknown'}`;
    if (!checkRateLimit(rateKey, 12, 60_000)) {
      res.status(429).json({ error: 'Too many authentication attempts. Please wait a minute.' });
      return;
    }

    const idToken = String(req.body?.idToken ?? '');
    if (!idToken) {
      res.status(400).json({ error: 'Verified Google OAuth token is required.' });
      return;
    }

    // 1. Server-side cryptographic verification of Google ID token via Firebase Admin SDK
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = decoded.email?.toLowerCase();
    const googleUid = decoded.uid;
    if (!email || !decoded.email_verified) {
      await recordLoginAttempt({
        email: email ?? 'unknown',
        success: false,
        method: 'GOOGLE',
        failureReason: 'Unverified Google email rejected on /super-admin/login',
        req,
      });
      res.status(403).json({ error: 'A verified Google account email is required.' });
      return;
    }

    // 2. Atomic check against immutable founder_authority singleton record + optional server env vars
    const outcome = await db.transaction(async (tx) => {
      const [authority] = await tx
        .select()
        .from(founderAuthority)
        .where(eq(founderAuthority.id, 1))
        .for('update');

      if (!authority) {
        return { error: 'Founder authority record is not initialized.', status: 403 as const, code: 'NOT_INITIALIZED' };
      }

      const expectedEmail = (process.env['SUPER_ADMIN_EMAIL']?.trim() || authority.authorizedEmail).toLowerCase();
      const expectedUid = process.env['SUPER_ADMIN_GOOGLE_UID']?.trim() || authority.authorizedGoogleUid;

      if (email !== expectedEmail) {
        return {
          error: 'Access Denied. This Google account is not authorized as the FIXBYTE INDIA Founder.',
          status: 403 as const,
          code: 'UNAUTHORIZED_GOOGLE_EMAIL',
        };
      }

      if (expectedUid && googleUid !== expectedUid) {
        return {
          error: 'Access Denied. Google identity UID mismatch against immutable Founder record.',
          status: 403 as const,
          code: 'GOOGLE_UID_MISMATCH',
        };
      }

      const [profile] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.id, authority.authorizedProfileId))
        .limit(1);

      if (!profile || profile.roleCode !== 'SUPER_ADMIN' || profile.status !== 'ACTIVE') {
        return {
          error: 'Access Denied. Founder Super Admin role is not active.',
          status: 403 as const,
          code: 'ROLE_INACTIVE',
        };
      }

      // Bind Google UID immutably on first verified Founder Google login
      if (!authority.authorizedGoogleUid) {
        await tx
          .update(founderAuthority)
          .set({
            authorizedGoogleUid: googleUid,
            googleUidBoundAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(founderAuthority.id, 1));
      }

      await tx
        .update(profiles)
        .set({
          firebaseUid: profile.firebaseUid ?? googleUid,
          emailVerified: true,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, profile.id));

      return { status: 200 as const, profile, requireMfa: authority.requireMfa };
    });

    if ('error' in outcome) {
      await recordLoginAttempt({
        email,
        success: false,
        method: 'GOOGLE',
        failureReason: outcome.code,
        req,
      });
      await writeSecurityEvent({
        eventType: 'SUPER_ADMIN_LOGIN_REJECTED',
        severity: 'CRITICAL',
        description: `Rejected /super-admin/login attempt for ${email}: ${outcome.code}`,
        req,
        metadata: { code: outcome.code },
      });
      res.status(outcome.status).json({ error: outcome.error, code: outcome.code });
      return;
    }

    const { profile, requireMfa } = outcome;
    // Google OAuth alone NEVER marks session MFA-verified when requireMfa is enabled!
    const session = await createSession({
      userId: profile.id,
      req,
      rememberMe: false,
      authMethod: 'GOOGLE',
      mfaVerified: !requireMfa,
    });

    await recordLoginAttempt({
      userId: profile.id,
      email,
      success: true,
      method: 'GOOGLE',
      failureReason: requireMfa ? 'Awaiting mandatory MFA verification' : null,
      req,
    });

    await writeSecurityEvent({
      eventType: 'SUPER_ADMIN_GOOGLE_AUTHENTICATED',
      severity: 'INFO',
      actorId: profile.id,
      description: `Founder Google identity verified for ${email}. Awaiting MFA step.`,
      req,
    });

    res.json({
      token: session.token,
      mfaRequired: requireMfa,
      mfaEnrollmentRequired: requireMfa && !profile.mfaEnabled,
      user: {
        id: profile.id,
        staffCode: profile.staffCode,
        fullName: profile.fullName,
        email: profile.email,
        roleCode: profile.roleCode,
        mfaEnabled: profile.mfaEnabled,
      },
      redirectTo: '/super-admin/dashboard',
    });
  } catch (err) {
    console.error('Super Admin Google auth error:', err);
    res.status(401).json({ error: 'Unable to verify Google identity token.' });
  }
});

authRouter.post('/mfa/enroll', requireSession({ allowPendingMfa: true }), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const secret = generateTotpSecret();
    await db
      .update(profiles)
      .set({ mfaPendingSecret: secret, updatedAt: new Date() })
      .where(eq(profiles.id, user.id));

    res.json({
      secret,
      otpAuthUri: buildOtpAuthUri(secret, user.email),
    });
  } catch (err) {
    console.error('MFA enroll error:', err);
    res.status(500).json({ error: 'Unable to start MFA enrollment.' });
  }
});

authRouter.post(
  '/mfa/confirm-enroll',
  requireSession({ allowPendingMfa: true }),
  async (req: AuthRequest, res) => {
    try {
      const code = String(req.body?.code ?? '');
      const user = req.sessionUser!;
      const [row] = await db
        .select({ mfaPendingSecret: profiles.mfaPendingSecret })
        .from(profiles)
        .where(eq(profiles.id, user.id))
        .limit(1);

      if (!row?.mfaPendingSecret) {
        res.status(400).json({ error: 'No pending MFA enrollment found.' });
        return;
      }

      if (!verifyTotpCode(row.mfaPendingSecret, code)) {
        res.status(400).json({ error: 'Invalid 6-digit verification code. Check your authenticator app.' });
        return;
      }

      await db
        .update(profiles)
        .set({
          mfaEnabled: true,
          mfaSecret: row.mfaPendingSecret,
          mfaPendingSecret: null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, user.id));

      await db
        .update(userSessions)
        .set({ mfaVerified: true })
        .where(eq(userSessions.id, user.sessionId));

      await writeSecurityEvent({
        eventType: 'MFA_ENABLED',
        severity: 'INFO',
        actorId: user.id,
        targetUserId: user.id,
        description: `TOTP MFA enabled for ${user.email}.`,
        req,
      });

      res.json({ ok: true, mfaEnabled: true });
    } catch (err) {
      console.error('MFA confirm error:', err);
      res.status(500).json({ error: 'Unable to verify MFA code.' });
    }
  },
);

authRouter.post(
  '/mfa/verify',
  requireSession({ allowPendingMfa: true }),
  async (req: AuthRequest, res) => {
    try {
      const code = String(req.body?.code ?? '');
      const user = req.sessionUser!;
      const [row] = await db
        .select({ mfaSecret: profiles.mfaSecret })
        .from(profiles)
        .where(eq(profiles.id, user.id))
        .limit(1);

      if (!row?.mfaSecret || !verifyTotpCode(row.mfaSecret, code)) {
        await recordLoginAttempt({
          userId: user.id,
          email: user.email,
          success: false,
          method: 'MFA',
          failureReason: 'Invalid TOTP code',
          req,
        });
        res.status(401).json({ error: 'Invalid authentication code. Please try again.' });
        return;
      }

      await db
        .update(userSessions)
        .set({ mfaVerified: true })
        .where(eq(userSessions.id, user.sessionId));

      await recordLoginAttempt({
        userId: user.id,
        email: user.email,
        success: true,
        method: 'MFA',
        req,
      });

      res.json({ ok: true, redirectTo: getDashboardRouteForRole(user.roleCode) });
    } catch (err) {
      console.error('MFA verify error:', err);
      res.status(500).json({ error: 'Unable to verify MFA code.' });
    }
  },
);

authRouter.get('/me', requireSession({ allowPendingMfa: true }), async (req: AuthRequest, res) => {
  const user = req.sessionUser!;
  const [latestRule] = await db
    .select({ version: staffRules.version })
    .from(staffRules)
    .orderBy(desc(staffRules.version))
    .limit(1);

  res.json({
    user,
    latestRuleVersion: latestRule?.version ?? 1,
    mfaRequired: user.mfaEnabled && !user.mfaVerifiedInSession,
    mfaSetupRecommended: isPrivilegedRole(user.roleCode) && !user.mfaEnabled,
    redirectTo: getDashboardRouteForRole(user.roleCode),
  });
});

authRouter.post('/logout', requireSession({ allowPendingMfa: true }), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    await db
      .update(userSessions)
      .set({ revoked: true, revokedAt: new Date() })
      .where(eq(userSessions.id, user.sessionId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Unable to sign out.' });
  }
});

authRouter.post('/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Please provide your email address.' });
      return;
    }
    const [user] = await db
      .select({ id: profiles.id, email: profiles.email })
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);

    // Always return generic message to avoid user enumeration
    if (user) {
      const resetToken = generateOpaqueToken();
      await db
        .update(profiles)
        .set({
          passwordResetTokenHash: hashToken(resetToken),
          passwordResetExpiresAt: new Date(Date.now() + 1000 * 60 * 30),
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, user.id));

      await writeSecurityEvent({
        eventType: 'PASSWORD_RESET_REQUESTED',
        severity: 'INFO',
        targetUserId: user.id,
        description: `Password reset token generated for ${email}. Configure SMTP to deliver automatically.`,
        req,
      });
    }

    res.json({
      ok: true,
      message:
        'If an active account matches that email, a password reset request has been logged. Contact your Super Admin if email delivery is not configured yet.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process reset request.' });
  }
});

authRouter.post('/reset-password', async (req, res) => {
  try {
    const token = String(req.body?.token ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');
    if (!token || !newPassword) {
      res.status(400).json({ error: 'Reset token and new password are required.' });
      return;
    }
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      res.status(400).json({ error: strength.message });
      return;
    }

    const tokenHash = hashToken(token);
    const [user] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.passwordResetTokenHash, tokenHash))
      .limit(1);

    if (
      !user ||
      !user.passwordResetExpiresAt ||
      new Date(user.passwordResetExpiresAt).getTime() < Date.now()
    ) {
      res.status(400).json({ error: 'Reset link is invalid or has expired.' });
      return;
    }

    await db
      .update(profiles)
      .set({
        passwordHash: hashPassword(newPassword),
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, user.id));

    // Revoke all existing sessions on password reset
    await db
      .update(userSessions)
      .set({ revoked: true, revokedAt: new Date() })
      .where(eq(userSessions.userId, user.id));

    await writeSecurityEvent({
      eventType: 'PASSWORD_RESET_COMPLETED',
      severity: 'INFO',
      targetUserId: user.id,
      description: `Password was reset for ${user.email} and previous sessions were revoked.`,
      req,
    });

    res.json({ ok: true, message: 'Password updated successfully. Please sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

authRouter.post('/change-password', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      res.status(400).json({ error: strength.message });
      return;
    }

    const [row] = await db
      .select({ passwordHash: profiles.passwordHash })
      .from(profiles)
      .where(eq(profiles.id, user.id))
      .limit(1);

    if (!row?.passwordHash || !verifyPassword(currentPassword, row.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    await db
      .update(profiles)
      .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
      .where(eq(profiles.id, user.id));

    await writeAuditLog({
      actor: user,
      action: 'PASSWORD_CHANGED',
      entityType: 'profile',
      entityId: user.id,
      req,
    });

    res.json({ ok: true, message: 'Password changed successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Unable to change password.' });
  }
});

authRouter.post('/accept-rules', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const [latest] = await db
      .select({ version: staffRules.version })
      .from(staffRules)
      .orderBy(desc(staffRules.version))
      .limit(1);
    const version = latest?.version ?? 1;

    await db
      .insert(ruleAcceptances)
      .values({
        userId: user.id,
        ruleVersion: version,
        ipAddress: req.ip ?? 'Unknown',
      })
      .onConflictDoNothing();

    await db
      .update(profiles)
      .set({
        agreementAcceptedVersion: version,
        agreementAcceptedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(profiles.id, user.id)));

    await writeAuditLog({
      actor: user,
      action: 'RULES_ACCEPTED',
      entityType: 'staff_rules',
      entityId: String(version),
      details: { version },
      req,
    });

    res.json({ ok: true, version });
  } catch (err) {
    console.error('Accept rules error:', err);
    res.status(500).json({ error: 'Unable to record rules acceptance.' });
  }
});
