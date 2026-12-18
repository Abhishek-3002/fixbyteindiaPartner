import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  announcements,
  auditLogs,
  commissions,
  customers,
  departments,
  employeeAttendance,
  employeeLeaves,
  expenses,
  leads,
  loginHistory,
  notifications,
  orders,
  payments,
  permissionHistory,
  profiles,
  projects,
  projectTasks,
  ruleAcceptances,
  securityEvents,
  staffApplications,
  staffInvitations,
  staffRules,
  supportTickets,
  systemSettings,
  userPermissions,
  userSessions,
  whatsappMessages,
} from '../../db/schema.ts';
import { and, count, desc, eq, ne } from 'drizzle-orm';
import {
  canActorModifyRole,
  formatCode,
  hasPermission,
  isPrivilegedRole,
  PERMISSION_CATALOG,
  ROLE_CODES,
  ROLE_LABELS,
  validatePasswordStrength,
} from '../../lib/businessLogic.ts';
import { validatePaymentOnlyWhatsAppMessage } from '../../lib/paymentLogic.ts';
import {
  generateOpaqueToken,
  getClientIp,
  hashPassword,
  hashToken,
  requirePermission,
  requireSession,
  requireSuperAdminStrict,
  writeAuditLog,
  writeSecurityEvent,
  type AuthRequest,
} from '../authUtils.ts';
import { ensureSystemDefaults } from '../seedDefaults.ts';

export const opsRouter = Router();

// ==================== DASHBOARD ANALYTICS (REAL DB DATA) ====================

