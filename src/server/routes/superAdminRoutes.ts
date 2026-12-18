import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  announcements,
  auditLogs,
  blogPosts,
  commissions,
  companyDocuments,
  customerEnquiries,
  customers,
  databaseBackups,
  departments,
  emailLogs,
  emailTemplates,
  encryptedSecrets,
  expenses,
  faqItems,
  founderAuthority,
  jobApplications,
  jobPosts,
  leads,
  loginHistory,
  marketingCampaigns,
  marketingCoupons,
  orders,
  paymentLinks,
  payments,
  paymentSettingsHistory,
  permissionHistory,
  permissions,
  portfolioItems,
  productCategories,
  productPriceHistory,
  products,
  profiles,
  projects,
  quotations,
  rolePermissions,
  roles,
  securityEvents,
  servicePackages,
  servicePriceHistory,
  services,
  staffApplications,
  staffInvitations,
  staffRules,
  supportTickets,
  systemSettings,
  testimonials,
  trainingCourses,
  trainingProgress,
  userPermissions,
  userSessions,
  webhookLogs,
  websitePages,
  websiteVisits,
  whatsappConsents,
  whatsappMessages,
  whatsappTemplates,
} from '../../db/schema.ts';
import { and, count, desc, eq } from 'drizzle-orm';
import {
  COMPANY_INFO,
  formatCode,
  PERMISSION_CATALOG,
  ROLE_CODES,
  ROLE_LABELS,
  rupeesToPaise,
} from '../../lib/businessLogic.ts';
import {
  ALLOWED_PAYMENT_WHATSAPP_TYPES,
  canEnableLiveRazorpayMode,
  OFFICIAL_UPI_ID,
  OFFICIAL_UPI_PAYEE,
  validatePaymentOnlyWhatsAppMessage,
} from '../../lib/paymentLogic.ts';
import {
  generateOpaqueToken,
  hashToken,
  requireSession,
  requireSuperAdminStrict,
  writeAuditLog,
  writeSecurityEvent,
  type AuthRequest,
} from '../authUtils.ts';
import { encryptSecret } from '../paymentCrypto.ts';
import {
  DEFAULT_PAYMENT_SETTINGS,
  getMaskedSecretStatuses,
  getPaymentSettingsConfig,
  getServerSecret,
  type SecretKeyName,
} from '../paymentSettingsService.ts';
import { ensureSystemDefaults } from '../seedDefaults.ts';

export const superAdminRouter = Router();
export const cmsPublicRouter = Router();
export const staffWorkspaceRouter = Router();

// Enforce exclusive Founder Google OAuth + immutable UUID + active SUPER_ADMIN + MFA on EVERY /api/super-admin/* request!
superAdminRouter.use(requireSuperAdminStrict());

function safeHttpUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

// ==================== MODULE 0: EXECUTIVE OVERVIEW ====================

superAdminRouter.get('/overview', async (_req: AuthRequest, res) => {
  try {
    const [
      allOrders,
      allPayments,
      allLeads,
      allStaff,
      allApps,
      allProducts,
      allServices,
      allProjects,
      allComms,
      allExpenses,
      allTickets,
      allEnquiries,
      allVisits,
      allBackups,
      allEvents,
      allSessions,
      authorityRows,
    ] = await Promise.all([
      db.select().from(orders),
      db.select().from(payments),
      db.select().from(leads),
      db.select({ id: profiles.id, status: profiles.status, roleCode: profiles.roleCode, workerType: profiles.workerType }).from(profiles),
      db.select({ id: staffApplications.id, status: staffApplications.status }).from(staffApplications),
      db.select({ id: products.id, status: products.status }).from(products),
      db.select({ id: services.id, isActive: services.isActive, isArchived: services.isArchived }).from(services),
      db.select({ id: projects.id, status: projects.status }).from(projects),
      db.select().from(commissions),
      db.select().from(expenses),
      db.select({ id: supportTickets.id, status: supportTickets.status }).from(supportTickets),
      db.select({ id: customerEnquiries.id, status: customerEnquiries.status }).from(customerEnquiries),
      db.select({ id: websiteVisits.id, source: websiteVisits.source, pagePath: websiteVisits.pagePath }).from(websiteVisits),
      db.select({ id: databaseBackups.id, createdAt: databaseBackups.createdAt }).from(databaseBackups).orderBy(desc(databaseBackups.createdAt)).limit(1),
      db.select().from(securityEvents).orderBy(desc(securityEvents.createdAt)).limit(10),
      db.select({ id: userSessions.id, revoked: userSessions.revoked }).from(userSessions),
      db.select({
        authorizedEmail: founderAuthority.authorizedEmail,
        authorizedGoogleUid: founderAuthority.authorizedGoogleUid,
        requireGoogleOAuth: founderAuthority.requireGoogleOAuth,
        requireMfa: founderAuthority.requireMfa,
        googleUidBoundAt: founderAuthority.googleUidBoundAt,
      }).from(founderAuthority).where(eq(founderAuthority.id, 1)).limit(1),
    ]);

    const totalRevenuePaise = allOrders.reduce((s, o) => s + (o.collectedPaise - o.refundedPaise), 0);
    const pendingPaymentsPaise = allPayments.filter((p) => p.status === 'PENDING_VERIFICATION').reduce((s, p) => s + p.amountPaise, 0);
    const totalExpensesPaise = allExpenses.reduce((s, e) => s + e.amountPaise, 0);
    const commPendingPaise = allComms.filter((c) => c.status === 'PENDING').reduce((s, c) => s + c.netCommissionPaise, 0);
    const commPayablePaise = allComms.filter((c) => c.status === 'APPROVED' || c.status === 'PAYABLE').reduce((s, c) => s + c.netCommissionPaise, 0);
    const commPaidPaise = allComms.filter((c) => c.status === 'PAID').reduce((s, c) => s + c.netCommissionPaise, 0);

    const sourceMap = new Map<string, number>();
    for (const v of allVisits) {
      sourceMap.set(v.source, (sourceMap.get(v.source) ?? 0) + 1);
    }

    const enquirySourceMap = new Map<string, number>();
    for (const l of allLeads) {
      enquirySourceMap.set(l.source, (enquirySourceMap.get(l.source) ?? 0) + 1);
    }

    res.json({
      authority: authorityRows[0]
        ? {
            emailHint: `${authorityRows[0].authorizedEmail.slice(0, 3)}***@${authorityRows[0].authorizedEmail.split('@')[1] ?? ''}`,
            googleIdentityBound: Boolean(authorityRows[0].authorizedGoogleUid),
            requireGoogleOAuth: authorityRows[0].requireGoogleOAuth,
            requireMfa: authorityRows[0].requireMfa,
            googleUidBoundAt: authorityRows[0].googleUidBoundAt,
          }
        : null,
      metrics: {
        totalRevenuePaise,
        pendingPaymentsPaise,
        totalExpensesPaise,
        netOperatingPaise: totalRevenuePaise - totalExpensesPaise - commPaidPaise,
        totalLeads: allLeads.length,
        convertedLeads: allLeads.filter((l) => l.status === 'Won').length,
        totalStaff: allStaff.length,
        activeStaff: allStaff.filter((s) => s.status === 'ACTIVE').length,
        pendingApplications: allApps.filter((a) => a.status === 'PENDING').length,
        totalProducts: allProducts.filter((p) => p.status !== 'ARCHIVED').length,
        activeServices: allServices.filter((s) => s.isActive && !s.isArchived).length,
        totalOrders: allOrders.length,
        activeProjects: allProjects.filter((p) => !['Completed', 'Delivered'].includes(p.status)).length,
        commPendingPaise,
        commPayablePaise,
        commPaidPaise,
        websiteVisitors: allVisits.length,
        openEnquiries: allEnquiries.filter((e) => e.status === 'NEW').length,
        openTickets: allTickets.filter((t) => !['Resolved', 'Closed'].includes(t.status)).length,
        activeSessions: allSessions.filter((s) => !s.revoked).length,
        lastBackupAt: allBackups[0]?.createdAt ?? null,
      },
      visitorSources: Array.from(sourceMap.entries()).map(([source, total]) => ({ source, total })),
      leadSources: Array.from(enquirySourceMap.entries()).map(([source, total]) => ({ source, total })),
      securityAlerts: allEvents,
    });
  } catch (err) {
    console.error('Super Admin overview error:', err);
    res.status(500).json({ error: 'Unable to load control center overview.' });
  }
});

// ==================== MODULE 1 & 25: COMPANY & SYSTEM SETTINGS ====================

superAdminRouter.get('/company-settings', async (_req, res) => {
  const rows = await db.select().from(systemSettings);
  const map: Record<string, unknown> = {};
  for (const r of rows) map[r.key] = r.value;
  res.json({
    settings: map,
    integrations: {
      whatsappConfigured: Boolean(process.env['WHATSAPP_PHONE_NUMBER_ID'] && process.env['WHATSAPP_ACCESS_TOKEN']),
      smtpConfigured: Boolean(process.env['SMTP_HOST'] && process.env['SMTP_USER']),
      founderEnvLocked: Boolean(process.env['SUPER_ADMIN_EMAIL'] || process.env['SUPER_ADMIN_GOOGLE_UID']),
    },
    defaults: COMPANY_INFO,
  });
});

