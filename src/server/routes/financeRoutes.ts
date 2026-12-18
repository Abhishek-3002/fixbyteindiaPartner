import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  commissions,
  commissionTransactions,
  customers,
  expenses,
  leads,
  notifications,
  orders,
  payments,
  profiles,
  projects,
  quotations,
  refunds,
  services,
} from '../../db/schema.ts';
import { count, desc, eq } from 'drizzle-orm';
import {
  calculateEligibleCommissionFromPayment,
  calculateQuotationTotals,
  calculateRefundReversalPaise,
  canTransitionCommission,
  formatCode,
  hasPermission,
  rupeesToPaise,
} from '../../lib/businessLogic.ts';
import { canVerifyPaymentClaim, computeOrderPaymentSummary } from '../../lib/paymentLogic.ts';
import {
  requirePermission,
  requireSession,
  writeAuditLog,
  type AuthRequest,
} from '../authUtils.ts';
import { writePaymentAuditEvent } from '../paymentSettingsService.ts';

export const financeRouter = Router();

// ==================== QUOTATIONS ====================

financeRouter.get('/quotations', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canSeeAll =
      hasPermission(user.roleCode, 'quotations.approve', user.overrides) ||
      hasPermission(user.roleCode, 'finance.view', user.overrides);

    const rows = canSeeAll
      ? await db.select().from(quotations).orderBy(desc(quotations.createdAt))
      : await db
          .select()
          .from(quotations)
          .where(eq(quotations.requestedBy, user.id))
          .orderBy(desc(quotations.createdAt));

    res.json({ quotations: rows });
  } catch (err) {
    console.error('Fetch quotations error:', err);
    res.status(500).json({ error: 'Unable to load quotations.' });
  }
});

const quotationSchema = z.object({
  leadId: z.string().uuid().optional().or(z.literal('')),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(7).max(20),
  customerEmail: z.string().trim().email().optional().or(z.literal('')),
  businessName: z.string().trim().max(150).optional().or(z.literal('')),
  serviceId: z.string().uuid(),
  unitPriceRupees: z.union([z.number(), z.string()]).optional(),
  discountRupees: z.union([z.number(), z.string()]).optional(),
  thirdPartyExpensesRupees: z.union([z.number(), z.string()]).optional(),
  validityDate: z.string().trim().min(8),
  notes: z.string().trim().max(1000).optional(),
});

