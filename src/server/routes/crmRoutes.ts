import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  customers,
  leadActivities,
  leadAssignments,
  leads,
  notifications,
  profiles,
  servicePriceHistory,
  services,
} from '../../db/schema.ts';
import { count, desc, eq } from 'drizzle-orm';
import {
  findDuplicateLeads,
  formatCode,
  hasPermission,
  rupeesToPaise,
} from '../../lib/businessLogic.ts';
import {
  requirePermission,
  requireSession,
  writeAuditLog,
  type AuthRequest,
} from '../authUtils.ts';

export const crmRouter = Router();

// ==================== LEADS ====================

crmRouter.get('/leads', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canViewAll =
      hasPermission(user.roleCode, 'leads.view_all', user.overrides) ||
      hasPermission(user.roleCode, 'leads.view_team', user.overrides);

    const rows = canViewAll
      ? await db.select().from(leads).orderBy(desc(leads.createdAt))
      : await db
          .select()
          .from(leads)
          .where(eq(leads.assignedTo, user.id))
          .orderBy(desc(leads.createdAt));

    const staffList = await db
      .select({ id: profiles.id, fullName: profiles.fullName, staffCode: profiles.staffCode })
      .from(profiles);
    const staffMap = new Map(staffList.map((s) => [s.id, s]));

    res.json({
      leads: rows.map((r) => ({
        ...r,
        assignedToName: r.assignedTo ? staffMap.get(r.assignedTo)?.fullName ?? 'Unassigned' : 'Unassigned',
        assignedToCode: r.assignedTo ? staffMap.get(r.assignedTo)?.staffCode ?? null : null,
      })),
    });
  } catch (err) {
    console.error('Fetch leads error:', err);
    res.status(500).json({ error: 'Unable to load leads.' });
  }
});

const leadSchema = z.object({
  customerName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(20),
  whatsappNumber: z.string().trim().max(20).optional().or(z.literal('')),
  email: z.string().trim().email().optional().or(z.literal('')),
  businessName: z.string().trim().max(150).optional().or(z.literal('')),
  businessCategory: z.string().trim().max(100).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  interestedServiceId: z.string().uuid().optional().or(z.literal('')),
  estimatedBudgetRupees: z.union([z.number(), z.string()]).optional(),
  source: z.string().trim().min(1).max(60).default('Website'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  followUpDate: z.string().trim().optional().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  assignedTo: z.string().uuid().optional().or(z.literal('')),
  allowDuplicate: z.boolean().optional(),
});

crmRouter.post('/leads', requireSession(), requirePermission('leads.create'), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const parsed = leadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid lead details.' });
      return;
    }

    const data = parsed.data;
    const existing = await db
      .select({
        id: leads.id,
        leadCode: leads.leadCode,
        customerName: leads.customerName,
        phone: leads.phone,
        email: leads.email,
      })
      .from(leads);

    const duplicates = findDuplicateLeads(existing, {
      phone: data.phone,
      email: data.email || null,
    });

    if (duplicates.length > 0 && !data.allowDuplicate) {
      res.status(409).json({
        error: `Possible duplicate lead found: ${duplicates[0].leadCode} (${duplicates[0].customerName}, matched by ${duplicates[0].matchedBy}).`,
        duplicates,
      });
      return;
    }

    let serviceName: string | null = null;
    if (data.interestedServiceId) {
      const [srv] = await db
        .select({ name: services.name })
        .from(services)
        .where(eq(services.id, data.interestedServiceId))
        .limit(1);
      serviceName = srv?.name ?? null;
    }

    const [{ value: leadTotal }] = await db.select({ value: count() }).from(leads);
    const leadCode = formatCode('FB-LD', Number(leadTotal) + 1);
    const canAssignOthers = hasPermission(user.roleCode, 'leads.reassign', user.overrides);
    const ownerId = canAssignOthers && data.assignedTo ? data.assignedTo : user.id;

    const [created] = await db
      .insert(leads)
      .values({
        leadCode,
        customerName: data.customerName,
        phone: data.phone,
        whatsappNumber: data.whatsappNumber || data.phone,
        email: data.email || null,
        businessName: data.businessName || null,
        businessCategory: data.businessCategory || null,
        city: data.city || '',
        state: data.state || '',
        country: 'India',
        interestedServiceId: data.interestedServiceId || null,
        interestedServiceName: serviceName,
        estimatedBudgetPaise: rupeesToPaise(data.estimatedBudgetRupees ?? 0),
        source: data.source,
        priority: data.priority,
        status: 'New',
        assignedTo: ownerId,
        createdBy: user.id,
        followUpDate: data.followUpDate || null,
        notes: data.notes || null,
      })
      .returning();

    await db.insert(leadActivities).values({
      leadId: created.id,
      actorId: user.id,
      activityType: 'STATUS_CHANGE',
      summary: `Lead ${leadCode} created via ${data.source}`,
      details: data.notes || null,
    });

    await db.insert(leadAssignments).values({
      leadId: created.id,
      fromUserId: null,
      toUserId: ownerId,
      assignedBy: user.id,
      reason: 'Initial assignment',
    });

    await writeAuditLog({
      actor: user,
      action: 'LEAD_CREATED',
      entityType: 'lead',
      entityId: created.id,
      details: { leadCode, source: data.source },
      req,
    });

    res.status(201).json({ lead: created });
  } catch (err) {
    console.error('Create lead error:', err);
    res.status(500).json({ error: 'Unable to create lead.' });
  }
});

