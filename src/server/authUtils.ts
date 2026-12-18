import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.ts';
import {
  auditLogs,
  founderAuthority,
  loginHistory,
  profiles,
  securityEvents,
  userPermissions,
  userSessions,
} from '../db/schema.ts';
import { and, eq, gt } from 'drizzle-orm';
import {
  evaluateSuperAdminAccess,
  hasPermission,
  isPrivilegedRole,
  type PermissionCode,
} from '../lib/businessLogic.ts';

export const SESSION_DURATION_MS = 1000 * 60 * 60 * 12; // 12 hours
export const REMEMBER_DURATION_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 1000 * 60 * 15; // 15 minutes

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress ?? 'Unknown';
}

export function getUserAgent(req: Request): string {
  return String(req.headers['user-agent'] ?? 'Unknown').slice(0, 240);
}

export interface SessionUser {
  id: string;
  firebaseUid: string | null;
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
  authMethod: string;
  sessionId: string;
  agreementAcceptedVersion: number | null;
  overrides: Array<{ permissionCode: string; granted: boolean }>;
}

export interface AuthRequest extends Request {
  sessionUser?: SessionUser;
}

export async function createSession(params: {
  userId: string;
  req: Request;
  rememberMe?: boolean;
  mfaVerified?: boolean;
  authMethod?: 'PASSWORD' | 'GOOGLE' | 'SETUP';
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const token = generateOpaqueToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(
    Date.now() + (params.rememberMe ? REMEMBER_DURATION_MS : SESSION_DURATION_MS),
  );
  const [inserted] = await db
    .insert(userSessions)
    .values({
      userId: params.userId,
      tokenHash,
      userAgent: getUserAgent(params.req),
      ipAddress: getClientIp(params.req),
      rememberMe: Boolean(params.rememberMe),
      authMethod: params.authMethod ?? 'PASSWORD',
      deviceLabel: getUserAgent(params.req).slice(0, 60),
      mfaVerified: Boolean(params.mfaVerified),
      expiresAt,
    })
    .returning({ id: userSessions.id });
  return { token, sessionId: inserted.id, expiresAt };
}

export async function writeAuditLog(params: {
  actor?: { id?: string; email?: string; roleCode?: string } | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  req?: Request;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorId: params.actor?.id ?? null,
      actorEmail: params.actor?.email ?? null,
      actorRole: params.actor?.roleCode ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      details: params.details ?? null,
      ipAddress: params.req ? getClientIp(params.req) : null,
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function writeSecurityEvent(params: {
  eventType: string;
  severity?: 'INFO' | 'WARNING' | 'CRITICAL';
  actorId?: string | null;
  targetUserId?: string | null;
  description: string;
  req?: Request;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(securityEvents).values({
      eventType: params.eventType,
      severity: params.severity ?? 'INFO',
      actorId: params.actorId ?? null,
      targetUserId: params.targetUserId ?? null,
      description: params.description,
      ipAddress: params.req ? getClientIp(params.req) : null,
      metadata: params.metadata ?? null,
    });
  } catch (err) {
    console.error('Security event write failed:', err);
  }
}

export async function recordLoginAttempt(params: {
  userId?: string | null;
  email: string;
  success: boolean;
  method: 'PASSWORD' | 'GOOGLE' | 'MFA' | 'SETUP';
  failureReason?: string | null;
  req: Request;
}): Promise<void> {
  try {
    await db.insert(loginHistory).values({
      userId: params.userId ?? null,
      email: params.email.toLowerCase(),
      success: params.success,
      method: params.method,
      failureReason: params.failureReason ?? null,
      ipAddress: getClientIp(params.req),
      userAgent: getUserAgent(params.req),
    });
  } catch (err) {
    console.error('Login history write failed:', err);
  }
}

export async function loadSessionUser(req: Request): Promise<SessionUser | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const rows = await db
    .select({
      sessionId: userSessions.id,
      mfaVerified: userSessions.mfaVerified,
      authMethod: userSessions.authMethod,
      userId: profiles.id,
      firebaseUid: profiles.firebaseUid,
      staffCode: profiles.staffCode,
      fullName: profiles.fullName,
      email: profiles.email,
      phone: profiles.phone,
      roleCode: profiles.roleCode,
      departmentId: profiles.departmentId,
      workerType: profiles.workerType,
      status: profiles.status,
      emailVerified: profiles.emailVerified,
      mfaEnabled: profiles.mfaEnabled,
      agreementAcceptedVersion: profiles.agreementAcceptedVersion,
    })
    .from(userSessions)
    .innerJoin(profiles, eq(userSessions.userId, profiles.id))
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        eq(userSessions.revoked, false),
        gt(userSessions.expiresAt, now),
      ),
    )
    .limit(1);

  if (rows.length === 0) return null;
  const row = rows[0];
  if (row.status === 'SUSPENDED' || row.status === 'EXITED') return null;

  const overrides = await db
    .select({
      permissionCode: userPermissions.permissionCode,
      granted: userPermissions.granted,
    })
    .from(userPermissions)
    .where(eq(userPermissions.userId, row.userId));

  // Best-effort touch lastActiveAt
  await db
    .update(userSessions)
    .set({ lastActiveAt: now })
    .where(eq(userSessions.id, row.sessionId));

  return {
    id: row.userId,
    firebaseUid: row.firebaseUid,
    staffCode: row.staffCode,
    fullName: row.fullName,
    email: row.email,
    phone: row.phone,
    roleCode: row.roleCode,
    departmentId: row.departmentId,
    workerType: row.workerType,
    status: row.status,
    emailVerified: row.emailVerified,
    mfaEnabled: row.mfaEnabled,
    mfaVerifiedInSession: row.mfaVerified,
    authMethod: row.authMethod,
    sessionId: row.sessionId,
    agreementAcceptedVersion: row.agreementAcceptedVersion,
    overrides,
  };
}