financeRouter.post(
  '/quotations',
  requireSession(),
  requirePermission('quotations.request'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const parsed = quotationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid quotation data.' });
        return;
      }

      const d = parsed.data;
      const [srv] = await db.select().from(services).where(eq(services.id, d.serviceId)).limit(1);
      if (!srv || srv.isArchived) {
        res.status(404).json({ error: 'Selected service is unavailable.' });
        return;
      }

      const canManagePricing = hasPermission(user.roleCode, 'services.manage', user.overrides);
      // Staff cannot override official starting price — only authorized Admin/pricing manager can
      const unitPricePaise =
        canManagePricing && d.unitPriceRupees !== undefined
          ? Math.max(srv.minPricePaise, rupeesToPaise(d.unitPriceRupees))
          : srv.startingPricePaise;

      const requestedDiscountPaise = rupeesToPaise(d.discountRupees ?? 0);
      const maxAllowedDiscountPaise = Math.round((unitPricePaise * srv.maxDiscountPercent) / 100);
      const discountPaise = canManagePricing
        ? requestedDiscountPaise
        : Math.min(requestedDiscountPaise, maxAllowedDiscountPaise);

      const thirdPartyPaise = rupeesToPaise(d.thirdPartyExpensesRupees ?? 0);

      const calc = calculateQuotationTotals({
        unitPricePaise,
        discountPaise,
        thirdPartyExpensesPaise: thirdPartyPaise,
        gstPercent: srv.gstPercent,
        commissionPercent: srv.commissionPercent,
      });

      const [{ value: qCount }] = await db.select({ value: count() }).from(quotations);
      const quotationNumber = formatCode('FB-QT', Number(qCount) + 1);

      const [created] = await db
        .insert(quotations)
        .values({
          quotationNumber,
          leadId: d.leadId || null,
          customerName: d.customerName,
          customerPhone: d.customerPhone,
          customerEmail: d.customerEmail || null,
          businessName: d.businessName || null,
          serviceId: srv.id,
          serviceNameSnapshot: srv.name,
          unitPricePaise,
          discountPaise,
          thirdPartyExpensesPaise: thirdPartyPaise,
          gstPercentSnapshot: srv.gstPercent,
          gstAmountPaise: calc.gstAmountPaise,
          totalPayablePaise: calc.totalPayablePaise,
          commissionPercentSnapshot: srv.commissionPercent,
          validityDate: d.validityDate,
          terms: srv.terms,
          notes: d.notes || null,
          status: 'REQUESTED',
          requestedBy: user.id,
        })
        .returning();

      if (d.leadId) {
        await db
          .update(leads)
          .set({ status: 'Quotation Requested', updatedAt: new Date() })
          .where(eq(leads.id, d.leadId));
      }

      await writeAuditLog({
        actor: user,
        action: 'QUOTATION_REQUESTED',
        entityType: 'quotation',
        entityId: created.id,
        details: { quotationNumber, totalPayablePaise: calc.totalPayablePaise },
        req,
      });

      res.status(201).json({ quotation: created });
    } catch (err) {
      console.error('Create quotation error:', err);
      res.status(500).json({ error: 'Unable to create quotation.' });
    }
  },
);

financeRouter.post(
  '/quotations/:id/status',
  requireSession(),
  requirePermission('quotations.approve'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const nextStatus = String(req.body?.status ?? '');
      if (!['APPROVED', 'SENT', 'ACCEPTED', 'REJECTED'].includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid quotation status.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(quotations)
        .where(eq(quotations.id, req.params.id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Quotation not found.' });
        return;
      }

      const [updated] = await db
        .update(quotations)
        .set({
          status: nextStatus,
          approvedBy: nextStatus === 'APPROVED' ? user.id : existing.approvedBy,
          approvedAt: nextStatus === 'APPROVED' ? new Date() : existing.approvedAt,
          updatedAt: new Date(),
        })
        .where(eq(quotations.id, existing.id))
        .returning();

      if (existing.leadId && (nextStatus === 'SENT' || nextStatus === 'APPROVED')) {
        await db
          .update(leads)
          .set({ status: nextStatus === 'SENT' ? 'Quotation Sent' : 'Quotation Sent', updatedAt: new Date() })
          .where(eq(leads.id, existing.leadId));
      }

      await writeAuditLog({
        actor: user,
        action: `QUOTATION_${nextStatus}`,
        entityType: 'quotation',
        entityId: existing.id,
        details: { quotationNumber: existing.quotationNumber },
        req,
      });

      res.json({ quotation: updated });
    } catch (err) {
      console.error('Quotation status error:', err);
      res.status(500).json({ error: 'Unable to update quotation.' });
    }
  },
);

// ==================== PAYMENTS & VERIFICATION ====================

financeRouter.get('/payments', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canSeeAll = hasPermission(user.roleCode, 'finance.view', user.overrides);
    const rows = canSeeAll
      ? await db.select().from(payments).orderBy(desc(payments.createdAt))
      : await db
          .select()
          .from(payments)
          .where(eq(payments.recordedBy, user.id))
          .orderBy(desc(payments.createdAt));

    res.json({ payments: rows });
  } catch (err) {
    console.error('Fetch payments error:', err);
    res.status(500).json({ error: 'Unable to load payments.' });
  }
});