opsRouter.get('/dashboard/summary', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const range = String(req.query.range ?? 'all');
    const now = Date.now();
    let cutoff: Date | null = null;
    if (range === 'today') {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      cutoff = d;
    } else if (range === 'yesterday') {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      d.setHours(0, 0, 0, 0);
      cutoff = d;
    } else if (range === '7d') cutoff = new Date(now - 7 * 86400_000);
    else if (range === '30d') cutoff = new Date(now - 30 * 86400_000);
    else if (range === 'month') {
      const d = new Date();
      d.setDate(1);
      d.setHours(0, 0, 0, 0);
      cutoff = d;
    } else if (range === 'year') {
      const d = new Date();
      d.setMonth(0, 1);
      d.setHours(0, 0, 0, 0);
      cutoff = d;
    }

    const inRange = (dt: Date | string | null | undefined) => {
      if (!cutoff || !dt) return true;
      return new Date(dt).getTime() >= cutoff.getTime();
    };

    const isFinanceViewer = hasPermission(user.roleCode, 'finance.view', user.overrides);
    const isAdminViewer = hasPermission(user.roleCode, 'dashboard.admin', user.overrides);
    const isAllLeadsViewer = hasPermission(user.roleCode, 'leads.view_all', user.overrides);
    const isAllProjectsViewer = hasPermission(user.roleCode, 'projects.view_all', user.overrides);

    const [
      allStaff,
      allApps,
      allLeads,
      allCustomers,
      allOrders,
      allPayments,
      allComms,
      allExpenses,
      allProjects,
      allTickets,
    ] = await Promise.all([
      db.select({ id: profiles.id, status: profiles.status, roleCode: profiles.roleCode, workerType: profiles.workerType }).from(profiles),
      db.select({ id: staffApplications.id, status: staffApplications.status }).from(staffApplications),
      isAllLeadsViewer
        ? db.select().from(leads)
        : db.select().from(leads).where(eq(leads.assignedTo, user.id)),
      isAllLeadsViewer
        ? db.select({ id: customers.id }).from(customers)
        : db.select({ id: customers.id }).from(customers).where(eq(customers.assignedTo, user.id)),
      isFinanceViewer
        ? db.select().from(orders)
        : db.select().from(orders).where(eq(orders.salesOwnerId, user.id)),
      isFinanceViewer ? db.select().from(payments) : Promise.resolve([]),
      hasPermission(user.roleCode, 'commissions.view_all', user.overrides)
        ? db.select().from(commissions)
        : db.select().from(commissions).where(eq(commissions.staffId, user.id)),
      isFinanceViewer ? db.select().from(expenses) : Promise.resolve([]),
      isAllProjectsViewer
        ? db.select().from(projects)
        : db.select().from(projects).where(eq(projects.assignedDeveloperId, user.id)),
      hasPermission(user.roleCode, 'support.view_all', user.overrides)
        ? db.select().from(supportTickets)
        : db.select().from(supportTickets).where(eq(supportTickets.createdBy, user.id)),
    ]);

    const filteredLeads = allLeads.filter((l) => inRange(l.createdAt));
    const filteredOrders = allOrders.filter((o) => inRange(o.createdAt));
    const filteredPayments = allPayments.filter((p) => inRange(p.createdAt));
    const filteredExpenses = allExpenses.filter((e) => inRange(e.createdAt));
    const todayStr = new Date().toISOString().slice(0, 10);

    const totalRevenuePaise = filteredOrders.reduce((sum, o) => sum + (o.collectedPaise - o.refundedPaise), 0);
    const pendingPaymentsPaise = filteredPayments
      .filter((p) => p.status === 'PENDING_VERIFICATION')
      .reduce((sum, p) => sum + p.amountPaise, 0);
    const totalExpensesPaise = filteredExpenses.reduce((sum, e) => sum + e.amountPaise, 0);
    const commPendingPaise = allComms
      .filter((c) => c.status === 'PENDING')
      .reduce((sum, c) => sum + c.netCommissionPaise, 0);
    const commApprovedPaise = allComms
      .filter((c) => c.status === 'APPROVED' || c.status === 'PAYABLE')
      .reduce((sum, c) => sum + c.netCommissionPaise, 0);
    const commPaidPaise = allComms
      .filter((c) => c.status === 'PAID')
      .reduce((sum, c) => sum + c.netCommissionPaise, 0);

    // State-wise sales breakdown
    const stateMap = new Map<string, { state: string; revenuePaise: number; orders: number }>();
    for (const o of filteredOrders) {
      const st = o.state || 'Unspecified';
      const curr = stateMap.get(st) ?? { state: st, revenuePaise: 0, orders: 0 };
      curr.revenuePaise += o.collectedPaise - o.refundedPaise;
      curr.orders += 1;
      stateMap.set(st, curr);
    }

    // Pipeline stage breakdown
    const stageMap = new Map<string, number>();
    for (const l of filteredLeads) {
      stageMap.set(l.status, (stageMap.get(l.status) ?? 0) + 1);
    }

    // Service-wise revenue
    const serviceMap = new Map<string, { service: string; revenuePaise: number; orders: number }>();
    for (const o of filteredOrders) {
      const curr = serviceMap.get(o.serviceName) ?? { service: o.serviceName, revenuePaise: 0, orders: 0 };
      curr.revenuePaise += o.collectedPaise - o.refundedPaise;
      curr.orders += 1;
      serviceMap.set(o.serviceName, curr);
    }

    // Recent audit activity for admins
    const recentActivity = isAdminViewer
      ? await db
          .select({
            id: auditLogs.id,
            action: auditLogs.action,
            actorEmail: auditLogs.actorEmail,
            entityType: auditLogs.entityType,
            createdAt: auditLogs.createdAt,
          })
          .from(auditLogs)
          .orderBy(desc(auditLogs.createdAt))
          .limit(8)
      : [];

    res.json({
      range,
      isFinanceViewer,
      kpis: {
        totalStaff: isAdminViewer || hasPermission(user.roleCode, 'staff.view', user.overrides) ? allStaff.length : 0,
        activeStaff:
          isAdminViewer || hasPermission(user.roleCode, 'staff.view', user.overrides)
            ? allStaff.filter((s) => s.status === 'ACTIVE').length
            : 0,
        activePartners: allStaff.filter((s) => s.status === 'ACTIVE' && s.workerType === 'PARTNER').length,
        pendingApplications: allApps.filter((a) => a.status === 'PENDING').length,
        totalLeads: filteredLeads.length,
        newLeads: filteredLeads.filter((l) => l.status === 'New').length,
        qualifiedLeads: filteredLeads.filter((l) =>
          ['Interested', 'Demo Scheduled', 'Quotation Requested', 'Quotation Sent', 'Negotiation', 'Payment Pending'].includes(l.status),
        ).length,
        followUpsDue: allLeads.filter(
          (l) => l.followUpDate && l.followUpDate <= todayStr && !['Won', 'Lost'].includes(l.status),
        ).length,
        convertedLeads: filteredLeads.filter((l) => l.status === 'Won').length,
        lostLeads: filteredLeads.filter((l) => l.status === 'Lost').length,
        totalCustomers: allCustomers.length,
        totalOrders: filteredOrders.length,
        totalRevenuePaise: user.roleCode === 'DEVELOPER' ? 0 : totalRevenuePaise,
        pendingPaymentsPaise: isFinanceViewer ? pendingPaymentsPaise : 0,
        totalExpensesPaise: isFinanceViewer ? totalExpensesPaise : 0,
        netOperatingPaise: isFinanceViewer ? totalRevenuePaise - totalExpensesPaise - commPaidPaise : 0,
        commPendingPaise: user.roleCode === 'DEVELOPER' ? 0 : commPendingPaise,
        commApprovedPaise: user.roleCode === 'DEVELOPER' ? 0 : commApprovedPaise,
        commPaidPaise: user.roleCode === 'DEVELOPER' ? 0 : commPaidPaise,
        activeProjects: allProjects.filter((p) => !['Completed', 'Delivered'].includes(p.status)).length,
        completedProjects: allProjects.filter((p) => ['Completed', 'Delivered'].includes(p.status)).length,
        openTickets: allTickets.filter((t) => !['Resolved', 'Closed'].includes(t.status)).length,
      },
      charts: {
        stateSales: Array.from(stateMap.values()).sort((a, b) => b.revenuePaise - a.revenuePaise).slice(0, 8),
        pipeline: Array.from(stageMap.entries()).map(([stage, countVal]) => ({ stage, count: countVal })),
        serviceRevenue: user.roleCode === 'DEVELOPER' ? [] : Array.from(serviceMap.values()).sort((a, b) => b.revenuePaise - a.revenuePaise).slice(0, 8),
      },
      recentActivity,
    });
  } catch (err) {
    console.error('Dashboard summary error:', err);
    res.status(500).json({ error: 'Unable to load dashboard metrics.' });
  }
});

// ==================== STAFF, DEPARTMENTS & HR ====================

opsRouter.get('/departments', requireSession(), async (_req, res) => {
  try {
    const rows = await db.select().from(departments).orderBy(departments.name);
    res.json({ departments: rows });
  } catch (err) {
    console.error('Departments error:', err);
    res.status(500).json({ error: 'Unable to load departments.' });
  }
});