superAdminRouter.put('/company-settings/:key', async (req: AuthRequest, res) => {
  const key = String(req.params.key).replace(/[^a-z0-9_]/gi, '').slice(0, 64);
  if (!key) {
    res.status(400).json({ error: 'Invalid settings key.' });
    return;
  }
  const value = req.body?.value ?? {};
  const description = typeof req.body?.description === 'string' ? req.body.description : null;
  await db
    .insert(systemSettings)
    .values({ key, value, description, updatedBy: req.sessionUser!.id, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value, description, updatedBy: req.sessionUser!.id, updatedAt: new Date() },
    });
  await writeAuditLog({
    actor: req.sessionUser,
    action: 'SYSTEM_SETTING_UPDATED',
    entityType: 'system_setting',
    entityId: key,
    details: { key },
    req,
  });
  res.json({ ok: true, key, value });
});

// ==================== MODULE 2: PRODUCTS & CATEGORIES ====================

superAdminRouter.get('/products', async (_req, res) => {
  const [cats, list, history] = await Promise.all([
    db.select().from(productCategories).orderBy(productCategories.sortOrder, productCategories.name),
    db.select().from(products).orderBy(desc(products.createdAt)),
    db.select().from(productPriceHistory).orderBy(desc(productPriceHistory.createdAt)).limit(50),
  ]);
  res.json({ categories: cats, products: list, priceHistory: history });
});

superAdminRouter.post('/product-categories', async (req: AuthRequest, res) => {
  const name = String(req.body?.name ?? '').trim();
  const description = String(req.body?.description ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  const code = `CAT-${name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 20)}`;
  const [row] = await db
    .insert(productCategories)
    .values({ code, name, description })
    .onConflictDoNothing()
    .returning();
  res.status(201).json({ category: row });
});

const productSchema = z.object({
  name: z.string().trim().min(2).max(120),
  categoryName: z.string().trim().min(2).max(80).default('Software'),
  shortDescription: z.string().trim().max(240).optional().default(''),
  description: z.string().trim().min(5).max(3000),
  imageUrl: z.string().optional().default(''),
  demoVideoUrl: z.string().optional().default(''),
  brochureUrl: z.string().optional().default(''),
  features: z.array(z.string()).optional().default([]),
  basePriceRupees: z.union([z.number(), z.string()]),
  minPriceRupees: z.union([z.number(), z.string()]).optional(),
  maxPriceRupees: z.union([z.number(), z.string()]).optional(),
  installationFeeRupees: z.union([z.number(), z.string()]).optional(),
  maintenanceFeeRupees: z.union([z.number(), z.string()]).optional(),
  subscriptionFeeRupees: z.union([z.number(), z.string()]).optional(),
  renewalFeeRupees: z.union([z.number(), z.string()]).optional(),
  gstPercent: z.coerce.number().int().min(0).max(28).default(18),
  discountLimitPercent: z.coerce.number().int().min(0).max(60).default(10),
  commissionPercent: z.coerce.number().int().min(0).max(50).default(15),
  isFeatured: z.boolean().optional().default(false),
  isVisible: z.boolean().optional().default(true),
  status: z.enum(['ACTIVE', 'DRAFT', 'INACTIVE', 'ARCHIVED']).optional().default('ACTIVE'),
});

superAdminRouter.post('/products', async (req: AuthRequest, res) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product details.' });
      return;
    }
    const d = parsed.data;
    const [{ value: pCnt }] = await db.select({ value: count() }).from(products);
    const code = formatCode('FB-PRD', Number(pCnt) + 1);
    const slug = `${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36).slice(-4)}`;
    const basePaise = rupeesToPaise(d.basePriceRupees);

    const [created] = await db
      .insert(products)
      .values({
        code,
        slug,
        name: d.name,
        categoryName: d.categoryName,
        shortDescription: d.shortDescription,
        description: d.description,
        imageUrl: safeHttpUrl(d.imageUrl),
        demoVideoUrl: safeHttpUrl(d.demoVideoUrl),
        brochureUrl: safeHttpUrl(d.brochureUrl),
        features: d.features,
        basePricePaise: basePaise,
        minPricePaise: rupeesToPaise(d.minPriceRupees ?? d.basePriceRupees),
        maxPricePaise: rupeesToPaise(d.maxPriceRupees ?? d.basePriceRupees),
        installationFeePaise: rupeesToPaise(d.installationFeeRupees ?? 0),
        maintenanceFeePaise: rupeesToPaise(d.maintenanceFeeRupees ?? 0),
        subscriptionFeePaise: rupeesToPaise(d.subscriptionFeeRupees ?? 0),
        renewalFeePaise: rupeesToPaise(d.renewalFeeRupees ?? 0),
        gstPercent: d.gstPercent,
        discountLimitPercent: d.discountLimitPercent,
        commissionPercent: d.commissionPercent,
        status: d.status,
        isFeatured: d.isFeatured,
        isVisible: d.isVisible,
        version: 1,
        updatedBy: req.sessionUser!.id,
      })
      .returning();

    await writeAuditLog({
      actor: req.sessionUser,
      action: 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: created.id,
      details: { code, name: d.name, basePricePaise: basePaise },
      req,
    });
    res.status(201).json({ product: created });
  } catch (err) {
    console.error('Create product error:', err);
    res.status(500).json({ error: 'Unable to create product.' });
  }
});

superAdminRouter.patch('/products/:id', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db.select().from(products).where(eq(products.id, req.params.id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const nextBase = req.body?.basePriceRupees !== undefined ? rupeesToPaise(req.body.basePriceRupees) : existing.basePricePaise;
    const nextMin = req.body?.minPriceRupees !== undefined ? rupeesToPaise(req.body.minPriceRupees) : existing.minPricePaise;
    const nextMax = req.body?.maxPriceRupees !== undefined ? rupeesToPaise(req.body.maxPriceRupees) : existing.maxPricePaise;
    const nextGst = req.body?.gstPercent !== undefined ? Math.max(0, Math.min(28, Number(req.body.gstPercent))) : existing.gstPercent;
    const nextComm = req.body?.commissionPercent !== undefined ? Math.max(0, Math.min(50, Number(req.body.commissionPercent))) : existing.commissionPercent;
    const priceChanged =
      nextBase !== existing.basePricePaise ||
      nextMin !== existing.minPricePaise ||
      nextGst !== existing.gstPercent ||
      nextComm !== existing.commissionPercent;

    const nextVersion = priceChanged ? existing.version + 1 : existing.version;
    const [updated] = await db
      .update(products)
      .set({
        name: typeof req.body?.name === 'string' ? req.body.name.trim() : existing.name,
        categoryName: typeof req.body?.categoryName === 'string' ? req.body.categoryName.trim() : existing.categoryName,
        shortDescription: typeof req.body?.shortDescription === 'string' ? req.body.shortDescription.trim() : existing.shortDescription,
        description: typeof req.body?.description === 'string' ? req.body.description.trim() : existing.description,
        basePricePaise: nextBase,
        minPricePaise: nextMin,
        maxPricePaise: nextMax,
        gstPercent: nextGst,
        commissionPercent: nextComm,
        status: typeof req.body?.status === 'string' ? req.body.status : existing.status,
        isFeatured: typeof req.body?.isFeatured === 'boolean' ? req.body.isFeatured : existing.isFeatured,
        isVisible: typeof req.body?.isVisible === 'boolean' ? req.body.isVisible : existing.isVisible,
        promoPricePaise: req.body?.promoPriceRupees ? rupeesToPaise(req.body.promoPriceRupees) : existing.promoPricePaise,
        promoValidUntil: typeof req.body?.promoValidUntil === 'string' ? req.body.promoValidUntil || null : existing.promoValidUntil,
        version: nextVersion,
        updatedBy: req.sessionUser!.id,
        updatedAt: new Date(),
      })
      .where(eq(products.id, existing.id))
      .returning();

    if (priceChanged) {
      await db.insert(productPriceHistory).values({
        productId: existing.id,
        previousBasePaise: existing.basePricePaise,
        newBasePaise: nextBase,
        previousMinPaise: existing.minPricePaise,
        newMinPaise: nextMin,
        previousGstPercent: existing.gstPercent,
        newGstPercent: nextGst,
        previousCommissionPercent: existing.commissionPercent,
        newCommissionPercent: nextComm,
        version: nextVersion,
        changedBy: req.sessionUser!.id,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : 'Super Admin pricing update',
      });
    }

    await writeAuditLog({
      actor: req.sessionUser,
      action: priceChanged ? 'PRODUCT_PRICE_CHANGED' : 'PRODUCT_UPDATED',
      entityType: 'product',
      entityId: existing.id,
      details: { previousBasePaise: existing.basePricePaise, newBasePaise: nextBase, version: nextVersion },
      req,
    });
    res.json({ product: updated });
  } catch (err) {
    console.error('Update product error:', err);
    res.status(500).json({ error: 'Unable to update product.' });
  }
});

// ==================== MODULE 3 & 4: SERVICE PACKAGES & CUSTOM PRICING ====================