export function requireSession(options: { allowPendingMfa?: boolean } = {}) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await loadSessionUser(req);
      if (!user) {
        res.status(401).json({ error: 'Authentication required. Please sign in.' });
        return;
      }
      if (!options.allowPendingMfa && user.mfaEnabled && !user.mfaVerifiedInSession) {
        res.status(403).json({
          error: 'Multi-factor authentication verification required.',
          code: 'MFA_REQUIRED',
        });
        return;
      }
      if (!options.allowPendingMfa && isPrivilegedRole(user.roleCode) && !user.emailVerified) {
        res.status(403).json({ error: 'Email verification required for privileged access.' });
        return;
      }
      req.sessionUser = user;
      next();
    } catch (error) {
      console.error('Session verification error:', error);
      res.status(500).json({ error: 'Unable to verify session.' });
    }
  };
}

export function requirePermission(permission: PermissionCode) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.sessionUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(user.roleCode, permission, user.overrides)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

export function requireSuperAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  const user = req.sessionUser;
  if (!user || user.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Only the Super Admin can perform this action.' });
    return;
  }
  next();
}

/**
 * Exclusive Super Admin Control Center Guard:
 * Checks valid non-revoked session, active SUPER_ADMIN role in DB,
 * immutable Founder UUID & email in founder_authority, verified Google OAuth
 * session method + immutable Google UID, and mandatory TOTP MFA verification.
 */
export function requireSuperAdminStrict(options: { allowPendingMfa?: boolean } = {}) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await loadSessionUser(req);
      if (!user) {
        res.status(401).json({ error: 'Authentication required. Sign in at /super-admin/login.' });
        return;
      }

      const [authority] = await db
        .select()
        .from(founderAuthority)
        .where(eq(founderAuthority.id, 1))
        .limit(1);

      if (!authority) {
        res.status(403).json({ error: 'Founder authority record is not initialized.' });
        return;
      }

      const decision = evaluateSuperAdminAccess({
        sessionActive: true,
        userId: user.id,
        email: user.email,
        roleCode: user.roleCode,
        status: user.status,
        authMethod: user.authMethod,
        mfaEnabled: user.mfaEnabled,
        mfaVerifiedInSession: user.mfaVerifiedInSession,
        founderProfileId: authority.authorizedProfileId,
        founderEmail: process.env['SUPER_ADMIN_EMAIL']?.trim() || authority.authorizedEmail,
        founderGoogleUid: process.env['SUPER_ADMIN_GOOGLE_UID']?.trim() || authority.authorizedGoogleUid,
        userGoogleUid: user.firebaseUid,
        requireGoogleOAuth: authority.requireGoogleOAuth,
        requireMfa: options.allowPendingMfa ? false : authority.requireMfa,
      });

      if (!decision.allowed) {
        await writeSecurityEvent({
          eventType: 'SUPER_ADMIN_ACCESS_DENIED',
          severity: 'WARNING',
          actorId: user.id,
          description: `Denied /super-admin request for ${user.email} (${user.roleCode}): ${decision.code}`,
          req,
          metadata: { code: decision.code, path: req.path },
        });
        res.status(403).json({ error: decision.reason, code: decision.code });
        return;
      }

      req.sessionUser = user;
      next();
    } catch (error) {
      console.error('Strict Super Admin guard error:', error);
      res.status(500).json({ error: 'Unable to verify Super Admin authority.' });
    }
  };
}