opsRouter.get('/staff', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canViewStaff =
      hasPermission(user.roleCode, 'staff.view', user.overrides) ||
      hasPermission(user.roleCode, 'leads.reassign', user.overrides) ||
      hasPermission(user.roleCode, 'projects.manage', user.overrides);

    if (!canViewStaff) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const rows = await db
      .select({
        id: profiles.id,
        staffCode: profiles.staffCode,
        fullName: profiles.fullName,
        email: profiles.email,
        phone: profiles.phone,
        roleCode: profiles.roleCode,
        departmentId: profiles.departmentId,
        managerId: profiles.managerId,
        workerType: profiles.workerType,
        status: profiles.status,
        state: profiles.state,
        city: profiles.city,
        mfaEnabled: profiles.mfaEnabled,
        emailVerified: profiles.emailVerified,
        lastLoginAt: profiles.lastLoginAt,
        agreementAcceptedVersion: profiles.agreementAcceptedVersion,
        createdAt: profiles.createdAt,
      })
      .from(profiles)
      .orderBy(desc(profiles.createdAt));

    const perms = await db.select().from(userPermissions);
    res.json({
      staff: rows.map((r) => ({
        ...r,
        permissionOverrides: perms.filter((p) => p.userId === r.id),
      })),
      roles: ROLE_CODES.map((c) => ({ code: c, name: ROLE_LABELS[c] })),
      permissions: PERMISSION_CATALOG,
    });
  } catch (err) {
    console.error('Fetch staff error:', err);
    res.status(500).json({ error: 'Unable to load staff directory.' });
  }
});