superAdminRouter.get('/pricing-overview', async (_req, res) => {
  const [srvs, pkgs, srvHistory, prodHistory] = await Promise.all([
    db.select().from(services).orderBy(services.category, services.name),
    db.select().from(servicePackages).orderBy(desc(servicePackages.createdAt)),
    db.select().from(servicePriceHistory).orderBy(desc(servicePriceHistory.createdAt)).limit(50),
    db.select().from(productPriceHistory).orderBy(desc(productPriceHistory.createdAt)).limit(50),
  ]);
  res.json({ services: srvs, packages: pkgs, servicePriceHistory: srvHistory, productPriceHistory: prodHistory });
});

superAdminRouter.post('/service-packages', async (req: AuthRequest, res) => {
  const serviceId = String(req.body?.serviceId ?? '');
  const name = String(req.body?.name ?? '').trim();
  if (!serviceId || !name) {
    res.status(400).json({ error: 'Service and package name are required.' });
    return;
  }
  const [row] = await db
    .insert(servicePackages)
    .values({
      serviceId,
      name,
      description: String(req.body?.description ?? ''),
      pricePaise: rupeesToPaise(req.body?.priceRupees ?? 0),
      minPricePaise: rupeesToPaise(req.body?.minPriceRupees ?? 0),
      maxPricePaise: rupeesToPaise(req.body?.maxPriceRupees ?? 0),
      installationFeePaise: rupeesToPaise(req.body?.installationFeeRupees ?? 0),
      maintenanceFeePaise: rupeesToPaise(req.body?.maintenanceFeeRupees ?? 0),
      subscriptionFeePaise: rupeesToPaise(req.body?.subscriptionFeeRupees ?? 0),
      renewalFeePaise: rupeesToPaise(req.body?.renewalFeeRupees ?? 0),
      deliveryDays: Math.max(1, Number(req.body?.deliveryDays ?? 7)),
      features: Array.isArray(req.body?.features) ? req.body.features : [],
    })
    .returning();
  await writeAuditLog({
    actor: req.sessionUser,
    action: 'SERVICE_PACKAGE_CREATED',
    entityType: 'service_package',
    entityId: row.id,
    details: { name, pricePaise: row.pricePaise },
    req,
  });
  res.status(201).json({ package: row });
});

// ==================== MODULE 6: ROLES & PERMISSIONS MATRIX ====================

superAdminRouter.get('/rbac-matrix', async (_req, res) => {
  const [allRoles, allPerms, mappings, overrides, staffList] = await Promise.all([
    db.select().from(roles).orderBy(roles.name),
    db.select().from(permissions).orderBy(permissions.module, permissions.code),
    db.select().from(rolePermissions),
    db.select().from(userPermissions),
    db.select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email, roleCode: profiles.roleCode, status: profiles.status }).from(profiles),
  ]);
  res.json({
    roles: allRoles,
    permissions: allPerms,
    rolePermissions: mappings,
    userOverrides: overrides,
    staff: staffList,
    roleCodes: ROLE_CODES.map((c) => ({ code: c, name: ROLE_LABELS[c] })),
    permissionCatalog: PERMISSION_CATALOG,
  });
});

superAdminRouter.post('/rbac/role-permission', async (req: AuthRequest, res) => {
  const roleId = String(req.body?.roleId ?? '');
  const permissionId = String(req.body?.permissionId ?? '');
  const enabled = Boolean(req.body?.enabled);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
  if (!roleId || !permissionId) {
    res.status(400).json({ error: 'Role ID and Permission ID required.' });
    return;
  }

  const [[roleRow], [permRow]] = await Promise.all([
    db.select().from(roles).where(eq(roles.id, roleId)).limit(1),
    db.select().from(permissions).where(eq(permissions.id, permissionId)).limit(1),
  ]);
  if (!roleRow || !permRow) {
    res.status(404).json({ error: 'Role or permission not found.' });
    return;
  }
  if (roleRow.code === 'SUPER_ADMIN') {
    res.status(400).json({ error: 'Super Admin permissions are immutable and cannot be modified.' });
    return;
  }
  // Security guardrail: never allow granting Super-Admin-only permissions to non-SUPER_ADMIN roles
  if (enabled && (permRow.code === 'roles.manage' || permRow.code === 'payment.settings')) {
    res.status(403).json({
      error: `Permission "${permRow.code}" is permanently restricted to the Founder Super Admin.`,
    });
    return;
  }

  if (enabled) {
    await db.insert(rolePermissions).values({ roleId, permissionId }).onConflictDoNothing();
  } else {
    await db
      .delete(rolePermissions)
      .where(and(eq(rolePermissions.roleId, roleId), eq(rolePermissions.permissionId, permissionId)));
  }

  await db.insert(permissionHistory).values({
    actorId: req.sessionUser!.id,
    actorEmail: req.sessionUser!.email,
    targetType: 'ROLE',
    targetId: roleId,
    targetLabel: `${roleRow.name} (${roleRow.code})`,
    permissionCode: permRow.code,
    previousValue: enabled ? 'DENY' : 'ALLOW',
    newValue: enabled ? 'ALLOW' : 'DENY',
    reason: reason || 'Super Admin role matrix update',
    ipAddress: req.ip || null,
  });

  await writeAuditLog({
    actor: req.sessionUser,
    action: 'ROLE_PERMISSION_TOGGLED',
    entityType: 'role_permission',
    entityId: roleId,
    details: { roleCode: roleRow.code, permissionCode: permRow.code, enabled },
    req,
  });
  res.json({ ok: true });
});

superAdminRouter.post('/rbac/roles', async (req: AuthRequest, res) => {
  try {
    const rawCode = String(req.body?.code ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    const name = String(req.body?.name ?? '').trim().slice(0, 80);
    const description = String(req.body?.description ?? '').trim().slice(0, 240);
    if (!rawCode || rawCode.length < 3 || !name) {
      res.status(400).json({ error: 'Role code (min 3 characters) and display name are required.' });
      return;
    }
    if (rawCode === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Cannot create or duplicate the SUPER_ADMIN role.' });
      return;
    }
    const existing = await db.select({ id: roles.id }).from(roles).where(eq(roles.code, rawCode)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: `Role code "${rawCode}" already exists.` });
      return;
    }
    const [created] = await db
      .insert(roles)
      .values({ code: rawCode, name, description, isSystem: false })
      .returning();

    await db.insert(permissionHistory).values({
      actorId: req.sessionUser!.id,
      actorEmail: req.sessionUser!.email,
      targetType: 'ROLE',
      targetId: created.id,
      targetLabel: `${created.name} (${created.code})`,
      permissionCode: 'ROLE_CREATED',
      previousValue: null,
      newValue: 'CREATED',
      reason: description || 'Custom role created by Super Admin',
      ipAddress: req.ip || null,
    });
    await writeAuditLog({
      actor: req.sessionUser,
      action: 'CUSTOM_ROLE_CREATED',
      entityType: 'role',
      entityId: created.id,
      details: { code: created.code, name: created.name },
      req,
    });
    res.status(201).json({ role: created });
  } catch (err) {
    console.error('Create custom role error:', err);
    res.status(500).json({ error: 'Unable to create custom role.' });
  }
});

superAdminRouter.post('/rbac/user-permission', async (req: AuthRequest, res) => {
  try {
    const userId = String(req.body?.userId ?? '').trim();
    const permissionCode = String(req.body?.permissionCode ?? '').trim();
    const mode = String(req.body?.mode ?? '').toUpperCase(); // ALLOW | DENY | CLEAR
    const reason = String(req.body?.reason ?? '').trim().slice(0, 240);

    if (!userId || !permissionCode || !['ALLOW', 'DENY', 'CLEAR'].includes(mode)) {
      res.status(400).json({ error: 'userId, permissionCode, and mode (ALLOW/DENY/CLEAR) are required.' });
      return;
    }
    const [target] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }
    if (target.roleCode === 'SUPER_ADMIN') {
      res.status(400).json({ error: 'Founder Super Admin permissions cannot be overridden.' });
      return;
    }
    if (!PERMISSION_CATALOG.some((p) => p.code === permissionCode)) {
      res.status(400).json({ error: `Unknown permission code "${permissionCode}".` });
      return;
    }
    if (mode === 'ALLOW' && (permissionCode === 'roles.manage' || permissionCode === 'payment.settings')) {
      res.status(403).json({
        error: `Permission "${permissionCode}" is permanently restricted to the Founder Super Admin.`,
      });
      return;
    }

    const [permRow] = await db
      .select()
      .from(permissions)
      .where(eq(permissions.code, permissionCode))
      .limit(1);
    if (!permRow) {
      res.status(404).json({ error: 'Permission definition missing from database.' });
      return;
    }

    const [existingOverride] = await db
      .select()
      .from(userPermissions)
      .where(and(eq(userPermissions.userId, userId), eq(userPermissions.permissionCode, permissionCode)))
      .limit(1);
    const previousValue = existingOverride ? (existingOverride.granted ? 'ALLOW' : 'DENY') : 'INHERIT';

    if (mode === 'CLEAR') {
      await db
        .delete(userPermissions)
        .where(and(eq(userPermissions.userId, userId), eq(userPermissions.permissionCode, permissionCode)));
    } else {
      const granted = mode === 'ALLOW';
      await db
        .insert(userPermissions)
        .values({
          userId,
          permissionCode,
          granted,
          grantedBy: req.sessionUser!.id,
        })
        .onConflictDoUpdate({
          target: [userPermissions.userId, userPermissions.permissionCode],
          set: {
            granted,
            grantedBy: req.sessionUser!.id,
          },
        });
    }

    await db.insert(permissionHistory).values({
      actorId: req.sessionUser!.id,
      actorEmail: req.sessionUser!.email,
      targetType: 'USER',
      targetId: userId,
      targetLabel: `${target.fullName} (${target.email})`,
      permissionCode,
      previousValue,
      newValue: mode === 'CLEAR' ? 'INHERIT' : mode,
      reason: reason || 'Direct user permission override',
      ipAddress: req.ip || null,
    });
    await writeAuditLog({
      actor: req.sessionUser,
      action: 'USER_PERMISSION_OVERRIDE',
      entityType: 'user_permission',
      entityId: userId,
      details: { targetEmail: target.email, permissionCode, previousValue, newValue: mode, reason },
      req,
    });
    res.json({ ok: true, userId, permissionCode, newValue: mode === 'CLEAR' ? 'INHERIT' : mode });
  } catch (err) {
    console.error('User permission override error:', err);
    res.status(500).json({ error: 'Unable to update user permission.' });
  }
});