const paymentSchema = z.object({
  quotationId: z.string().uuid().optional().or(z.literal('')),
  orderId: z.string().uuid().optional().or(z.literal('')),
  customerName: z.string().trim().min(2).max(120),
  method: z.enum(['UPI', 'BANK_TRANSFER', 'CASH', 'GATEWAY']),
  transactionRef: z.string().trim().min(4).max(100),
  amountRupees: z.union([z.number(), z.string()]),
  notes: z.string().trim().max(500).optional(),
});

financeRouter.post('/payments', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment record.' });
      return;
    }

    const d = parsed.data;
    const amountPaise = rupeesToPaise(d.amountRupees);
    if (amountPaise <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }

    // Prevent duplicate transaction reference
    const existingRef = await db
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.transactionRef, d.transactionRef))
      .limit(1);
    if (existingRef.length > 0) {
      res.status(409).json({ error: 'A payment with this transaction reference already exists.' });
      return;
    }

    const [{ value: pCount }] = await db.select({ value: count() }).from(payments);
    const paymentCode = formatCode('FB-PAY', Number(pCount) + 1);

    // Always enters PENDING_VERIFICATION — never treated as verified automatically!
    const [created] = await db
      .insert(payments)
      .values({
        paymentCode,
        quotationId: d.quotationId || null,
        orderId: d.orderId || null,
        customerName: d.customerName,
        method: d.method,
        transactionRef: d.transactionRef,
        amountPaise,
        recordedBy: user.id,
        status: 'PENDING_VERIFICATION',
        notes: d.notes || null,
      })
      .returning();

    if (d.quotationId) {
      const [qt] = await db
        .select({ leadId: quotations.leadId })
        .from(quotations)
        .where(eq(quotations.id, d.quotationId))
        .limit(1);
      if (qt?.leadId) {
        await db
          .update(leads)
          .set({ status: 'Payment Pending', updatedAt: new Date() })
          .where(eq(leads.id, qt.leadId));
      }
    }

    await writeAuditLog({
      actor: user,
      action: 'PAYMENT_RECORDED_PENDING',
      entityType: 'payment',
      entityId: created.id,
      details: { paymentCode, transactionRef: d.transactionRef, amountPaise },
      req,
    });

    res.status(201).json({ payment: created });
  } catch (err) {
    console.error('Create payment error:', err);
    res.status(500).json({ error: 'Unable to record payment.' });
  }
});

/**
 * Atomic Finance Verification:
 * Verifies payment -> Creates/updates Order & Invoice -> Auto-creates Project ->
 * Generates eligible service-wise Commission (excluding GST & third-party expenses) ->
 * Writes append-only commission transaction record!
 */