opsRouter.patch('/staff/:id', requireSession(), requirePermission('staff.manage'), async (req: AuthRequest, res) => {
  try {
    const actor = req.sessionUser!;
    const targetId = req.params.id;
    const [target] = await db.select().from(profiles).where(eq(profiles.id, targetId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    const requestedRole = typeof req.body?.roleCode === 'string' ? req.body.roleCode : target.roleCode;
    const roleDecision = canActorModifyRole({
      actorId: actor.id,
      actorRole: actor.roleCode,
      targetId,
      targetCurrentRole: target.roleCode,
      requestedRole,
    });
    if (!roleDecision.allowed) {
      await writeSecurityEvent({
        eventType: 'ROLE_ESCALATION_BLOCKED',
        severity: 'CRITICAL',
        actorId: actor.id,
        targetUserId: targetId,
        description: `Blocked role change (${target.roleCode} -> ${requestedRole}) by ${actor.email}: ${roleDecision.reason}`,
        req,
      });
      res.status(403).json({ error: roleDecision.reason });
      return;
    }

    const nextStatus = typeof req.body?.status === 'string' ? req.body.status : target.status;
    if (target.roleCode === 'SUPER_ADMIN' && nextStatus === 'SUSPENDED') {
      res.status(403).json({ error: 'Super Admin account cannot be suspended.' });
      return;
    }

    const [updated] = await db
      .update(profiles)
      .set({
        roleCode: requestedRole,
        status: nextStatus,
        workerType: typeof req.body?.workerType === 'string' ? req.body.workerType : target.workerType,
        departmentId: req.body?.departmentId !== undefined ? req.body.departmentId || null : target.departmentId,
        managerId: req.body?.managerId !== undefined ? req.body.managerId || null : target.managerId,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, targetId))
      .returning({
        id: profiles.id,
        fullName: profiles.fullName,
        roleCode: profiles.roleCode,
        status: profiles.status,
      });

    if (nextStatus === 'SUSPENDED') {
      await db
        .update(userSessions)
        .set({ revoked: true, revokedAt: new Date() })
        .where(eq(userSessions.userId, targetId));
    }

    await writeAuditLog({
      actor,
      action: 'STAFF_UPDATED',
      entityType: 'profile',
      entityId: targetId,
      details: { roleCode: requestedRole, status: nextStatus },
      req,
    });

    res.json({ staff: updated });
  } catch (err) {
    console.error('Update staff error:', err);
    res.status(500).json({ error: 'Unable to update staff member.' });
  }
});

opsRouter.post('/staff/:id/permissions', requireSuperAdminStrict(), async (req: AuthRequest, res) => {
  try {
    const actor = req.sessionUser!;
    const targetId = req.params.id;
    const permissionCode = String(req.body?.permissionCode ?? '').trim();
    const granted = Boolean(req.body?.granted);
    const reason = String(req.body?.reason ?? 'Super Admin permission update').trim();

    if (!PERMISSION_CATALOG.some((p) => p.code === permissionCode)) {
      res.status(400).json({ error: 'Invalid permission code.' });
      return;
    }
    const [target] = await db.select({ id: profiles.id, email: profiles.email }).from(profiles).where(eq(profiles.id, targetId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Target user not found.' });
      return;
    }
    const [prev] = await db
      .select()
      .from(userPermissions)
      .where(and(eq(userPermissions.userId, targetId), eq(userPermissions.permissionCode, permissionCode)))
      .limit(1);

    await db
      .insert(userPermissions)
      .values({ userId: targetId, permissionCode, granted, grantedBy: actor.id })
      .onConflictDoUpdate({
        target: [userPermissions.userId, userPermissions.permissionCode],
        set: { granted, grantedBy: actor.id },
      });

    await db.insert(permissionHistory).values({
      actorId: actor.id,
      actorEmail: actor.email,
      targetType: 'USER',
      targetId,
      targetLabel: target.email,
      permissionCode,
      previousValue: prev ? (prev.granted ? 'GRANTED' : 'REVOKED') : 'ROLE_DEFAULT',
      newValue: granted ? 'GRANTED' : 'REVOKED',
      reason,
      ipAddress: getClientIp(req),
    });

    await writeAuditLog({
      actor,
      action: 'USER_PERMISSION_CHANGED',
      entityType: 'user_permission',
      entityId: targetId,
      details: { permissionCode, granted, reason },
      req,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Permission override error:', err);
    res.status(500).json({ error: 'Unable to update permission.' });
  }
});

// ==================== STAFF INVITATIONS ====================

opsRouter.get('/staff/invitations', requireSession(), requirePermission('staff.invite'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: staffInvitations.id,
        email: staffInvitations.email,
        fullName: staffInvitations.fullName,
        roleCode: staffInvitations.roleCode,
        workerType: staffInvitations.workerType,
        status: staffInvitations.status,
        expiresAt: staffInvitations.expiresAt,
        createdAt: staffInvitations.createdAt,
      })
      .from(staffInvitations)
      .orderBy(desc(staffInvitations.createdAt));
    res.json({ invitations: rows });
  } catch (err) {
    console.error('Fetch invitations error:', err);
    res.status(500).json({ error: 'Unable to load invitations.' });
  }
});

opsRouter.post('/staff/invitations', requireSession(), requirePermission('staff.invite'), async (req: AuthRequest, res) => {
  try {
    const actor = req.sessionUser!;
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const fullName = String(req.body?.fullName ?? '').trim();
    const roleCode = String(req.body?.roleCode ?? 'SALES_PARTNER');
    const workerType = roleCode === 'SALES_PARTNER' ? 'PARTNER' : String(req.body?.workerType ?? 'EMPLOYEE');

    if (!email || !fullName) {
      res.status(400).json({ error: 'Full name and email are required.' });
      return;
    }
    if (roleCode === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Cannot invite a Super Admin through the standard invitation flow.' });
      return;
    }
    if (isPrivilegedRole(roleCode) && actor.roleCode !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Only Super Admin can invite Admin accounts.' });
      return;
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 86400_000);

    const [created] = await db
      .insert(staffInvitations)
      .values({
        tokenHash,
        email,
        fullName,
        roleCode,
        workerType,
        invitedBy: actor.id,
        status: 'PENDING',
        expiresAt,
      })
      .returning();

    await writeAuditLog({
      actor,
      action: 'STAFF_INVITED',
      entityType: 'staff_invitation',
      entityId: created.id,
      details: { email, roleCode, workerType },
      req,
    });

    res.status(201).json({
      invitation: {
        id: created.id,
        email: created.email,
        fullName: created.fullName,
        roleCode: created.roleCode,
        expiresAt: created.expiresAt,
      },
      inviteLink: `/invite/${rawToken}`,
    });
  } catch (err) {
    console.error('Create invitation error:', err);
    res.status(500).json({ error: 'Unable to create invitation.' });
  }
});

// ==================== STAFF APPLICATIONS ====================

opsRouter.get('/staff/applications', requireSession(), requirePermission('staff.manage'), async (_req, res) => {
  try {
    const rows = await db.select().from(staffApplications).orderBy(desc(staffApplications.createdAt));
    res.json({ applications: rows });
  } catch (err) {
    console.error('Fetch applications error:', err);
    res.status(500).json({ error: 'Unable to load applications.' });
  }
});

opsRouter.post(
  '/staff/applications/:id/review',
  requireSession(),
  requirePermission('staff.manage'),
  async (req: AuthRequest, res) => {
    try {
      const actor = req.sessionUser!;
      const decision = String(req.body?.decision ?? '');
      const reviewNote = String(req.body?.reviewNote ?? '').trim();
      const assignedRole = String(req.body?.roleCode ?? 'SALES_PARTNER');

      if (!['APPROVED', 'REJECTED', 'INFO_REQUESTED', 'SUSPENDED'].includes(decision)) {
        res.status(400).json({ error: 'Invalid application decision.' });
        return;
      }
      if (decision === 'APPROVED' && isPrivilegedRole(assignedRole)) {
        res.status(403).json({ error: 'Applications cannot directly grant Admin or Super Admin roles.' });
        return;
      }

      const [app] = await db
        .select()
        .from(staffApplications)
        .where(eq(staffApplications.id, req.params.id))
        .limit(1);
      if (!app) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      let inviteLink: string | null = null;
      if (decision === 'APPROVED') {
        const workerType = assignedRole === 'SALES_PARTNER' ? 'PARTNER' : 'EMPLOYEE';
        const rawToken = generateOpaqueToken();
        await db.insert(staffInvitations).values({
          tokenHash: hashToken(rawToken),
          email: app.email.toLowerCase(),
          fullName: app.fullName,
          roleCode: assignedRole,
          workerType,
          invitedBy: actor.id,
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 7 * 86400_000),
        });
        inviteLink = `/invite/${rawToken}`;
      }

      const [updated] = await db
        .update(staffApplications)
        .set({
          status: decision,
          reviewNote: reviewNote || null,
          reviewedBy: actor.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(staffApplications.id, app.id))
        .returning();

      await writeAuditLog({
        actor,
        action: `APPLICATION_${decision}`,
        entityType: 'staff_application',
        entityId: app.id,
        details: { email: app.email, assignedRole, reviewNote },
        req,
      });

      res.json({ application: updated, inviteLink });
    } catch (err) {
      console.error('Review application error:', err);
      res.status(500).json({ error: 'Unable to review application.' });
    }
  },
);

// ==================== ATTENDANCE & LEAVES (EMPLOYEES ONLY) ====================

opsRouter.get('/hr/attendance', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canSeeAll = hasPermission(user.roleCode, 'attendance.manage', user.overrides);
    const rows = canSeeAll
      ? await db.select().from(employeeAttendance).orderBy(desc(employeeAttendance.date)).limit(100)
      : await db
          .select()
          .from(employeeAttendance)
          .where(eq(employeeAttendance.userId, user.id))
          .orderBy(desc(employeeAttendance.date))
          .limit(31);
    const leaves = canSeeAll
      ? await db.select().from(employeeLeaves).orderBy(desc(employeeLeaves.createdAt))
      : await db
          .select()
          .from(employeeLeaves)
          .where(eq(employeeLeaves.userId, user.id))
          .orderBy(desc(employeeLeaves.createdAt));

    res.json({ attendance: rows, leaves, workerType: user.workerType });
  } catch (err) {
    console.error('Attendance error:', err);
    res.status(500).json({ error: 'Unable to load attendance.' });
  }
});