superAdminRouter.post('/rbac/suspend/:userId', async (req: AuthRequest, res) => {
  try {
    const userId = String(req.params.userId ?? '').trim();
    const suspend = req.body?.suspend !== false;
    const reason = String(req.body?.reason ?? '').trim().slice(0, 240);
    const [target] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.roleCode === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Cannot suspend the Founder Super Admin account.' });
      return;
    }
    const nextStatus = suspend ? 'SUSPENDED' : 'ACTIVE';
    await db
      .update(profiles)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(profiles.id, userId));

    if (suspend) {
      await db
        .update(userSessions)
        .set({ revoked: true, revokedAt: new Date() })
        .where(eq(userSessions.userId, userId));
    }

    await db.insert(permissionHistory).values({
      actorId: req.sessionUser!.id,
      actorEmail: req.sessionUser!.email,
      targetType: 'USER',
      targetId: userId,
      targetLabel: `${target.fullName} (${target.email})`,
      permissionCode: 'ACCOUNT_STATUS',
      previousValue: target.status,
      newValue: nextStatus,
      reason: reason || (suspend ? 'Access suspended immediately by Super Admin' : 'Access restored by Super Admin'),
      ipAddress: req.ip || null,
    });
    await writeAuditLog({
      actor: req.sessionUser,
      action: suspend ? 'USER_ACCESS_SUSPENDED' : 'USER_ACCESS_RESTORED',
      entityType: 'profile',
      entityId: userId,
      details: { email: target.email, nextStatus, reason },
      req,
    });
    res.json({ ok: true, status: nextStatus });
  } catch (err) {
    console.error('Suspend user error:', err);
    res.status(500).json({ error: 'Unable to change user account status.' });
  }
});

superAdminRouter.get('/rbac/history', async (_req, res) => {
  const rows = await db
    .select()
    .from(permissionHistory)
    .orderBy(desc(permissionHistory.createdAt))
    .limit(150);
  res.json({ history: rows });
});

// ==================== PAYMENT SETTINGS (SUPER ADMIN ONLY) ====================

superAdminRouter.get('/payment-settings', async (_req, res) => {
  try {
    const [config, secretStatuses, history, recentWebhooks] = await Promise.all([
      getPaymentSettingsConfig(),
      getMaskedSecretStatuses(),
      db.select().from(paymentSettingsHistory).orderBy(desc(paymentSettingsHistory.createdAt)).limit(50),
      db.select().from(webhookLogs).orderBy(desc(webhookLogs.receivedAt)).limit(40),
    ]);
    res.json({
      config,
      secretStatuses,
      history,
      recentWebhooks,
      defaults: {
        upiId: OFFICIAL_UPI_ID,
        upiPayeeName: OFFICIAL_UPI_PAYEE,
        allowedWhatsAppTypes: ALLOWED_PAYMENT_WHATSAPP_TYPES,
      },
      webhookEndpoints: {
        razorpay: '/api/webhooks/razorpay',
        websiteEnquiry: '/api/integrations/website/enquiry',
        websiteOrder: '/api/integrations/website/order',
        websitePayment: '/api/integrations/website/payment',
        websiteCatalog: '/api/integrations/website/catalog',
      },
    });
  } catch (err) {
    console.error('Get payment settings error:', err);
    res.status(500).json({ error: 'Unable to load payment settings.' });
  }
});

const SECRET_FIELDS: Array<{ bodyField: string; dbKey: SecretKeyName; label: string }> = [
  { bodyField: 'razorpayKeySecret', dbKey: 'razorpay_key_secret', label: 'Razorpay Key Secret' },
  { bodyField: 'razorpayWebhookSecret', dbKey: 'razorpay_webhook_secret', label: 'Razorpay Webhook Secret' },
  { bodyField: 'whatsappAccessToken', dbKey: 'whatsapp_access_token', label: 'WhatsApp Access Token' },
  { bodyField: 'whatsappAppSecret', dbKey: 'whatsapp_app_secret', label: 'WhatsApp App Secret' },
  { bodyField: 'websiteWebhookSecret', dbKey: 'website_webhook_secret', label: 'Website Webhook Secret' },
];