crmRouter.patch('/leads/:id', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const leadId = req.params.id;
    const [existing] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }

    const canViewAll = hasPermission(user.roleCode, 'leads.view_all', user.overrides);
    if (!canViewAll && existing.assignedTo !== user.id) {
      res.status(403).json({ error: 'You cannot modify this lead.' });
      return;
    }

    const status = typeof req.body?.status === 'string' ? req.body.status : existing.status;
    const lostReason = typeof req.body?.lostReason === 'string' ? req.body.lostReason.trim() : existing.lostReason;
    const followUpDate = typeof req.body?.followUpDate === 'string' ? req.body.followUpDate : existing.followUpDate;
    const priority = typeof req.body?.priority === 'string' ? req.body.priority : existing.priority;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes : existing.notes;

    const [updated] = await db
      .update(leads)
      .set({
        status,
        lostReason: status === 'Lost' ? lostReason || 'Not specified' : existing.lostReason,
        followUpDate: followUpDate || null,
        priority,
        notes,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, leadId))
      .returning();

    if (status !== existing.status) {
      await db.insert(leadActivities).values({
        leadId,
        actorId: user.id,
        activityType: 'STATUS_CHANGE',
        summary: `Stage changed from ${existing.status} to ${status}`,
        details: status === 'Lost' ? lostReason || null : null,
      });
    }

    // Automatically add customer record when lead moves to Won (if not yet converted)
    if (status === 'Won' && !existing.convertedCustomerId) {
      const [{ value: custCount }] = await db.select({ value: count() }).from(customers);
      const [cust] = await db
        .insert(customers)
        .values({
          customerCode: formatCode('FB-CUS', Number(custCount) + 1),
          name: existing.customerName,
          businessName: existing.businessName,
          businessCategory: existing.businessCategory,
          phone: existing.phone,
          whatsappNumber: existing.whatsappNumber,
          email: existing.email,
          city: existing.city,
          state: existing.state,
          assignedTo: existing.assignedTo,
        })
        .returning();
      await db
        .update(leads)
        .set({ convertedCustomerId: cust.id })
        .where(eq(leads.id, leadId));
    }

    res.json({ lead: updated });
  } catch (err) {
    console.error('Update lead error:', err);
    res.status(500).json({ error: 'Unable to update lead.' });
  }
});