opsRouter.post('/hr/attendance', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (user.workerType === 'PARTNER') {
      res.status(403).json({
        error: 'Attendance tracking applies only to employees, not independent sales partners.',
      });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const status = String(req.body?.status ?? 'PRESENT');
    const [row] = await db
      .insert(employeeAttendance)
      .values({ userId: user.id, date: today, status, notes: req.body?.notes || null })
      .onConflictDoUpdate({
        target: [employeeAttendance.userId, employeeAttendance.date],
        set: { status, notes: req.body?.notes || null },
      })
      .returning();
    res.json({ attendance: row });
  } catch (err) {
    console.error('Check-in error:', err);
    res.status(500).json({ error: 'Unable to record attendance.' });
  }
});

// ==================== PROJECTS & TASKS ====================

opsRouter.get('/projects', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canSeeAll = hasPermission(user.roleCode, 'projects.view_all', user.overrides);
    const rows = canSeeAll
      ? await db.select().from(projects).orderBy(desc(projects.createdAt))
      : await db
          .select()
          .from(projects)
          .where(eq(projects.assignedDeveloperId, user.id))
          .orderBy(desc(projects.createdAt));

    const tasks = await db.select().from(projectTasks).orderBy(desc(projectTasks.createdAt));
    const staffList = await db
      .select({ id: profiles.id, fullName: profiles.fullName })
      .from(profiles);
    const staffMap = new Map(staffList.map((s) => [s.id, s.fullName]));

    res.json({
      projects: rows.map((p) => ({
        ...p,
        developerName: p.assignedDeveloperId ? staffMap.get(p.assignedDeveloperId) ?? 'Unassigned' : 'Unassigned',
        tasks: tasks.filter((t) => t.projectId === p.id),
      })),
    });
  } catch (err) {
    console.error('Projects error:', err);
    res.status(500).json({ error: 'Unable to load projects.' });
  }
});

opsRouter.patch('/projects/:id', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const [existing] = await db.select().from(projects).where(eq(projects.id, req.params.id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const canManage = hasPermission(user.roleCode, 'projects.manage', user.overrides);
    if (!canManage && existing.assignedDeveloperId !== user.id) {
      res.status(403).json({ error: 'You cannot modify this project.' });
      return;
    }

    const [updated] = await db
      .update(projects)
      .set({
        status: typeof req.body?.status === 'string' ? req.body.status : existing.status,
        progressPercent:
          req.body?.progressPercent !== undefined
            ? Math.max(0, Math.min(100, Math.round(Number(req.body.progressPercent))))
            : existing.progressPercent,
        assignedDeveloperId:
          canManage && req.body?.assignedDeveloperId !== undefined
            ? req.body.assignedDeveloperId || null
            : existing.assignedDeveloperId,
        dueDate: typeof req.body?.dueDate === 'string' ? req.body.dueDate || null : existing.dueDate,
        internalNotes:
          typeof req.body?.internalNotes === 'string' ? req.body.internalNotes : existing.internalNotes,
        qaChecklistPassed:
          typeof req.body?.qaChecklistPassed === 'boolean'
            ? req.body.qaChecklistPassed
            : existing.qaChecklistPassed,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, existing.id))
      .returning();

    res.json({ project: updated });
  } catch (err) {
    console.error('Update project error:', err);
    res.status(500).json({ error: 'Unable to update project.' });
  }
});

opsRouter.post('/projects/:id/tasks', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const title = String(req.body?.title ?? '').trim();
    if (!title) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const [created] = await db
      .insert(projectTasks)
      .values({
        projectId: req.params.id,
        title,
        priority: String(req.body?.priority ?? 'MEDIUM'),
        assignedTo: req.body?.assignedTo || user.id,
        dueDate: req.body?.dueDate || null,
      })
      .returning();
    res.status(201).json({ task: created });
  } catch (err) {
    console.error('Create task error:', err);
    res.status(500).json({ error: 'Unable to create task.' });
  }
});

opsRouter.patch('/tasks/:id', requireSession(), async (req, res) => {
  try {
    const status = String(req.body?.status ?? 'TODO');
    const [updated] = await db
      .update(projectTasks)
      .set({ status })
      .where(eq(projectTasks.id, req.params.id))
      .returning();
    res.json({ task: updated });
  } catch (err) {
    console.error('Update task error:', err);
    res.status(500).json({ error: 'Unable to update task.' });
  }
});