superAdminRouter.put('/payment-settings', async (req: AuthRequest, res) => {
  try {
    const current = await getPaymentSettingsConfig();
    const body = (req.body ?? {}) as Record<string, unknown>;

    const nextMode = body.razorpayMode === 'LIVE' ? 'LIVE' : body.razorpayMode === 'TEST' ? 'TEST' : current.razorpayMode;
    const nextKeyId =
      typeof body.razorpayKeyId === 'string' ? body.razorpayKeyId.trim() : current.razorpayKeyId;
    const nextUpiId =
      typeof body.upiId === 'string' && body.upiId.trim() ? body.upiId.trim() : current.upiId || OFFICIAL_UPI_ID;
    const nextUpiPayee =
      typeof body.upiPayeeName === 'string' && body.upiPayeeName.trim()
        ? body.upiPayeeName.trim()
        : current.upiPayeeName || OFFICIAL_UPI_PAYEE;
    const nextUpiQrUrl =
      typeof body.upiQrImageUrl === 'string' ? safeHttpUrl(body.upiQrImageUrl) ?? '' : current.upiQrImageUrl;

    // Resolve whether secrets will exist after applying this update (for Live Mode Guard)
    const incomingKeySecret = typeof body.razorpayKeySecret === 'string' ? body.razorpayKeySecret.trim() : '';
    const incomingWebhookSecret =
      typeof body.razorpayWebhookSecret === 'string' ? body.razorpayWebhookSecret.trim() : '';
    const existingKeySecret = await getServerSecret('razorpay_key_secret');
    const existingWebhookSecret = await getServerSecret('razorpay_webhook_secret');

    if (nextMode === 'LIVE') {
      const guard = canEnableLiveRazorpayMode({
        keyId: nextKeyId,
        keySecretConfigured: Boolean(incomingKeySecret || existingKeySecret),
        webhookSecretConfigured: Boolean(incomingWebhookSecret || existingWebhookSecret),
      });
      if (!guard.allowed) {
        res.status(400).json({ error: guard.reason || 'Live mode requirements not met.' });
        return;
      }
    }

    const incomingTemplates =
      body.whatsappPaymentTemplates && typeof body.whatsappPaymentTemplates === 'object'
        ? (body.whatsappPaymentTemplates as Record<string, unknown>)
        : {};
    const mergedTemplates: Record<string, string> = { ...current.whatsappPaymentTemplates };
    for (const type of ALLOWED_PAYMENT_WHATSAPP_TYPES) {
      const val = incomingTemplates[type];
      if (typeof val === 'string' && val.trim()) {
        mergedTemplates[type] = val.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      }
    }

    const nextConfig = {
      ...DEFAULT_PAYMENT_SETTINGS,
      ...current,
      razorpayMode: nextMode,
      razorpayKeyId: nextKeyId,
      razorpayCheckoutEnabled:
        typeof body.razorpayCheckoutEnabled === 'boolean'
          ? body.razorpayCheckoutEnabled
          : current.razorpayCheckoutEnabled,
      razorpayPaymentLinksEnabled:
        typeof body.razorpayPaymentLinksEnabled === 'boolean'
          ? body.razorpayPaymentLinksEnabled
          : current.razorpayPaymentLinksEnabled,
      upiId: nextUpiId,
      upiPayeeName: nextUpiPayee,
      upiQrImageUrl: nextUpiQrUrl,
      currency: 'INR',
      defaultPaymentLinkExpiryHours: Math.max(
        1,
        Math.min(720, Number(body.defaultPaymentLinkExpiryHours ?? current.defaultPaymentLinkExpiryHours) || 72),
      ),
      allowPartialPayments:
        typeof body.allowPartialPayments === 'boolean'
          ? body.allowPartialPayments
          : current.allowPartialPayments,
      refundPolicyDays: Math.max(
        0,
        Math.min(180, Number(body.refundPolicyDays ?? current.refundPolicyDays) || 7),
      ),
      autoRefundEnabled:
        typeof body.autoRefundEnabled === 'boolean'
          ? body.autoRefundEnabled
          : current.autoRefundEnabled,
      whatsappPhoneNumberId:
        typeof body.whatsappPhoneNumberId === 'string'
          ? body.whatsappPhoneNumberId.trim()
          : current.whatsappPhoneNumberId,
      whatsappBusinessAccountId:
        typeof body.whatsappBusinessAccountId === 'string'
          ? body.whatsappBusinessAccountId.trim()
          : current.whatsappBusinessAccountId,
      whatsappPaymentTemplates: mergedTemplates,
      websiteUrl:
        typeof body.websiteUrl === 'string' && /^https?:\/\//i.test(body.websiteUrl.trim())
          ? body.websiteUrl.trim()
          : current.websiteUrl,
    };

    await db
      .insert(systemSettings)
      .values({
        key: 'payment_settings',
        value: nextConfig,
        description: 'FIXBYTE INDIA payment gateway, UPI, and Payment-Only WhatsApp configuration',
        updatedBy: req.sessionUser!.id,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: {
          value: nextConfig,
          updatedBy: req.sessionUser!.id,
          updatedAt: new Date(),
        },
      });

    const changeParts: string[] = [];
    if (nextConfig.razorpayMode !== current.razorpayMode) {
      changeParts.push(`Razorpay mode: ${current.razorpayMode} -> ${nextConfig.razorpayMode}`);
    }
    if (nextConfig.razorpayKeyId !== current.razorpayKeyId) {
      changeParts.push(`Razorpay Key ID updated`);
    }
    if (nextConfig.upiId !== current.upiId) {
      changeParts.push(`UPI ID updated to ${nextConfig.upiId}`);
    }
    if (nextConfig.razorpayCheckoutEnabled !== current.razorpayCheckoutEnabled) {
      changeParts.push(`Checkout ${nextConfig.razorpayCheckoutEnabled ? 'enabled' : 'disabled'}`);
    }
    if (nextConfig.razorpayPaymentLinksEnabled !== current.razorpayPaymentLinksEnabled) {
      changeParts.push(`Payment Links ${nextConfig.razorpayPaymentLinksEnabled ? 'enabled' : 'disabled'}`);
    }

    // Encrypt and store any non-empty secrets submitted (NEVER return plaintext back!)
    for (const f of SECRET_FIELDS) {
      const val = typeof body[f.bodyField] === 'string' ? (body[f.bodyField] as string).trim() : '';
      if (val && !val.startsWith('••••')) {
        const enc = encryptSecret(val);
        await db
          .insert(encryptedSecrets)
          .values({
            key: f.dbKey,
            ciphertext: enc.ciphertext,
            iv: enc.iv,
            authTag: enc.authTag,
            last4: enc.last4,
            updatedBy: req.sessionUser!.id,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: encryptedSecrets.key,
            set: {
              ciphertext: enc.ciphertext,
              iv: enc.iv,
              authTag: enc.authTag,
              last4: enc.last4,
              updatedBy: req.sessionUser!.id,
              updatedAt: new Date(),
            },
          });
        changeParts.push(`${f.label} rotated (encrypted)`);
      }
    }

    const summary = changeParts.length > 0 ? changeParts.join('; ') : 'Payment settings saved';
    await db.insert(paymentSettingsHistory).values({
      settingKey: 'payment_settings',
      changedBy: req.sessionUser!.id,
      actorEmail: req.sessionUser!.email,
      changeSummary: summary,
    });
    await writeAuditLog({
      actor: req.sessionUser,
      action: 'PAYMENT_SETTINGS_UPDATED',
      entityType: 'system_setting',
      entityId: 'payment_settings',
      details: { summary, razorpayMode: nextConfig.razorpayMode },
      req,
    });

    const [secretStatuses, history] = await Promise.all([
      getMaskedSecretStatuses(),
      db.select().from(paymentSettingsHistory).orderBy(desc(paymentSettingsHistory.createdAt)).limit(50),
    ]);
    res.json({ ok: true, config: nextConfig, secretStatuses, history, summary });
  } catch (err) {
    console.error('Update payment settings error:', err);
    res.status(500).json({ error: 'Unable to save payment settings.' });
  }
});

superAdminRouter.post('/payment-settings/test-razorpay', async (req: AuthRequest, res) => {
  try {
    const cfg = await getPaymentSettingsConfig();
    const keySecret = await getServerSecret('razorpay_key_secret');
    if (!cfg.razorpayKeyId || !keySecret) {
      res.status(400).json({
        ok: false,
        tested: false,
        error: 'Razorpay Key ID and Key Secret must be configured before testing.',
      });
      return;
    }
    const authHeader = `Basic ${Buffer.from(`${cfg.razorpayKeyId}:${keySecret}`).toString('base64')}`;
    const apiRes = await fetch('https://api.razorpay.com/v1/orders?count=1', {
      method: 'GET',
      headers: { Authorization: authHeader },
    });
    if (!apiRes.ok) {
      const text = await apiRes.text().catch(() => '');
      res.status(502).json({
        ok: false,
        tested: true,
        status: apiRes.status,
        error: `Razorpay rejected credentials (HTTP ${apiRes.status}). ${text.slice(0, 120)}`,
      });
      return;
    }
    await writeAuditLog({
      actor: req.sessionUser,
      action: 'RAZORPAY_CREDENTIALS_TESTED',
      entityType: 'system_setting',
      entityId: 'payment_settings',
      details: { mode: cfg.razorpayMode, result: 'OK' },
      req,
    });
    res.json({
      ok: true,
      tested: true,
      mode: cfg.razorpayMode,
      message: `Connected successfully to Razorpay API (${cfg.razorpayMode} mode).`,
    });
  } catch (err) {
    console.error('Razorpay credential test error:', err);
    res.status(502).json({
      ok: false,
      tested: true,
      error: 'Network error while reaching Razorpay API.',
    });
  }
});

// ==================== WEBSITE INTEGRATION OVERVIEW (fixbyteindiahook.vercel.app) ====================

superAdminRouter.get('/website-integration', async (_req, res) => {
  try {
    const [cfg, secretStatuses, webLeads, webOrders, linkCount, recentWebhooks] = await Promise.all([
      getPaymentSettingsConfig(),
      getMaskedSecretStatuses(),
      db.select({ id: leads.id }).from(leads).where(eq(leads.source, 'Website')),
      db.select({ id: orders.id }).from(orders).where(eq(orders.source, 'Website')),
      db.select({ value: count() }).from(paymentLinks),
      db
        .select()
        .from(webhookLogs)
        .where(eq(webhookLogs.source, 'WEBSITE'))
        .orderBy(desc(webhookLogs.receivedAt))
        .limit(40),
    ]);
    res.json({
      websiteUrl: cfg.websiteUrl || 'https://fixbyteindiahook.vercel.app',
      secretConfigured: secretStatuses.website_webhook_secret.configured,
      secretMasked: secretStatuses.website_webhook_secret.masked,
      stats: {
        syncedEnquiries: webLeads.length,
        syncedOrders: webOrders.length,
        paymentLinks: Number(linkCount[0]?.value ?? 0),
        acceptedWebhooks: recentWebhooks.filter((w) => w.status === 'PROCESSED').length,
        rejectedWebhooks: recentWebhooks.filter((w) => w.status === 'REJECTED_SIGNATURE').length,
      },
      endpoints: [
        { method: 'GET', path: '/api/integrations/website/catalog', purpose: 'Fetch approved active products & services' },
        { method: 'POST', path: '/api/integrations/website/enquiry', purpose: 'Sync signed customer enquiries into CRM' },
        { method: 'POST', path: '/api/integrations/website/order', purpose: 'Sync signed website orders using server-approved pricing' },
        { method: 'POST', path: '/api/integrations/website/payment', purpose: 'Sync payment claims (Manual UPI stays SUBMITTED)' },
      ],
      recentWebhooks,
    });
  } catch (err) {
    console.error('Website integration overview error:', err);
    res.status(500).json({ error: 'Unable to load website integration status.' });
  }
});

// ==================== MODULE 13 & 14: WEBSITE CMS & CONTENT ====================

superAdminRouter.get('/cms', async (_req, res) => {
  const [pages, portfolio, posts, faqs, testis] = await Promise.all([
    db.select().from(websitePages).orderBy(websitePages.slug),
    db.select().from(portfolioItems).orderBy(portfolioItems.sortOrder, desc(portfolioItems.createdAt)),
    db.select().from(blogPosts).orderBy(desc(blogPosts.publishedAt)),
    db.select().from(faqItems).orderBy(faqItems.sortOrder),
    db.select().from(testimonials).orderBy(desc(testimonials.createdAt)),
  ]);
  res.json({ pages, portfolio, blogPosts: posts, faqs, testimonials: testis });
});