financeRouter.post(
  '/payments/:id/verify',
  requireSession(),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const canVerify =
        hasPermission(user.roleCode, 'payment.verify', user.overrides) ||
        hasPermission(user.roleCode, 'finance.verify_payment', user.overrides);
      if (!canVerify) {
        res.status(403).json({ error: 'You do not have permission to verify payments.' });
        return;
      }
      const paymentId = req.params.id;
      const verificationNotes = String(req.body?.notes ?? '').trim();

      const outcome = await db.transaction(async (tx) => {
        const [pay] = await tx
          .select()
          .from(payments)
          .where(eq(payments.id, paymentId))
          .for('update');

        if (!pay) return { error: 'Payment not found.', status: 404 as const };
        if (!['PENDING_VERIFICATION', 'SUBMITTED', 'UNDER_VERIFICATION'].includes(pay.status)) {
          return { error: `Payment is already ${pay.status}.`, status: 409 as const };
        }

        // Strict fraud-control rule: no user may approve their own submitted payment claim
        const selfCheck = canVerifyPaymentClaim({ actorId: user.id, recordedById: pay.recordedBy });
        if (!selfCheck.allowed) {
          return { error: selfCheck.reason, status: 403 as const };
        }

        let orderRecord: typeof orders.$inferSelect | null = null;
        let salesOwnerId: string | null = pay.recordedBy;
        let leadState: string | null = null;
        let leadCity: string | null = null;

        if (pay.orderId) {
          const [existingOrder] = await tx
            .select()
            .from(orders)
            .where(eq(orders.id, pay.orderId))
            .for('update');
          if (existingOrder) {
            const nextCollected = existingOrder.collectedPaise + pay.amountPaise;
            const summary = computeOrderPaymentSummary({
              totalAmountPaise: existingOrder.totalAmountPaise,
              collectedPaise: nextCollected,
              refundedPaise: existingOrder.refundedPaise,
            });
            const [updatedOrder] = await tx
              .update(orders)
              .set({
                collectedPaise: nextCollected,
                paymentStatus: summary.paymentStatus,
                status: summary.paymentStatus === 'VERIFIED' ? 'Confirmed' : summary.paymentStatus === 'PARTIALLY_PAID' ? 'Partially Paid' : existingOrder.status,
                updatedAt: new Date(),
              })
              .where(eq(orders.id, existingOrder.id))
              .returning();
            orderRecord = updatedOrder;
            salesOwnerId = updatedOrder.salesOwnerId ?? pay.recordedBy;
          }
        } else if (pay.quotationId) {
          const [qt] = await tx
            .select()
            .from(quotations)
            .where(eq(quotations.id, pay.quotationId))
            .limit(1);

          if (qt) {
            salesOwnerId = qt.requestedBy ?? pay.recordedBy;
            let customerId = qt.customerId;
            if (qt.leadId) {
              const [ld] = await tx.select().from(leads).where(eq(leads.id, qt.leadId)).limit(1);
              if (ld) {
                leadState = ld.state;
                leadCity = ld.city;
                if (!customerId && !ld.convertedCustomerId) {
                  const [{ value: cusCnt }] = await tx.select({ value: count() }).from(customers);
                  const [newCus] = await tx
                    .insert(customers)
                    .values({
                      customerCode: formatCode('FB-CUS', Number(cusCnt) + 1),
                      name: ld.customerName,
                      businessName: ld.businessName,
                      businessCategory: ld.businessCategory,
                      phone: ld.phone,
                      whatsappNumber: ld.whatsappNumber,
                      email: ld.email,
                      city: ld.city,
                      state: ld.state,
                      assignedTo: ld.assignedTo,
                    })
                    .returning();
                  customerId = newCus.id;
                  await tx
                    .update(leads)
                    .set({ status: 'Won', convertedCustomerId: newCus.id, updatedAt: new Date() })
                    .where(eq(leads.id, ld.id));
                } else {
                  customerId = customerId ?? ld.convertedCustomerId;
                  await tx
                    .update(leads)
                    .set({ status: 'Won', updatedAt: new Date() })
                    .where(eq(leads.id, ld.id));
                }
              }
            }

            const [{ value: ordCnt }] = await tx.select({ value: count() }).from(orders);
            const seq = Number(ordCnt) + 1;
            const eligibleServiceAmountPaise = Math.max(0, qt.unitPricePaise - qt.discountPaise);
            const [createdOrder] = await tx
              .insert(orders)
              .values({
                orderNumber: formatCode('FB-ORD', seq),
                invoiceNumber: formatCode('FB-INV', seq),
                quotationId: qt.id,
                leadId: qt.leadId,
                customerId,
                customerName: qt.customerName,
                businessName: qt.businessName,
                serviceId: qt.serviceId,
                serviceName: qt.serviceNameSnapshot,
                salesOwnerId,
                eligibleServiceAmountPaise,
                thirdPartyExpensesPaise: qt.thirdPartyExpensesPaise,
                gstPercent: qt.gstPercentSnapshot,
                gstAmountPaise: qt.gstAmountPaise,
                totalAmountPaise: qt.totalPayablePaise,
                collectedPaise: pay.amountPaise,
                commissionPercentSnapshot: qt.commissionPercentSnapshot,
                state: leadState,
                city: leadCity,
                status: 'ACTIVE',
              })
              .returning();
            orderRecord = createdOrder;

            await tx
              .update(quotations)
              .set({ status: 'CONVERTED', updatedAt: new Date() })
              .where(eq(quotations.id, qt.id));

            // Auto-create delivery project
            const [{ value: prjCnt }] = await tx.select({ value: count() }).from(projects);
            await tx.insert(projects).values({
              projectCode: formatCode('FB-PRJ', Number(prjCnt) + 1),
              orderId: createdOrder.id,
              customerName: qt.customerName,
              serviceName: qt.serviceNameSnapshot,
              title: `${qt.serviceNameSnapshot} — ${qt.businessName || qt.customerName}`,
              projectManagerId: user.id,
              status: 'New',
              priority: 'MEDIUM',
              progressPercent: 0,
              startDate: new Date().toISOString().slice(0, 10),
            });
          }
        }

        // Update payment to VERIFIED
        const [verifiedPayment] = await tx
          .update(payments)
          .set({
            status: 'VERIFIED',
            orderId: orderRecord?.id ?? pay.orderId,
            verifiedBy: user.id,
            verifiedAt: new Date(),
          })
          .where(eq(payments.id, paymentId))
          .returning();

        // Generate Commission (strictly idempotent via unique payment_id constraint)
        let commissionCreated: typeof commissions.$inferSelect | null = null;
        if (orderRecord && salesOwnerId) {
          const { eligiblePortionPaise, commissionAmountPaise } =
            calculateEligibleCommissionFromPayment({
              paymentAmountPaise: pay.amountPaise,
              orderTotalAmountPaise: orderRecord.totalAmountPaise,
              orderEligibleServiceAmountPaise: orderRecord.eligibleServiceAmountPaise,
              commissionPercentSnapshot: orderRecord.commissionPercentSnapshot,
            });

          if (commissionAmountPaise > 0) {
            const [{ value: cCnt }] = await tx.select({ value: count() }).from(commissions);
            const [createdComm] = await tx
              .insert(commissions)
              .values({
                commissionCode: formatCode('FB-COM', Number(cCnt) + 1),
                orderId: orderRecord.id,
                paymentId: pay.id,
                staffId: salesOwnerId,
                serviceName: orderRecord.serviceName,
                eligibleAmountPaise: eligiblePortionPaise,
                ratePercentSnapshot: orderRecord.commissionPercentSnapshot,
                commissionAmountPaise,
                reversedAmountPaise: 0,
                netCommissionPaise: commissionAmountPaise,
                status: 'PENDING',
              })
              .returning();
            commissionCreated = createdComm;

            await tx.insert(commissionTransactions).values({
              commissionId: createdComm.id,
              staffId: salesOwnerId,
              txType: 'ACCRUAL',
              amountPaise: commissionAmountPaise,
              reference: pay.transactionRef,
              actorId: user.id,
              note: `Accrued ${orderRecord.commissionPercentSnapshot}% on eligible service amount (excl. GST & third-party expenses) for ${orderRecord.orderNumber}.`,
            });

            await tx.insert(notifications).values({
              userId: salesOwnerId,
              title: 'Commission Accrued (Pending Approval)',
              message: `Payment ${pay.paymentCode} verified for ${orderRecord.orderNumber}. Pending commission recorded.`,
              link: '/portal/commissions',
            });
          }
        }

        return {
          status: 200 as const,
          payment: verifiedPayment,
          order: orderRecord,
          commission: commissionCreated,
        };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      await writePaymentAuditEvent({
        paymentId,
        orderId: outcome.order?.id ?? null,
        eventType: 'VERIFIED',
        previousStatus: 'SUBMITTED',
        newStatus: 'VERIFIED',
        actorId: user.id,
        actorEmail: user.email,
        notes: verificationNotes || `Verified by ${user.email} (${user.roleCode}).`,
      });

      await writeAuditLog({
        actor: user,
        action: 'PAYMENT_VERIFIED',
        entityType: 'payment',
        entityId: paymentId,
        details: {
          orderNumber: outcome.order?.orderNumber,
          commissionCode: outcome.commission?.commissionCode,
          notes: verificationNotes || null,
        },
        req,
      });

      res.json(outcome);
    } catch (err) {
      console.error('Verify payment error:', err);
      res.status(500).json({ error: 'Unable to verify payment.' });
    }
  },
);