// ==================== SUPPORT, ANNOUNCEMENTS, RULES, WHATSAPP ====================

opsRouter.get('/tickets', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canSeeAll = hasPermission(user.roleCode, 'support.view_all', user.overrides);
    const rows = canSeeAll
      ? await db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt))
      : await db
          .select()
          .from(supportTickets)
          .where(eq(supportTickets.createdBy, user.id))
          .orderBy(desc(supportTickets.createdAt));
    res.json({ tickets: rows });
  } catch (err) {
    console.error('Tickets error:', err);
    res.status(500).json({ error: 'Unable to load support tickets.' });
  }
});

opsRouter.post('/tickets', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const subject = String(req.body?.subject ?? '').trim();
    const category = String(req.body?.category ?? 'Internal IT').trim();
    const priority = String(req.body?.priority ?? 'MEDIUM');
    const description = String(req.body?.description ?? '').trim();
    const customerName = String(req.body?.customerName ?? '').trim();
    if (!subject || !description) {
      res.status(400).json({ error: 'Subject and description are required.' });
      return;
    }

    const [{ value: tCnt }] = await db.select({ value: count() }).from(supportTickets);
    const [created] = await db
      .insert(supportTickets)
      .values({
        ticketCode: formatCode('FB-TKT', Number(tCnt) + 1),
        subject,
        category,
        priority,
        description,
        customerName: customerName || null,
        createdBy: user.id,
        status: 'Open',
      })
      .returning();

    res.status(201).json({ ticket: created });
  } catch (err) {
    console.error('Create ticket error:', err);
    res.status(500).json({ error: 'Unable to create ticket.' });
  }
});

opsRouter.patch('/tickets/:id', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const [existing] = await db.select().from(supportTickets).where(eq(supportTickets.id, req.params.id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const status = String(req.body?.status ?? existing.status);
    const resolutionNote = typeof req.body?.resolutionNote === 'string' ? req.body.resolutionNote : existing.resolutionNote;
    const [updated] = await db
      .update(supportTickets)
      .set({
        status,
        resolutionNote,
        resolvedAt: ['Resolved', 'Closed'].includes(status) ? new Date() : existing.resolvedAt,
        assignedTo: existing.assignedTo ?? user.id,
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, existing.id))
      .returning();
    res.json({ ticket: updated });
  } catch (err) {
    console.error('Update ticket error:', err);
    res.status(500).json({ error: 'Unable to update ticket.' });
  }
});

opsRouter.get('/announcements', requireSession(), async (_req, res) => {
  try {
    const rows = await db.select().from(announcements).orderBy(desc(announcements.isPinned), desc(announcements.createdAt));
    res.json({ announcements: rows });
  } catch (err) {
    console.error('Announcements error:', err);
    res.status(500).json({ error: 'Unable to load announcements.' });
  }
});

opsRouter.post('/announcements', requireSession(), requirePermission('comms.announce'), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const title = String(req.body?.title ?? '').trim();
    const body = String(req.body?.body ?? '').trim();
    const audience = String(req.body?.audience ?? 'ALL');
    if (!title || !body) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const [created] = await db
      .insert(announcements)
      .values({ title, body, audience, isPinned: Boolean(req.body?.isPinned), createdBy: user.id })
      .returning();
    res.status(201).json({ announcement: created });
  } catch (err) {
    console.error('Create announcement error:', err);
    res.status(500).json({ error: 'Unable to publish announcement.' });
  }
});

opsRouter.get('/notifications', requireSession(), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.sessionUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);
    res.json({ notifications: rows });
  } catch (err) {
    console.error('Notifications error:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

opsRouter.post('/notifications/read-all', requireSession(), async (req: AuthRequest, res) => {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.userId, req.sessionUser!.id));
  res.json({ ok: true });
});

opsRouter.get('/rules', requireSession(), async (req: AuthRequest, res) => {
  try {
    const rules = await db.select().from(staffRules).orderBy(desc(staffRules.version), staffRules.ruleNumber);
    const acceptances = await db
      .select()
      .from(ruleAcceptances)
      .where(eq(ruleAcceptances.userId, req.sessionUser!.id))
      .orderBy(desc(ruleAcceptances.acceptedAt));
    res.json({ rules, acceptances });
  } catch (err) {
    console.error('Rules error:', err);
    res.status(500).json({ error: 'Unable to load company rules.' });
  }
});

opsRouter.get('/whatsapp', requireSession(), requirePermission('comms.whatsapp'), async (_req, res) => {
  try {
    const logs = await db.select().from(whatsappMessages).orderBy(desc(whatsappMessages.createdAt)).limit(50);
    const configured = Boolean(
      process.env['WHATSAPP_PHONE_NUMBER_ID'] && process.env['WHATSAPP_ACCESS_TOKEN'],
    );
    const settings = await db.select().from(systemSettings).where(eq(systemSettings.key, 'whatsapp_meta')).limit(1);
    res.json({
      configured,
      phoneNumberIdSet: Boolean(process.env['WHATSAPP_PHONE_NUMBER_ID']),
      businessAccountIdSet: Boolean(process.env['WHATSAPP_BUSINESS_ACCOUNT_ID']),
      tokenSet: Boolean(process.env['WHATSAPP_ACCESS_TOKEN']),
      webhookTokenSet: Boolean(process.env['WHATSAPP_WEBHOOK_VERIFY_TOKEN']),
      meta: settings[0]?.value ?? null,
      logs,
    });
  } catch (err) {
    console.error('WhatsApp error:', err);
    res.status(500).json({ error: 'Unable to load WhatsApp logs.' });
  }
});