superAdminRouter.put('/cms/pages/:slug', async (req: AuthRequest, res) => {
  const slug = String(req.params.slug).toLowerCase().replace(/[^a-z0-9-]/g, '');
  const title = String(req.body?.title ?? '').trim();
  if (!slug || !title) {
    res.status(400).json({ error: 'Slug and title are required.' });
    return;
  }
  const [row] = await db
    .insert(websitePages)
    .values({
      slug,
      title,
      subtitle: String(req.body?.subtitle ?? ''),
      heroCtaText: String(req.body?.heroCtaText ?? 'Get a Quote'),
      heroCtaLink: String(req.body?.heroCtaLink ?? '/quote'),
      bodyContent: String(req.body?.bodyContent ?? ''),
      seoTitle: String(req.body?.seoTitle ?? title),
      seoDescription: String(req.body?.seoDescription ?? ''),
      isPublished: req.body?.isPublished !== false,
      updatedBy: req.sessionUser!.id,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: websitePages.slug,
      set: {
        title,
        subtitle: String(req.body?.subtitle ?? ''),
        heroCtaText: String(req.body?.heroCtaText ?? 'Get a Quote'),
        heroCtaLink: String(req.body?.heroCtaLink ?? '/quote'),
        bodyContent: String(req.body?.bodyContent ?? ''),
        seoTitle: String(req.body?.seoTitle ?? title),
        seoDescription: String(req.body?.seoDescription ?? ''),
        isPublished: req.body?.isPublished !== false,
        updatedBy: req.sessionUser!.id,
        updatedAt: new Date(),
      },
    })
    .returning();
  await writeAuditLog({ actor: req.sessionUser, action: 'CMS_PAGE_UPDATED', entityType: 'website_page', entityId: slug, req });
  res.json({ page: row });
});

superAdminRouter.post('/cms/portfolio', async (req: AuthRequest, res) => {
  const title = String(req.body?.title ?? '').trim();
  const clientName = String(req.body?.clientName ?? '').trim();
  const category = String(req.body?.category ?? 'Web Development').trim();
  const summary = String(req.body?.summary ?? '').trim();
  if (!title || !clientName || !summary) {
    res.status(400).json({ error: 'Title, client name, and summary are required.' });
    return;
  }
  const [row] = await db
    .insert(portfolioItems)
    .values({
      title,
      clientName,
      category,
      summary,
      outcome: String(req.body?.outcome ?? ''),
      imageUrl: safeHttpUrl(req.body?.imageUrl),
      projectUrl: safeHttpUrl(req.body?.projectUrl),
      isFeatured: Boolean(req.body?.isFeatured),
      isPublished: true,
    })
    .returning();
  res.status(201).json({ item: row });
});