financeRouter.post(
  '/payments/:id/reject',
  requireSession(),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const canVerify =
        hasPermission(user.roleCode, 'payment.verify', user.overrides) ||
        hasPermission(user.roleCode, 'finance.verify_payment', user.overrides);
      if (!canVerify) {
        res.status(403).json({ error: 'You do not have permission to reject payments.' });
        return;
      }
      const reason = String(req.body?.reason ?? '').trim();
      if (reason.length < 3) {
        res.status(400).json({ error: 'A clear rejection reason is required.' });
        return;
      }
      const [existing] = await db.select().from(payments).where(eq(payments.id, req.params.id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Payment not found.' });
        return;
      }
      const selfCheck = canVerifyPaymentClaim({ actorId: user.id, recordedById: existing.recordedBy });
      if (!selfCheck.allowed) {
        res.status(403).json({ error: selfCheck.reason });
        return;
      }
      const [updated] = await db
        .update(payments)
        .set({ status: 'REJECTED', rejectionReason: reason, verifiedBy: user.id, verifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(payments.id, req.params.id))
        .returning();

      await writePaymentAuditEvent({
        paymentId: updated.id,
        orderId: updated.orderId,
        eventType: 'REJECTED',
        previousStatus: existing.status,
        newStatus: 'REJECTED',
        actorId: user.id,
        actorEmail: user.email,
        notes: `Rejected by ${user.email}: ${reason}`,
      });

      await writeAuditLog({
        actor: user,
        action: 'PAYMENT_REJECTED',
        entityType: 'payment',
        entityId: updated.id,
        details: { reason },
        req,
      });
      res.json({ payment: updated });
    } catch (err) {
      console.error('Reject payment error:', err);
      res.status(500).json({ error: 'Unable to reject payment.' });
    }
  },
);