opsRouter.post('/whatsapp/log', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const recipientPhone = String(req.body?.recipientPhone ?? '').trim();
    const recipientName = String(req.body?.recipientName ?? '').trim();
    const messageType = String(req.body?.messageType ?? '');
    const templateName = String(req.body?.templateName ?? 'payment_request');
    const body = String(req.body?.body ?? '').trim();
    if (!recipientPhone || !body) {
      res.status(400).json({ error: 'Recipient phone and message body are required.' });
      return;
    }

    // Strict WhatsApp Payment-Only Policy enforcement
    const check = validatePaymentOnlyWhatsAppMessage({ messageType, body, templateName });
    if (!check.allowed) {
      await writeSecurityEvent({
        eventType: 'WHATSAPP_POLICY_VIOLATION',
        severity: 'WARNING',
        actorId: user.id,
        description: `Blocked non-payment WhatsApp log attempt by ${user.email}: ${check.reason}`,
        req,
      });
      res.status(403).json({ error: check.reason });
      return;
    }

    const [row] = await db
      .insert(whatsappMessages)
      .values({
        recipientPhone,
        recipientName: recipientName || null,
        templateName,
        messageType,
        body,
        deliveryConfirmed: false,
        status: 'CLICK_TO_CHAT',
        sentBy: user.id,
      })
      .returning();
    res.status(201).json({ log: row });
  } catch (err) {
    console.error('WhatsApp log error:', err);
    res.status(500).json({ error: 'Unable to log WhatsApp message.' });
  }
});

// ==================== SECURITY, SESSIONS & AUDIT LOGS ====================

opsRouter.get('/security/overview', requireSession(), requirePermission('security.view'), async (_req, res) => {
  try {
    const [sessions, logins, audits, events, staffList] = await Promise.all([
      db
        .select({
          id: userSessions.id,
          userId: userSessions.userId,
          userAgent: userSessions.userAgent,
          ipAddress: userSessions.ipAddress,
          mfaVerified: userSessions.mfaVerified,
          revoked: userSessions.revoked,
          lastActiveAt: userSessions.lastActiveAt,
          expiresAt: userSessions.expiresAt,
          createdAt: userSessions.createdAt,
        })
        .from(userSessions)
        .orderBy(desc(userSessions.lastActiveAt))
        .limit(40),
      db.select().from(loginHistory).orderBy(desc(loginHistory.createdAt)).limit(50),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60),
      db.select().from(securityEvents).orderBy(desc(securityEvents.createdAt)).limit(40),
      db.select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email, roleCode: profiles.roleCode }).from(profiles),
    ]);
    const userMap = new Map(staffList.map((u) => [u.id, u]));

    res.json({
      sessions: sessions.map((s) => ({
        ...s,
        userEmail: userMap.get(s.userId)?.email ?? 'Unknown',
        userName: userMap.get(s.userId)?.fullName ?? 'Unknown',
        roleCode: userMap.get(s.userId)?.roleCode ?? 'Unknown',
      })),
      loginHistory: logins,
      auditLogs: audits,
      securityEvents: events,
    });
  } catch (err) {
    console.error('Security overview error:', err);
    res.status(500).json({ error: 'Unable to load security logs.' });
  }
});