crmRouter.post(
  '/leads/:id/assign',
  requireSession(),
  requirePermission('leads.reassign'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const leadId = req.params.id;
      const toUserId = String(req.body?.toUserId ?? '');
      const reason = String(req.body?.reason ?? 'Manager reassignment').trim();
      if (!toUserId) {
        res.status(400).json({ error: 'Please select a staff member to assign this lead to.' });
        return;
      }

      const [existing] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Lead not found.' });
        return;
      }

      const [targetUser] = await db
        .select({ id: profiles.id, fullName: profiles.fullName })
        .from(profiles)
        .where(eq(profiles.id, toUserId))
        .limit(1);
      if (!targetUser) {
        res.status(404).json({ error: 'Target staff member not found.' });
        return;
      }

      await db
        .update(leads)
        .set({ assignedTo: targetUser.id, updatedAt: new Date() })
        .where(eq(leads.id, leadId));

      await db.insert(leadAssignments).values({
        leadId,
        fromUserId: existing.assignedTo,
        toUserId: targetUser.id,
        assignedBy: user.id,
        reason,
      });

      await db.insert(leadActivities).values({
        leadId,
        actorId: user.id,
        activityType: 'ASSIGNMENT',
        summary: `Assigned to ${targetUser.fullName}`,
        details: reason,
      });

      await db.insert(notifications).values({
        userId: targetUser.id,
        title: 'New Lead Assigned',
        message: `Lead ${existing.leadCode} (${existing.customerName}) has been assigned to you.`,
        link: '/portal/crm',
      });

      await writeAuditLog({
        actor: user,
        action: 'LEAD_REASSIGNED',
        entityType: 'lead',
        entityId: leadId,
        details: { fromUserId: existing.assignedTo, toUserId: targetUser.id, reason },
        req,
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('Assign lead error:', err);
      res.status(500).json({ error: 'Unable to assign lead.' });
    }
  },
);

crmRouter.get('/leads/:id/activities', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const leadId = req.params.id;
    const [existing] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    const canViewAll = hasPermission(user.roleCode, 'leads.view_all', user.overrides);
    if (!canViewAll && existing.assignedTo !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const acts = await db
      .select()
      .from(leadActivities)
      .where(eq(leadActivities.leadId, leadId))
      .orderBy(desc(leadActivities.createdAt));

    const assignments = await db
      .select()
      .from(leadAssignments)
      .where(eq(leadAssignments.leadId, leadId))
      .orderBy(desc(leadAssignments.createdAt));

    res.json({ activities: acts, assignments });
  } catch (err) {
    console.error('Fetch activities error:', err);
    res.status(500).json({ error: 'Unable to load lead activity history.' });
  }
});

crmRouter.post('/leads/:id/activities', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const leadId = req.params.id;
    const [existing] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    const canViewAll = hasPermission(user.roleCode, 'leads.view_all', user.overrides);
    if (!canViewAll && existing.assignedTo !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const activityType = String(req.body?.activityType ?? 'NOTE');
    const summary = String(req.body?.summary ?? '').trim();
    const details = String(req.body?.details ?? '').trim();
    if (!summary) {
      res.status(400).json({ error: 'Activity summary is required.' });
      return;
    }

    const [created] = await db
      .insert(leadActivities)
      .values({ leadId, actorId: user.id, activityType, summary, details: details || null })
      .returning();

    res.status(201).json({ activity: created });
  } catch (err) {
    console.error('Create activity error:', err);
    res.status(500).json({ error: 'Unable to save activity.' });
  }
});

// ==================== CUSTOMERS ====================

crmRouter.get('/customers', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canViewAll = hasPermission(user.roleCode, 'customers.view_all', user.overrides);
    const rows = canViewAll
      ? await db.select().from(customers).orderBy(desc(customers.createdAt))
      : await db
          .select()
          .from(customers)
          .where(eq(customers.assignedTo, user.id))
          .orderBy(desc(customers.createdAt));

    res.json({ customers: rows });
  } catch (err) {
    console.error('Fetch customers error:', err);
    res.status(500).json({ error: 'Unable to load customers.' });
  }
});

// ==================== SERVICES & PRICING ====================

crmRouter.get('/services', requireSession(), async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(services)
      .where(eq(services.isArchived, false))
      .orderBy(services.category, services.name);
    res.json({ services: rows });
  } catch (err) {
    console.error('Fetch services error:', err);
    res.status(500).json({ error: 'Unable to load services.' });
  }
});

const serviceCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(5).max(1000),
  startingPriceRupees: z.union([z.number(), z.string()]),
  minPriceRupees: z.union([z.number(), z.string()]),
  maxDiscountPercent: z.coerce.number().int().min(0).max(50).default(10),
  gstPercent: z.coerce.number().int().min(0).max(28).default(18),
  commissionPercent: z.coerce.number().int().min(0).max(50).default(15),
  deliveryDays: z.coerce.number().int().min(1).max(365).default(7),
  terms: z.string().trim().max(1000).optional(),
});