// ==================== ORDERS, REFUNDS & EXPENSES ====================

financeRouter.get('/orders', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canSeeAll = hasPermission(user.roleCode, 'finance.view', user.overrides);
    const rows = canSeeAll
      ? await db.select().from(orders).orderBy(desc(orders.createdAt))
      : await db
          .select()
          .from(orders)
          .where(eq(orders.salesOwnerId, user.id))
          .orderBy(desc(orders.createdAt));

    res.json({ orders: rows });
  } catch (err) {
    console.error('Fetch orders error:', err);
    res.status(500).json({ error: 'Unable to load orders.' });
  }
});

financeRouter.post(
  '/refunds',
  requireSession(),
  requirePermission('payment.refund'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const orderId = String(req.body?.orderId ?? '');
      const amountPaise = rupeesToPaise(req.body?.amountRupees ?? 0);
      const reference = String(req.body?.reference ?? '').trim();
      const reason = String(req.body?.reason ?? '').trim();

      if (!orderId || amountPaise <= 0 || !reference || !reason) {
        res.status(400).json({ error: 'Order, positive amount, reference, and reason are required.' });
        return;
      }

      const result = await db.transaction(async (tx) => {
        const [ord] = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update');
        if (!ord) return { error: 'Order not found.', status: 404 as const };
        if (ord.refundedPaise + amountPaise > ord.collectedPaise) {
          return { error: 'Refund cannot exceed collected order amount.', status: 400 as const };
        }

        const [{ value: rCnt }] = await tx.select({ value: count() }).from(refunds);
        const [refund] = await tx
          .insert(refunds)
          .values({
            refundCode: formatCode('FB-REF', Number(rCnt) + 1),
            orderId: ord.id,
            amountPaise,
            reference,
            reason,
            processedBy: user.id,
          })
          .returning();

        const newRefunded = ord.refundedPaise + amountPaise;
        await tx
          .update(orders)
          .set({
            refundedPaise: newRefunded,
            status: newRefunded >= ord.collectedPaise ? 'REFUNDED' : ord.status,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, ord.id));

        // Proportional commission reversal
        const orderComms = await tx
          .select()
          .from(commissions)
          .where(eq(commissions.orderId, ord.id));

        for (const comm of orderComms) {
          const reversal = calculateRefundReversalPaise({
            refundAmountPaise: amountPaise,
            paymentAmountPaise: Math.max(1, ord.collectedPaise),
            commissionAmountPaise: comm.commissionAmountPaise,
            alreadyReversedPaise: comm.reversedAmountPaise,
          });
          if (reversal > 0) {
            const nextReversed = comm.reversedAmountPaise + reversal;
            const nextNet = Math.max(0, comm.commissionAmountPaise - nextReversed);
            await tx
              .update(commissions)
              .set({
                reversedAmountPaise: nextReversed,
                netCommissionPaise: nextNet,
                status: nextNet === 0 ? 'REVERSED' : comm.status,
                updatedAt: new Date(),
              })
              .where(eq(commissions.id, comm.id));

            await tx.insert(commissionTransactions).values({
              commissionId: comm.id,
              staffId: comm.staffId,
              txType: 'REFUND_REVERSAL',
              amountPaise: -reversal,
              reference,
              actorId: user.id,
              note: `Proportional reversal due to refund ${refund.refundCode}: ${reason}`,
            });
          }
        }

        return { status: 201 as const, refund };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await writePaymentAuditEvent({
        orderId,
        eventType: 'REFUNDED',
        newStatus: 'REFUNDED',
        actorId: user.id,
        actorEmail: user.email,
        notes: `Refund ${result.refund.refundCode} processed (${reference}): ${reason}`,
        metadata: { amountPaise, reference },
      });

      await writeAuditLog({
        actor: user,
        action: 'REFUND_PROCESSED',
        entityType: 'refund',
        entityId: result.refund.id,
        details: { orderId, amountPaise, reference },
        req,
      });

      res.status(201).json({ refund: result.refund });
    } catch (err) {
      console.error('Refund error:', err);
      res.status(500).json({ error: 'Unable to process refund.' });
    }
  },
);

financeRouter.get('/expenses', requireSession(), requirePermission('finance.view'), async (_req, res) => {
  try {
    const rows = await db.select().from(expenses).orderBy(desc(expenses.createdAt));
    res.json({ expenses: rows });
  } catch (err) {
    console.error('Fetch expenses error:', err);
    res.status(500).json({ error: 'Unable to load expenses.' });
  }
});

financeRouter.post(
  '/expenses',
  requireSession(),
  requirePermission('finance.manage_expenses'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const category = String(req.body?.category ?? 'Other').trim();
      const vendorName = String(req.body?.vendorName ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const amountPaise = rupeesToPaise(req.body?.amountRupees ?? 0);
      const expenseDate = String(req.body?.expenseDate ?? new Date().toISOString().slice(0, 10));
      const reference = String(req.body?.reference ?? '').trim();

      if (!description || amountPaise <= 0) {
        res.status(400).json({ error: 'Description and positive amount are required.' });
        return;
      }

      const [{ value: eCnt }] = await db.select({ value: count() }).from(expenses);
      const [created] = await db
        .insert(expenses)
        .values({
          expenseCode: formatCode('FB-EXP', Number(eCnt) + 1),
          category,
          vendorName: vendorName || null,
          description,
          amountPaise,
          expenseDate,
          reference: reference || null,
          recordedBy: user.id,
        })
        .returning();

      res.status(201).json({ expense: created });
    } catch (err) {
      console.error('Create expense error:', err);
      res.status(500).json({ error: 'Unable to record expense.' });
    }
  },
);

// ==================== COMMISSIONS ====================

financeRouter.get('/commissions', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canSeeAll = hasPermission(user.roleCode, 'commissions.view_all', user.overrides);
    const rows = canSeeAll
      ? await db.select().from(commissions).orderBy(desc(commissions.createdAt))
      : await db
          .select()
          .from(commissions)
          .where(eq(commissions.staffId, user.id))
          .orderBy(desc(commissions.createdAt));

    const staffList = await db
      .select({ id: profiles.id, fullName: profiles.fullName, staffCode: profiles.staffCode })
      .from(profiles);
    const staffMap = new Map(staffList.map((s) => [s.id, s]));

    const txRows = canSeeAll
      ? await db.select().from(commissionTransactions).orderBy(desc(commissionTransactions.createdAt))
      : await db
          .select()
          .from(commissionTransactions)
          .where(eq(commissionTransactions.staffId, user.id))
          .orderBy(desc(commissionTransactions.createdAt));

    res.json({
      commissions: rows.map((c) => ({
        ...c,
        staffName: staffMap.get(c.staffId)?.fullName ?? 'Unknown',
        staffCode: staffMap.get(c.staffId)?.staffCode ?? null,
      })),
      transactions: txRows,
    });
  } catch (err) {
    console.error('Fetch commissions error:', err);
    res.status(500).json({ error: 'Unable to load commissions.' });
  }
});