opsRouter.post(
  '/security/sessions/:id/revoke',
  requireSession(),
  requirePermission('security.revoke_sessions'),
  async (req: AuthRequest, res) => {
    try {
      const actor = req.sessionUser!;
      const [updated] = await db
        .update(userSessions)
        .set({ revoked: true, revokedAt: new Date() })
        .where(and(eq(userSessions.id, req.params.id), ne(userSessions.revoked, true)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Active session not found.' });
        return;
      }

      await writeSecurityEvent({
        eventType: 'SESSION_REVOKED',
        severity: 'WARNING',
        actorId: actor.id,
        targetUserId: updated.userId,
        description: `Session ${updated.id.slice(0, 8)} revoked by ${actor.email}.`,
        req,
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('Revoke session error:', err);
      res.status(500).json({ error: 'Unable to revoke session.' });
    }
  },
);

// ==================== PUBLIC ROUTES (NO AUTH REQUIRED) ====================

export const publicRouter = Router();

publicRouter.get('/services', async (_req, res) => {
  try {
    await ensureSystemDefaults();
    const { services } = await import('../../db/schema.ts');
    const rows = await db
      .select({
        id: services.id,
        code: services.code,
        name: services.name,
        category: services.category,
        description: services.description,
        startingPricePaise: services.startingPricePaise,
        deliveryDays: services.deliveryDays,
        gstPercent: services.gstPercent,
      })
      .from(services)
      .where(and(eq(services.isActive, true), eq(services.isArchived, false)))
      .orderBy(services.category, services.startingPricePaise);
    res.json({ services: rows });
  } catch (err) {
    console.error('Public services error:', err);
    res.status(500).json({ error: 'Unable to load services.' });
  }
});

publicRouter.get('/rules', async (_req, res) => {
  try {
    await ensureSystemDefaults();
    const rows = await db.select().from(staffRules).orderBy(staffRules.ruleNumber);
    res.json({ rules: rows });
  } catch (err) {
    console.error('Public rules error:', err);
    res.status(500).json({ error: 'Unable to load rules.' });
  }
});

const applySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  mobile: z.string().trim().min(10).max(20),
  email: z.string().trim().email().max(160),
  state: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().min(5).max(300),
  preferredWorkType: z.string().trim().min(2).max(80),
  experience: z.string().trim().min(1).max(120),
  skills: z.string().trim().min(2).max(300),
  communicationLanguage: z.string().trim().min(2).max(120),
  resumeUrl: z.string().trim().max(300).optional().or(z.literal('')),
  reasonForJoining: z.string().trim().min(10).max(1000),
});

publicRouter.post('/apply', async (req, res) => {
  try {
    await ensureSystemDefaults();
    const parsed = applySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Please complete all required fields.' });
      return;
    }
    const d = parsed.data;
    if (d.resumeUrl && !/^https?:\/\//i.test(d.resumeUrl)) {
      res.status(400).json({ error: 'Resume link must start with http:// or https://.' });
      return;
    }

    const [{ value: appCount }] = await db.select({ value: count() }).from(staffApplications);
    const applicationCode = formatCode('FB-APP', Number(appCount) + 1);
    const [created] = await db
      .insert(staffApplications)
      .values({
        applicationCode,
        fullName: d.fullName,
        mobile: d.mobile,
        email: d.email.toLowerCase(),
        state: d.state,
        city: d.city,
        address: d.address,
        preferredWorkType: d.preferredWorkType,
        experience: d.experience,
        skills: d.skills,
        communicationLanguage: d.communicationLanguage,
        resumeUrl: d.resumeUrl || null,
        reasonForJoining: d.reasonForJoining,
        status: 'PENDING',
      })
      .returning({
        id: staffApplications.id,
        applicationCode: staffApplications.applicationCode,
        status: staffApplications.status,
      });

    res.status(201).json({ application: created });
  } catch (err) {
    console.error('Staff apply error:', err);
    res.status(500).json({ error: 'Unable to submit application.' });
  }
});

publicRouter.get('/invite/:token', async (req, res) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const [inv] = await db
      .select({
        id: staffInvitations.id,
        email: staffInvitations.email,
        fullName: staffInvitations.fullName,
        roleCode: staffInvitations.roleCode,
        workerType: staffInvitations.workerType,
        status: staffInvitations.status,
        expiresAt: staffInvitations.expiresAt,
      })
      .from(staffInvitations)
      .where(eq(staffInvitations.tokenHash, tokenHash))
      .limit(1);

    if (!inv || inv.status !== 'PENDING' || new Date(inv.expiresAt).getTime() < Date.now()) {
      res.status(404).json({ error: 'Invitation link is invalid or has expired.' });
      return;
    }

    res.json({ invitation: inv });
  } catch (err) {
    console.error('Lookup invite error:', err);
    res.status(500).json({ error: 'Unable to verify invitation.' });
  }
});

publicRouter.post('/invite/:token/accept', async (req, res) => {
  try {
    const password = String(req.body?.password ?? '');
    const acceptRules = Boolean(req.body?.acceptRules);
    if (!acceptRules) {
      res.status(400).json({ error: 'You must accept the company rules and agreement to activate your account.' });
      return;
    }
    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      res.status(400).json({ error: strength.message });
      return;
    }

    const tokenHash = hashToken(req.params.token);
    const [inv] = await db
      .select()
      .from(staffInvitations)
      .where(eq(staffInvitations.tokenHash, tokenHash))
      .limit(1);

    if (!inv || inv.status !== 'PENDING' || new Date(inv.expiresAt).getTime() < Date.now()) {
      res.status(404).json({ error: 'Invitation link is invalid or has expired.' });
      return;
    }

    // Never allow invite to elevate to SUPER_ADMIN
    if (inv.roleCode === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Invalid invitation role.' });
      return;
    }

    const [{ value: stfCnt }] = await db.select({ value: count() }).from(profiles);
    const staffCode = formatCode(inv.workerType === 'PARTNER' ? 'FB-PRT' : 'FB-STF', Number(stfCnt) + 1);
    const [latestRule] = await db
      .select({ version: staffRules.version })
      .from(staffRules)
      .orderBy(desc(staffRules.version))
      .limit(1);

    const [createdUser] = await db
      .insert(profiles)
      .values({
        staffCode,
        fullName: inv.fullName,
        email: inv.email.toLowerCase(),
        passwordHash: hashPassword(password),
        emailVerified: true,
        roleCode: inv.roleCode,
        workerType: inv.workerType,
        status: 'ACTIVE',
        agreementAcceptedVersion: latestRule?.version ?? 1,
        agreementAcceptedAt: new Date(),
      })
      .returning({ id: profiles.id, staffCode: profiles.staffCode, email: profiles.email });

    await db
      .insert(ruleAcceptances)
      .values({ userId: createdUser.id, ruleVersion: latestRule?.version ?? 1, ipAddress: req.ip ?? 'Unknown' })
      .onConflictDoNothing();

    await db
      .update(staffInvitations)
      .set({ status: 'ACCEPTED', acceptedAt: new Date() })
      .where(eq(staffInvitations.id, inv.id));

    res.status(201).json({ ok: true, staffCode: createdUser.staffCode, email: createdUser.email });
  } catch (err: unknown) {
    console.error('Accept invite error:', err);
    if ((err as { code?: string })?.code === '23505') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Unable to activate account.' });
  }
});