crmRouter.post(
  '/services',
  requireSession(),
  requirePermission('services.manage'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const parsed = serviceCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid service details.' });
        return;
      }
      const d = parsed.data;
      const [{ value: srvCount }] = await db.select({ value: count() }).from(services);
      const code = formatCode('SRV', Number(srvCount) + 1);
      const [created] = await db
        .insert(services)
        .values({
          code,
          name: d.name,
          category: d.category,
          description: d.description,
          startingPricePaise: rupeesToPaise(d.startingPriceRupees),
          minPricePaise: rupeesToPaise(d.minPriceRupees),
          maxDiscountPercent: d.maxDiscountPercent,
          gstPercent: d.gstPercent,
          commissionPercent: d.commissionPercent,
          deliveryDays: d.deliveryDays,
          terms: d.terms || '50% advance payment before work begins.',
          updatedBy: user.id,
        })
        .returning();

      await writeAuditLog({
        actor: user,
        action: 'SERVICE_CREATED',
        entityType: 'service',
        entityId: created.id,
        details: { code, name: d.name, startingPricePaise: created.startingPricePaise },
        req,
      });

      res.status(201).json({ service: created });
    } catch (err) {
      console.error('Create service error:', err);
      res.status(500).json({ error: 'Unable to create service.' });
    }
  },
);

crmRouter.patch(
  '/services/:id',
  requireSession(),
  requirePermission('services.manage'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const serviceId = req.params.id;
      const [existing] = await db.select().from(services).where(eq(services.id, serviceId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Service not found.' });
        return;
      }

      const nextStartingPaise =
        req.body?.startingPriceRupees !== undefined
          ? rupeesToPaise(req.body.startingPriceRupees)
          : existing.startingPricePaise;
      const nextMinPaise =
        req.body?.minPriceRupees !== undefined
          ? rupeesToPaise(req.body.minPriceRupees)
          : existing.minPricePaise;
      const nextComm =
        req.body?.commissionPercent !== undefined
          ? Math.max(0, Math.min(50, Math.round(Number(req.body.commissionPercent))))
          : existing.commissionPercent;
      const nextGst =
        req.body?.gstPercent !== undefined
          ? Math.max(0, Math.min(28, Math.round(Number(req.body.gstPercent))))
          : existing.gstPercent;
      const isActive =
        typeof req.body?.isActive === 'boolean' ? req.body.isActive : existing.isActive;
      const isArchived =
        typeof req.body?.isArchived === 'boolean' ? req.body.isArchived : existing.isArchived;

      const [updated] = await db
        .update(services)
        .set({
          name: typeof req.body?.name === 'string' ? req.body.name.trim() : existing.name,
          description:
            typeof req.body?.description === 'string' ? req.body.description.trim() : existing.description,
          startingPricePaise: nextStartingPaise,
          minPricePaise: nextMinPaise,
          gstPercent: nextGst,
          commissionPercent: nextComm,
          maxDiscountPercent:
            req.body?.maxDiscountPercent !== undefined
              ? Math.max(0, Math.min(50, Math.round(Number(req.body.maxDiscountPercent))))
              : existing.maxDiscountPercent,
          isActive,
          isArchived,
          updatedBy: user.id,
          updatedAt: new Date(),
        })
        .where(eq(services.id, serviceId))
        .returning();

      if (
        nextStartingPaise !== existing.startingPricePaise ||
        nextComm !== existing.commissionPercent
      ) {
        await db.insert(servicePriceHistory).values({
          serviceId,
          previousStartingPaise: existing.startingPricePaise,
          newStartingPaise: nextStartingPaise,
          previousCommissionPercent: existing.commissionPercent,
          newCommissionPercent: nextComm,
          changedBy: user.id,
          reason: typeof req.body?.reason === 'string' ? req.body.reason : 'Admin catalogue update',
        });
      }

      await writeAuditLog({
        actor: user,
        action: 'SERVICE_UPDATED',
        entityType: 'service',
        entityId: serviceId,
        details: { nextStartingPaise, nextComm, isActive, isArchived },
        req,
      });

      res.json({ service: updated });
    } catch (err) {
      console.error('Update service error:', err);
      res.status(500).json({ error: 'Unable to update service.' });
    }
  },
);

crmRouter.get('/services/:id/history', requireSession(), async (req, res) => {
  try {
    const history = await db
      .select()
      .from(servicePriceHistory)
      .where(eq(servicePriceHistory.serviceId, req.params.id))
      .orderBy(desc(servicePriceHistory.createdAt));
    res.json({ history });
  } catch (err) {
    console.error('Service history error:', err);
    res.status(500).json({ error: 'Unable to load price history.' });
  }
});