financeRouter.post(
  '/commissions/:id/transition',
  requireSession(),
  requirePermission('commissions.approve'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.sessionUser!;
      const nextStatus = String(req.body?.status ?? '');
      const payoutReference = String(req.body?.payoutReference ?? '').trim();

      const [existing] = await db
        .select()
        .from(commissions)
        .where(eq(commissions.id, req.params.id))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Commission record not found.' });
        return;
      }

      // Never allow staff to approve their own commission
      if (existing.staffId === user.id && user.roleCode !== 'SUPER_ADMIN') {
        res.status(403).json({ error: 'You cannot approve or modify your own commission.' });
        return;
      }

      if (!canTransitionCommission(existing.status, nextStatus)) {
        res.status(400).json({
          error: `Cannot move commission from ${existing.status} to ${nextStatus}.`,
        });
        return;
      }

      if (nextStatus === 'PAID' && !payoutReference) {
        res.status(400).json({ error: 'A bank/UPI payout reference is required to mark as PAID.' });
        return;
      }

      const [updated] = await db
        .update(commissions)
        .set({
          status: nextStatus,
          approvedBy: nextStatus === 'APPROVED' ? user.id : existing.approvedBy,
          approvedAt: nextStatus === 'APPROVED' ? new Date() : existing.approvedAt,
          payoutReference: nextStatus === 'PAID' ? payoutReference : existing.payoutReference,
          paidAt: nextStatus === 'PAID' ? new Date() : existing.paidAt,
          updatedAt: new Date(),
        })
        .where(eq(commissions.id, existing.id))
        .returning();

      await db.insert(commissionTransactions).values({
        commissionId: existing.id,
        staffId: existing.staffId,
        txType:
          nextStatus === 'PAID'
            ? 'PAYOUT'
            : nextStatus === 'APPROVED'
              ? 'APPROVAL'
              : nextStatus === 'PAYABLE'
                ? 'MARK_PAYABLE'
                : 'REFUND_REVERSAL',
        amountPaise: nextStatus === 'REVERSED' ? -existing.netCommissionPaise : existing.netCommissionPaise,
        reference: payoutReference || null,
        actorId: user.id,
        note: `Commission status changed from ${existing.status} to ${nextStatus}${payoutReference ? ` (Ref: ${payoutReference})` : ''}.`,
      });

      await writeAuditLog({
        actor: user,
        action: `COMMISSION_${nextStatus}`,
        entityType: 'commission',
        entityId: existing.id,
        details: { commissionCode: existing.commissionCode, payoutReference },
        req,
      });

      res.json({ commission: updated });
    } catch (err) {
      console.error('Transition commission error:', err);
      res.status(500).json({ error: 'Unable to update commission status.' });
    }
  },
);