superAdminRouter.post('/cms/blog', async (req: AuthRequest, res) => {
  const title = String(req.body?.title ?? '').trim();
  const excerpt = String(req.body?.excerpt ?? '').trim();
  const content = String(req.body?.content ?? '').trim();
  if (!title || !excerpt || !content) {
    res.status(400).json({ error: 'Title, excerpt, and content are required.' });
    return;
  }
  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)}-${Date.now().toString(36).slice(-4)}`;
  const [row] = await db
    .insert(blogPosts)
    .values({
      slug,
      title,
      category: String(req.body?.category ?? 'Insights'),
      excerpt,
      content,
      coverImageUrl: safeHttpUrl(req.body?.coverImageUrl),
      authorName: req.sessionUser!.fullName,
      isPublished: req.body?.isPublished !== false,
    })
    .returning();
  res.status(201).json({ post: row });
});

superAdminRouter.post('/cms/faqs', async (req: AuthRequest, res) => {
  const question = String(req.body?.question ?? '').trim();
  const answer = String(req.body?.answer ?? '').trim();
  if (!question || !answer) {
    res.status(400).json({ error: 'Question and answer are required.' });
    return;
  }
  const [row] = await db
    .insert(faqItems)
    .values({ category: String(req.body?.category ?? 'General'), question, answer, isPublished: true })
    .returning();
  res.status(201).json({ faq: row });
});

superAdminRouter.post('/cms/testimonials', async (req: AuthRequest, res) => {
  const clientName = String(req.body?.clientName ?? '').trim();
  const companyName = String(req.body?.companyName ?? '').trim();
  const quote = String(req.body?.quote ?? '').trim();
  if (!clientName || !companyName || !quote) {
    res.status(400).json({ error: 'Client name, company, and quote are required.' });
    return;
  }
  const [row] = await db
    .insert(testimonials)
    .values({
      clientName,
      companyName,
      roleTitle: String(req.body?.roleTitle ?? 'Founder'),
      quote,
      rating: Math.max(1, Math.min(5, Number(req.body?.rating ?? 5))),
      isVerified: true,
      isPublished: true,
    })
    .returning();
  res.status(201).json({ testimonial: row });
});

// ==================== MODULE 15: CAREERS & RECRUITMENT ====================

superAdminRouter.get('/recruitment', async (_req, res) => {
  const [jobs, apps] = await Promise.all([
    db.select().from(jobPosts).orderBy(desc(jobPosts.createdAt)),
    db.select().from(jobApplications).orderBy(desc(jobApplications.createdAt)),
  ]);
  res.json({ jobs, applications: apps });
});

superAdminRouter.post('/recruitment/jobs', async (req: AuthRequest, res) => {
  const title = String(req.body?.title ?? '').trim();
  const department = String(req.body?.department ?? 'Sales').trim();
  const description = String(req.body?.description ?? '').trim();
  if (!title || !description) {
    res.status(400).json({ error: 'Job title and description are required.' });
    return;
  }
  const [{ value: jCnt }] = await db.select({ value: count() }).from(jobPosts);
  const [row] = await db
    .insert(jobPosts)
    .values({
      jobCode: formatCode('FB-JOB', Number(jCnt) + 1),
      title,
      department,
      employmentType: String(req.body?.employmentType ?? 'FULL_TIME'),
      location: String(req.body?.location ?? 'Remote / PAN India'),
      eligibility: String(req.body?.eligibility ?? ''),
      salaryInfo: String(req.body?.salaryInfo ?? 'Competitive'),
      incentiveInfo: String(req.body?.incentiveInfo ?? 'Performance incentives'),
      description,
      isOpen: true,
      createdBy: req.sessionUser!.id,
    })
    .returning();
  res.status(201).json({ job: row });
});

superAdminRouter.patch('/recruitment/applications/:id', async (req: AuthRequest, res) => {
  const status = String(req.body?.status ?? 'SHORTLISTED');
  const [app] = await db.select().from(jobApplications).where(eq(jobApplications.id, req.params.id)).limit(1);
  if (!app) {
    res.status(404).json({ error: 'Candidate application not found.' });
    return;
  }

  let inviteLink: string | null = null;
  let inviteId: string | null = app.convertedInviteId;
  if (status === 'APPROVED' && !app.convertedInviteId) {
    const rawToken = generateOpaqueToken();
    const roleCode = String(req.body?.roleCode ?? 'SALES_PARTNER');
    const [inv] = await db
      .insert(staffInvitations)
      .values({
        tokenHash: hashToken(rawToken),
        email: app.email.toLowerCase(),
        fullName: app.fullName,
        roleCode: roleCode === 'SUPER_ADMIN' ? 'SALES_PARTNER' : roleCode,
        workerType: roleCode === 'SALES_PARTNER' ? 'PARTNER' : 'EMPLOYEE',
        invitedBy: req.sessionUser!.id,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      })
      .returning();
    inviteId = inv.id;
    inviteLink = `/invite/${rawToken}`;
  }

  const [updated] = await db
    .update(jobApplications)
    .set({
      status,
      interviewDate: typeof req.body?.interviewDate === 'string' ? req.body.interviewDate : app.interviewDate,
      reviewNote: typeof req.body?.reviewNote === 'string' ? req.body.reviewNote : app.reviewNote,
      convertedInviteId: inviteId,
      updatedAt: new Date(),
    })
    .where(eq(jobApplications.id, app.id))
    .returning();
  res.json({ application: updated, inviteLink });
});

// ==================== MODULE 16: CUSTOMER ENQUIRIES ====================

superAdminRouter.get('/enquiries', async (_req, res) => {
  const rows = await db.select().from(customerEnquiries).orderBy(desc(customerEnquiries.createdAt));
  res.json({ enquiries: rows });
});

superAdminRouter.patch('/enquiries/:id', async (req: AuthRequest, res) => {
  const status = String(req.body?.status ?? 'CONTACTED');
  const notes = typeof req.body?.notes === 'string' ? req.body.notes : null;
  const [updated] = await db
    .update(customerEnquiries)
    .set({ status, notes, updatedAt: new Date() })
    .where(eq(customerEnquiries.id, req.params.id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Enquiry not found.' });
    return;
  }
  res.json({ enquiry: updated });
});

// ==================== MODULE 17: MARKETING & OFFERS ====================

superAdminRouter.get('/marketing', async (_req, res) => {
  const [coupons, campaigns] = await Promise.all([
    db.select().from(marketingCoupons).orderBy(desc(marketingCoupons.createdAt)),
    db.select().from(marketingCampaigns).orderBy(desc(marketingCampaigns.createdAt)),
  ]);
  res.json({ coupons, campaigns });
});

superAdminRouter.post('/marketing/coupons', async (req: AuthRequest, res) => {
  const code = String(req.body?.code ?? '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const title = String(req.body?.title ?? '').trim();
  if (!code || !title) {
    res.status(400).json({ error: 'Coupon code and title are required.' });
    return;
  }
  const discountType = req.body?.discountType === 'FLAT' ? 'FLAT' : 'PERCENT';
  const discountValue =
    discountType === 'FLAT' ? rupeesToPaise(req.body?.discountValue ?? 0) : Math.max(1, Math.min(80, Number(req.body?.discountValue ?? 5)));
  const [row] = await db
    .insert(marketingCoupons)
    .values({
      code,
      title,
      discountType,
      discountValue,
      maxDiscountPaise: rupeesToPaise(req.body?.maxDiscountRupees ?? 0),
      minOrderPaise: rupeesToPaise(req.body?.minOrderRupees ?? 0),
      validUntil: typeof req.body?.validUntil === 'string' ? req.body.validUntil || null : null,
      usageLimit: Math.max(1, Number(req.body?.usageLimit ?? 100)),
      createdBy: req.sessionUser!.id,
    })
    .returning();
  res.status(201).json({ coupon: row });
});

superAdminRouter.post('/marketing/campaigns', async (req: AuthRequest, res) => {
  const name = String(req.body?.name ?? '').trim();
  const channel = String(req.body?.channel ?? 'WhatsApp').trim();
  const sourceTag = String(req.body?.sourceTag ?? name.toLowerCase().replace(/\s+/g, '_')).trim();
  if (!name) {
    res.status(400).json({ error: 'Campaign name is required.' });
    return;
  }
  const [row] = await db
    .insert(marketingCampaigns)
    .values({
      name,
      channel,
      offerText: String(req.body?.offerText ?? ''),
      sourceTag,
      budgetPaise: rupeesToPaise(req.body?.budgetRupees ?? 0),
      startDate: req.body?.startDate || null,
      endDate: req.body?.endDate || null,
      createdBy: req.sessionUser!.id,
    })
    .returning();
  res.status(201).json({ campaign: row });
});

// ==================== MODULE 18 & 19: WHATSAPP & EMAIL MANAGEMENT ====================

superAdminRouter.get('/communications', async (_req, res) => {
  const [waTemplates, waConsents, waLogs, emTemplates, emLogs, cfg, tokenSecret] = await Promise.all([
    db.select().from(whatsappTemplates).orderBy(desc(whatsappTemplates.createdAt)),
    db.select().from(whatsappConsents).orderBy(desc(whatsappConsents.updatedAt)),
    db.select().from(whatsappMessages).orderBy(desc(whatsappMessages.createdAt)).limit(50),
    db.select().from(emailTemplates).orderBy(emailTemplates.category, emailTemplates.name),
    db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(50),
    getPaymentSettingsConfig(),
    getServerSecret('whatsapp_access_token'),
  ]);
  res.json({
    whatsappTemplates: waTemplates,
    whatsappConsents: waConsents,
    whatsappLogs: waLogs,
    emailTemplates: emTemplates,
    emailLogs: emLogs,
    whatsappConfigured: Boolean(cfg.whatsappPhoneNumberId && tokenSecret),
    smtpConfigured: Boolean(process.env['SMTP_HOST'] && process.env['SMTP_USER']),
    allowedPaymentTypes: ALLOWED_PAYMENT_WHATSAPP_TYPES,
  });
});

superAdminRouter.post('/whatsapp/templates', async (req: AuthRequest, res) => {
  const name = String(req.body?.name ?? '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const body = String(req.body?.body ?? '').trim();
  const messageType = String(req.body?.category ?? 'PAYMENT_REQUEST').trim().toUpperCase();
  if (!name || !body) {
    res.status(400).json({ error: 'Template name and body are required.' });
    return;
  }
  // Enforce WhatsApp Payment-Only Policy on template creation
  const check = validatePaymentOnlyWhatsAppMessage({
    messageType: ALLOWED_PAYMENT_WHATSAPP_TYPES.includes(messageType as (typeof ALLOWED_PAYMENT_WHATSAPP_TYPES)[number])
      ? messageType
      : 'PAYMENT_REQUEST',
    body,
  });
  const categoryAllowed =
    messageType === 'PAYMENT' ||
    messageType === 'UTILITY' ||
    ALLOWED_PAYMENT_WHATSAPP_TYPES.includes(messageType as (typeof ALLOWED_PAYMENT_WHATSAPP_TYPES)[number]);
  if (!categoryAllowed || !check.allowed) {
    await writeSecurityEvent({
      eventType: 'WHATSAPP_NON_PAYMENT_TEMPLATE_BLOCKED',
      severity: 'WARNING',
      actorId: req.sessionUser!.id,
      description: `Blocked non-payment WhatsApp template "${name}" (${messageType}) by ${req.sessionUser!.email}: ${check.reason || 'Disallowed category'}`,
      req,
    });
    res.status(403).json({
      error: check.reason || 'WhatsApp is strictly restricted to payment-related templates only.',
    });
    return;
  }
  const [row] = await db
    .insert(whatsappTemplates)
    .values({
      name,
      category: 'Payment',
      body,
      approvalStatus: String(req.body?.approvalStatus ?? 'DRAFT'),
    })
    .returning();
  res.status(201).json({ template: row });
});

superAdminRouter.post('/email/templates', async (req: AuthRequest, res) => {
  const code = String(req.body?.code ?? '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const name = String(req.body?.name ?? '').trim();
  const subject = String(req.body?.subject ?? '').trim();
  const body = String(req.body?.body ?? '').trim();
  if (!code || !name || !subject || !body) {
    res.status(400).json({ error: 'All template fields are required.' });
    return;
  }
  const [row] = await db
    .insert(emailTemplates)
    .values({ code, name, category: String(req.body?.category ?? 'Sales'), subject, body })
    .onConflictDoUpdate({
      target: emailTemplates.code,
      set: { name, subject, body, updatedAt: new Date() },
    })
    .returning();
  res.status(201).json({ template: row });
});

superAdminRouter.post('/email/log', async (req: AuthRequest, res) => {
  const recipientEmail = String(req.body?.recipientEmail ?? '').trim().toLowerCase();
  const subject = String(req.body?.subject ?? '').trim();
  const body = String(req.body?.body ?? '').trim();
  if (!recipientEmail || !subject || !body) {
    res.status(400).json({ error: 'Recipient, subject, and body are required.' });
    return;
  }
  const smtpReady = Boolean(process.env['SMTP_HOST'] && process.env['SMTP_USER']);
  const [row] = await db
    .insert(emailLogs)
    .values({
      recipientEmail,
      recipientName: req.body?.recipientName || null,
      templateCode: req.body?.templateCode || null,
      subject,
      body,
      status: smtpReady ? 'QUEUED' : 'LOGGED',
      errorMessage: smtpReady ? null : 'SMTP credentials not configured — stored in outbound log.',
      sentBy: req.sessionUser!.id,
    })
    .returning();
  res.status(201).json({ log: row });
});

// ==================== MODULE 22: DOCUMENTS & AGREEMENTS ====================

superAdminRouter.get('/documents', async (_req, res) => {
  const [docs, rules] = await Promise.all([
    db.select().from(companyDocuments).orderBy(desc(companyDocuments.createdAt)),
    db.select().from(staffRules).orderBy(desc(staffRules.version), staffRules.ruleNumber),
  ]);
  res.json({ documents: docs, rules });
});

superAdminRouter.post('/documents', async (req: AuthRequest, res) => {
  const title = String(req.body?.title ?? '').trim();
  const category = String(req.body?.category ?? 'POLICY');
  if (!title) {
    res.status(400).json({ error: 'Document title is required.' });
    return;
  }
  const [{ value: dCnt }] = await db.select({ value: count() }).from(companyDocuments);
  const [row] = await db
    .insert(companyDocuments)
    .values({
      docCode: formatCode('FB-DOC', Number(dCnt) + 1),
      title,
      category,
      targetRole: String(req.body?.targetRole ?? 'ALL'),
      fileUrl: safeHttpUrl(req.body?.fileUrl),
      version: String(req.body?.version ?? '1.0'),
      description: String(req.body?.description ?? ''),
      isConfidential: Boolean(req.body?.isConfidential),
      uploadedBy: req.sessionUser!.id,
    })
    .returning();
  res.status(201).json({ document: row });
});

// ==================== MODULE 24: BACKUP & RESTORE ====================

superAdminRouter.get('/backups', async (_req, res) => {
  const rows = await db
    .select({
      id: databaseBackups.id,
      backupCode: databaseBackups.backupCode,
      label: databaseBackups.label,
      tablesSummary: databaseBackups.tablesSummary,
      rowCount: databaseBackups.rowCount,
      snapshotSizeBytes: databaseBackups.snapshotSizeBytes,
      checksumSha256: databaseBackups.checksumSha256,
      status: databaseBackups.status,
      createdAt: databaseBackups.createdAt,
    })
    .from(databaseBackups)
    .orderBy(desc(databaseBackups.createdAt));
  res.json({ backups: rows });
});

superAdminRouter.post('/backups', async (req: AuthRequest, res) => {
  try {
    const label = String(req.body?.label ?? `Scheduled snapshot ${new Date().toISOString().slice(0, 10)}`).trim();
    const [srvRows, prodRows, leadRows, custRows, qRows, oRows, pRows, cRows, prjRows, cmsRows] =
      await Promise.all([
        db.select().from(services),
        db.select().from(products),
        db.select().from(leads),
        db.select().from(customers),
        db.select().from(quotations),
        db.select().from(orders),
        db.select().from(payments),
        db.select().from(commissions),
        db.select().from(projects),
        db.select().from(websitePages),
      ]);

    const snapshot: Record<string, unknown[]> = {
      services: srvRows,
      products: prodRows,
      leads: leadRows,
      customers: custRows,
      quotations: qRows,
      orders: oRows,
      payments: pRows,
      commissions: cRows,
      projects: prjRows,
      website_pages: cmsRows,
    };

    const tablesSummary: Record<string, number> = {};
    let totalRows = 0;
    for (const [k, v] of Object.entries(snapshot)) {
      tablesSummary[k] = v.length;
      totalRows += v.length;
    }

    const serialized = JSON.stringify(snapshot);
    const checksumSha256 = crypto.createHash('sha256').update(serialized).digest('hex');
    const [{ value: bCnt }] = await db.select({ value: count() }).from(databaseBackups);

    const [created] = await db
      .insert(databaseBackups)
      .values({
        backupCode: formatCode('FB-BKP', Number(bCnt) + 1),
        label,
        tablesSummary,
        rowCount: totalRows,
        snapshotSizeBytes: Buffer.byteLength(serialized, 'utf8'),
        checksumSha256,
        snapshotData: snapshot,
        status: 'COMPLETED',
        createdBy: req.sessionUser!.id,
      })
      .returning({
        id: databaseBackups.id,
        backupCode: databaseBackups.backupCode,
        label: databaseBackups.label,
        tablesSummary: databaseBackups.tablesSummary,
        rowCount: databaseBackups.rowCount,
        snapshotSizeBytes: databaseBackups.snapshotSizeBytes,
        checksumSha256: databaseBackups.checksumSha256,
        status: databaseBackups.status,
        createdAt: databaseBackups.createdAt,
      });

    await writeAuditLog({
      actor: req.sessionUser,
      action: 'DATABASE_BACKUP_CREATED',
      entityType: 'database_backup',
      entityId: created.id,
      details: { backupCode: created.backupCode, rowCount: totalRows, checksumSha256 },
      req,
    });

    res.status(201).json({ backup: created });
  } catch (err) {
    console.error('Create backup error:', err);
    res.status(500).json({ error: 'Unable to create database backup snapshot.' });
  }
});

superAdminRouter.get('/backups/:id/download', async (req: AuthRequest, res) => {
  const [row] = await db.select().from(databaseBackups).where(eq(databaseBackups.id, req.params.id)).limit(1);
  if (!row) {
    res.status(404).json({ error: 'Backup not found.' });
    return;
  }
  await writeAuditLog({
    actor: req.sessionUser,
    action: 'DATABASE_BACKUP_EXPORTED',
    entityType: 'database_backup',
    entityId: row.id,
    details: { backupCode: row.backupCode },
    req,
  });
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${row.backupCode}.json"`);
  res.send(JSON.stringify({ meta: { backupCode: row.backupCode, checksumSha256: row.checksumSha256, createdAt: row.createdAt }, data: row.snapshotData }, null, 2));
});

// ==================== STAFF WORKSPACE TRAINING ====================

staffWorkspaceRouter.get('/training', requireSession(), async (req: AuthRequest, res) => {
  await ensureSystemDefaults();
  const [courses, progress] = await Promise.all([
    db.select().from(trainingCourses).where(eq(trainingCourses.isActive, true)).orderBy(trainingCourses.sortOrder),
    db.select().from(trainingProgress).where(eq(trainingProgress.userId, req.sessionUser!.id)),
  ]);
  const completedIds = new Set(progress.filter((p) => p.completed).map((p) => p.courseId));
  res.json({
    courses: courses.map((c) => ({ ...c, completed: completedIds.has(c.id) })),
    completedCount: completedIds.size,
  });
});

staffWorkspaceRouter.post('/training/:courseId/complete', requireSession(), async (req: AuthRequest, res) => {
  await db
    .insert(trainingProgress)
    .values({ userId: req.sessionUser!.id, courseId: req.params.courseId, completed: true, score: 100 })
    .onConflictDoNothing();
  res.json({ ok: true });
});

// ==================== PUBLIC CMS & ENQUIRIES ====================

cmsPublicRouter.get('/products', async (_req, res) => {
  await ensureSystemDefaults();
  const rows = await db
    .select()
    .from(products)
    .where(and(eq(products.status, 'ACTIVE'), eq(products.isVisible, true)))
    .orderBy(desc(products.isFeatured), products.name);
  res.json({ products: rows });
});

cmsPublicRouter.get('/cms/summary', async (_req, res) => {
  await ensureSystemDefaults();
  const [pages, portfolio, posts, faqs, testis, jobs, srvs, prods] = await Promise.all([
    db.select().from(websitePages).where(eq(websitePages.isPublished, true)),
    db.select().from(portfolioItems).where(eq(portfolioItems.isPublished, true)).orderBy(portfolioItems.sortOrder),
    db.select().from(blogPosts).where(eq(blogPosts.isPublished, true)).orderBy(desc(blogPosts.publishedAt)),
    db.select().from(faqItems).where(eq(faqItems.isPublished, true)).orderBy(faqItems.sortOrder),
    db.select().from(testimonials).where(eq(testimonials.isPublished, true)).orderBy(desc(testimonials.createdAt)),
    db.select().from(jobPosts).where(eq(jobPosts.isOpen, true)).orderBy(desc(jobPosts.createdAt)),
    db.select().from(services).where(and(eq(services.isActive, true), eq(services.isArchived, false))).orderBy(services.category),
    db.select().from(products).where(and(eq(products.status, 'ACTIVE'), eq(products.isVisible, true))).orderBy(desc(products.isFeatured)),
  ]);
  res.json({ pages, portfolio, blogPosts: posts, faqs, testimonials: testis, jobs, services: srvs, products: prods });
});

cmsPublicRouter.post('/enquiries', async (req, res) => {
  try {
    const fullName = String(req.body?.fullName ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const subject = String(req.body?.subject ?? 'General Enquiry').trim();
    const message = String(req.body?.message ?? '').trim();
    if (fullName.length < 2 || phone.length < 7 || message.length < 5) {
      res.status(400).json({ error: 'Please provide your name, phone number, and message.' });
      return;
    }
    const [{ value: eCnt }] = await db.select({ value: count() }).from(customerEnquiries);
    const [created] = await db
      .insert(customerEnquiries)
      .values({
        enquiryCode: formatCode('FB-ENQ', Number(eCnt) + 1),
        fullName,
        phone,
        email: typeof req.body?.email === 'string' && req.body.email.trim() ? req.body.email.trim().toLowerCase() : null,
        companyName: typeof req.body?.companyName === 'string' ? req.body.companyName.trim() || null : null,
        subject,
        serviceInterest: typeof req.body?.serviceInterest === 'string' ? req.body.serviceInterest.trim() || null : null,
        budgetText: typeof req.body?.budgetText === 'string' ? req.body.budgetText.trim() || null : null,
        message,
        sourcePage: typeof req.body?.sourcePage === 'string' ? req.body.sourcePage.slice(0, 80) : '/contact',
        status: 'NEW',
      })
      .returning({ enquiryCode: customerEnquiries.enquiryCode });

    if (req.body?.whatsappConsent) {
      await db
        .insert(whatsappConsents)
        .values({ phone, customerName: fullName, optedIn: true, source: 'Website Enquiry' })
        .onConflictDoNothing();
    }

    res.status(201).json({ ok: true, enquiryCode: created.enquiryCode });
  } catch (err) {
    console.error('Public enquiry error:', err);
    res.status(500).json({ error: 'Unable to submit enquiry right now.' });
  }
});

cmsPublicRouter.post('/job-applications', async (req, res) => {
  try {
    const fullName = String(req.body?.fullName ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const phone = String(req.body?.phone ?? '').trim();
    const location = String(req.body?.location ?? '').trim();
    const experience = String(req.body?.experience ?? '').trim();
    const skills = String(req.body?.skills ?? '').trim();
    if (!fullName || !email || !phone || !location || !experience || !skills) {
      res.status(400).json({ error: 'Please complete all required application fields.' });
      return;
    }
    const [{ value: aCnt }] = await db.select({ value: count() }).from(jobApplications);
    const [row] = await db
      .insert(jobApplications)
      .values({
        appCode: formatCode('FB-JAP', Number(aCnt) + 1),
        jobId: req.body?.jobId || null,
        fullName,
        email,
        phone,
        location,
        experience,
        skills,
        resumeUrl: safeHttpUrl(req.body?.resumeUrl),
        coverNote: String(req.body?.coverNote ?? ''),
        status: 'NEW',
      })
      .returning({ appCode: jobApplications.appCode });
    res.status(201).json({ ok: true, appCode: row.appCode });
  } catch (err) {
    console.error('Job application error:', err);
    res.status(500).json({ error: 'Unable to submit job application.' });
  }
});

cmsPublicRouter.post('/track-visit', async (req, res) => {
  try {
    const pagePath = String(req.body?.pagePath ?? '/').slice(0, 120);
    const source = String(req.body?.source ?? 'Direct').slice(0, 60);
    const referrer = typeof req.body?.referrer === 'string' ? req.body.referrer.slice(0, 200) : null;
    await db.insert(websiteVisits).values({ pagePath, source, referrer });
    res.status(201).json({ ok: true });
  } catch {
    res.status(200).json({ ok: false });
  }
});
