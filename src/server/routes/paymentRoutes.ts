import { Router, type Request } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { db } from '../../db/index.ts';
import {
  commissions,
  commissionTransactions,
  expenses,
  notifications,
  orders,
  paymentAuditEvents,
  paymentLinks,
  payments,
  profiles,
  refunds,
  webhookLogs,
} from '../../db/schema.ts';
import { and, count, desc, eq, or } from 'drizzle-orm';
import {
  calculateEligibleCommissionFromPayment,
  formatCode,
  formatINR,
  hasPermission,
  rupeesToPaise,
  toCsvString,
} from '../../lib/businessLogic.ts';
import {
  ALLOWED_PAYMENT_WHATSAPP_TYPES,
  buildUpiPaymentUri,
  canTransitionPaymentStatus,
  computeOrderPaymentSummary,
  safeExternalHttpUrl,
  validateUtrReference,
  type AllowedPaymentWhatsAppType,
} from '../../lib/paymentLogic.ts';
import {
  requireSession,
  writeAuditLog,
  writeSecurityEvent,
  type AuthRequest,
} from '../authUtils.ts';
import {
  sha256Hex,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from '../paymentCrypto.ts';
import {
  getPaymentSettingsConfig,
  getServerSecret,
  sendPaymentOnlyWhatsApp,
  writePaymentAuditEvent,
} from '../paymentSettingsService.ts';

export const paymentRouter = Router();
export const webhookRouter = Router();

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

// Helper: Atomically record a verified Razorpay payment against an order (idempotent!)
async function applyVerifiedRazorpayPayment(params: {
  orderId: string | null;
  razorpayOrderId?: string | null;
  razorpayPaymentId: string;
  razorpayLinkId?: string | null;
  amountPaise: number;
  channel: 'RAZORPAY_CHECKOUT' | 'RAZORPAY_PAYMENT_LINK';
  sourceNote: string;
  actorId?: string | null;
  actorEmail?: string | null;
}) {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(payments)
      .where(
        or(
          eq(payments.razorpayPaymentId, params.razorpayPaymentId),
          eq(payments.transactionRef, params.razorpayPaymentId),
        ),
      )
      .limit(1);
    if (existing.length > 0) {
      return { duplicate: true as const, payment: existing[0] };
    }

    let orderRow: typeof orders.$inferSelect | null = null;
    if (params.orderId) {
      const [ord] = await tx.select().from(orders).where(eq(orders.id, params.orderId)).for('update');
      if (ord) orderRow = ord;
    }

    const [{ value: pCnt }] = await tx.select({ value: count() }).from(payments);
    const paymentCode = formatCode('FB-PAY', Number(pCnt) + 1);

    const [inserted] = await tx
      .insert(payments)
      .values({
        paymentCode,
        orderId: orderRow?.id ?? null,
        orderRef: orderRow?.orderNumber ?? null,
        customerName: orderRow?.customerName ?? 'Customer',
        customerPhone: orderRow?.customerPhone ?? null,
        method: params.channel,
        paymentChannel: params.channel,
        transactionRef: params.razorpayPaymentId,
        razorpayOrderId: params.razorpayOrderId ?? null,
        razorpayPaymentId: params.razorpayPaymentId,
        razorpayLinkId: params.razorpayLinkId ?? null,
        razorpaySignatureVerified: true,
        idempotencyKey: `rzp:${params.razorpayPaymentId}`,
        currency: 'INR',
        amountPaise: params.amountPaise,
        status: 'VERIFIED',
        verifiedBy: params.actorId ?? null,
        verifiedAt: new Date(),
        notes: params.sourceNote,
      })
      .returning();

    if (orderRow) {
      const newCollected = orderRow.collectedPaise + params.amountPaise;
      const summary = computeOrderPaymentSummary({
        totalAmountPaise: orderRow.totalAmountPaise,
        collectedPaise: newCollected,
        refundedPaise: orderRow.refundedPaise,
      });
      await tx
        .update(orders)
        .set({
          collectedPaise: newCollected,
          paymentMethod: params.channel,
          paymentStatus: summary.paymentStatus,
          status: summary.paymentStatus === 'VERIFIED' ? 'Confirmed' : summary.paymentStatus === 'PARTIALLY_PAID' ? 'Partially Paid' : orderRow.status,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderRow.id));

      // Accrue commission idempotently on verified payment
      if (orderRow.salesOwnerId) {
        const { eligiblePortionPaise, commissionAmountPaise } = calculateEligibleCommissionFromPayment({
          paymentAmountPaise: params.amountPaise,
          orderTotalAmountPaise: orderRow.totalAmountPaise,
          orderEligibleServiceAmountPaise: orderRow.eligibleServiceAmountPaise,
          commissionPercentSnapshot: orderRow.commissionPercentSnapshot,
        });
        if (commissionAmountPaise > 0) {
          const [{ value: cCnt }] = await tx.select({ value: count() }).from(commissions);
          const [comm] = await tx
            .insert(commissions)
            .values({
              commissionCode: formatCode('FB-COM', Number(cCnt) + 1),
              orderId: orderRow.id,
              paymentId: inserted.id,
              staffId: orderRow.salesOwnerId,
              serviceName: orderRow.serviceName,
              eligibleAmountPaise: eligiblePortionPaise,
              ratePercentSnapshot: orderRow.commissionPercentSnapshot,
              commissionAmountPaise,
              reversedAmountPaise: 0,
              netCommissionPaise: commissionAmountPaise,
              status: 'PENDING',
            })
            .returning();
          await tx.insert(commissionTransactions).values({
            commissionId: comm.id,
            staffId: orderRow.salesOwnerId,
            txType: 'ACCRUAL',
            amountPaise: commissionAmountPaise,
            reference: params.razorpayPaymentId,
            actorId: params.actorId ?? null,
            note: `Auto-accrued on verified ${params.channel} payment ${paymentCode}.`,
          });
        }
      }
    }

    if (params.razorpayLinkId) {
      await tx
        .update(paymentLinks)
        .set({ status: 'PAID', paidAt: new Date(), updatedAt: new Date() })
        .where(eq(paymentLinks.razorpayLinkId, params.razorpayLinkId));
    }

    await tx.insert(paymentAuditEvents).values({
      paymentId: inserted.id,
      orderId: orderRow?.id ?? null,
      eventType: 'VERIFIED',
      previousStatus: 'PENDING',
      newStatus: 'VERIFIED',
      actorId: params.actorId ?? null,
      actorEmail: params.actorEmail ?? 'razorpay-verified',
      notes: params.sourceNote,
      metadata: {
        channel: params.channel,
        razorpayOrderId: params.razorpayOrderId,
        razorpayPaymentId: params.razorpayPaymentId,
        razorpayLinkId: params.razorpayLinkId,
      },
    });

    return { duplicate: false as const, payment: inserted, order: orderRow };
  });
}

// ==================== PUBLIC ORDER PAYMENT PAGE (NO CUSTOMER LOGIN) ====================

paymentRouter.get('/payments/public-order/:orderNumber', async (req, res) => {
  try {
    const orderNumber = String(req.params.orderNumber ?? '').trim().toUpperCase();
    const [order] = await db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        invoiceNumber: orders.invoiceNumber,
        customerName: orders.customerName,
        serviceName: orders.serviceName,
        totalAmountPaise: orders.totalAmountPaise,
        collectedPaise: orders.collectedPaise,
        refundedPaise: orders.refundedPaise,
        paymentStatus: orders.paymentStatus,
        status: orders.status,
      })
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: 'Order not found. Please check your Order ID.' });
      return;
    }

    const summary = computeOrderPaymentSummary({
      totalAmountPaise: order.totalAmountPaise,
      collectedPaise: order.collectedPaise,
      refundedPaise: order.refundedPaise,
    });
    const cfg = await getPaymentSettingsConfig();
    const rzpSecret = await getServerSecret('razorpay_key_secret');
    const razorpayAvailable = Boolean(cfg.razorpayCheckoutEnabled && cfg.razorpayKeyId && rzpSecret);

    const upiUri = buildUpiPaymentUri({
      upiId: cfg.upiId,
      payeeName: cfg.upiPayeeName,
      amountPaise: summary.remainingBalancePaise > 0 ? summary.remainingBalancePaise : order.totalAmountPaise,
      orderNumber: order.orderNumber,
    });
    const qrDataUrl = await QRCode.toDataURL(upiUri, { width: 280, margin: 1 });

    // Non-sensitive payment claim statuses only
    const claims = await db
      .select({
        id: payments.id,
        paymentCode: payments.paymentCode,
        paymentChannel: payments.paymentChannel,
        amountPaise: payments.amountPaise,
        status: payments.status,
        rejectionReason: payments.rejectionReason,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.orderId, order.id))
      .orderBy(desc(payments.createdAt));

    res.json({
      order: {
        orderNumber: order.orderNumber,
        invoiceNumber: order.invoiceNumber,
        customerName: order.customerName,
        serviceName: order.serviceName,
        totalAmountPaise: order.totalAmountPaise,
        netPaidPaise: summary.netPaidPaise,
        remainingBalancePaise: summary.remainingBalancePaise,
        paymentStatus: summary.paymentStatus,
        status: order.status,
      },
      upi: {
        upiId: cfg.upiId,
        payeeName: cfg.upiPayeeName,
        upiUri,
        qrDataUrl,
        configuredQrImageUrl: safeExternalHttpUrl(cfg.upiQrImageUrl),
      },
      razorpay: {
        available: razorpayAvailable,
        keyId: razorpayAvailable ? cfg.razorpayKeyId : null,
        mode: cfg.razorpayMode,
        currency: cfg.currency,
      },
      payments: claims,
    });
  } catch (err) {
    console.error('Public order payment lookup error:', err);
    res.status(500).json({ error: 'Unable to load payment page.' });
  }
});

// Create real Razorpay Order using server-calculated approved payable amount
paymentRouter.post('/payments/public-order/:orderNumber/razorpay-order', async (req, res) => {
  try {
    const orderNumber = String(req.params.orderNumber ?? '').trim().toUpperCase();
    const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const summary = computeOrderPaymentSummary({
      totalAmountPaise: order.totalAmountPaise,
      collectedPaise: order.collectedPaise,
      refundedPaise: order.refundedPaise,
    });
    if (summary.remainingBalancePaise <= 0) {
      res.status(400).json({ error: 'This order is already fully paid.' });
      return;
    }

    const cfg = await getPaymentSettingsConfig();
    const keySecret = await getServerSecret('razorpay_key_secret');
    if (!cfg.razorpayCheckoutEnabled || !cfg.razorpayKeyId || !keySecret) {
      res.status(503).json({
        error: 'Razorpay Checkout is not configured yet. Please pay via Manual UPI (8000540156@ptsbi) or contact FIXBYTE INDIA support.',
      });
      return;
    }

    // Never trust client amount — strictly use approved DB remaining balance
    const amountPaise = summary.remainingBalancePaise;
    const authHeader = `Basic ${Buffer.from(`${cfg.razorpayKeyId}:${keySecret}`).toString('base64')}`;
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: amountPaise,
        currency: cfg.currency || 'INR',
        receipt: order.orderNumber.slice(0, 40),
        notes: {
          order_id: order.id,
          order_number: order.orderNumber,
          service: order.serviceName.slice(0, 120),
        },
      }),
    });
    const rzpData = (await rzpRes.json()) as {
      id?: string;
      amount?: number;
      currency?: string;
      error?: { description?: string };
    };
    if (!rzpRes.ok || !rzpData.id) {
      res.status(502).json({ error: rzpData.error?.description || 'Razorpay Order creation failed.' });
      return;
    }

    await writePaymentAuditEvent({
      orderId: order.id,
      eventType: 'ORDER_CREATED',
      newStatus: 'PENDING',
      notes: `Razorpay order ${rzpData.id} created for ${formatINR(amountPaise)} (${cfg.razorpayMode} mode).`,
      metadata: { razorpayOrderId: rzpData.id, amountPaise, mode: cfg.razorpayMode },
    });

    res.json({
      razorpayOrderId: rzpData.id,
      amountPaise: rzpData.amount ?? amountPaise,
      currency: rzpData.currency ?? cfg.currency,
      keyId: cfg.razorpayKeyId,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone ?? '',
      customerEmail: order.customerEmail ?? '',
    });
  } catch (err) {
    console.error('Razorpay order creation error:', err);
    res.status(500).json({ error: 'Unable to initiate Razorpay order.' });
  }
});

// Verify Razorpay Checkout signature server-side (never trust frontend redirect alone!)
paymentRouter.post('/payments/public-order/:orderNumber/razorpay-verify', async (req, res) => {
  try {
    const orderNumber = String(req.params.orderNumber ?? '').trim().toUpperCase();
    const razorpayOrderId = String(req.body?.razorpay_order_id ?? '').trim();
    const razorpayPaymentId = String(req.body?.razorpay_payment_id ?? '').trim();
    const signature = String(req.body?.razorpay_signature ?? '').trim();

    if (!razorpayOrderId || !razorpayPaymentId || !signature) {
      res.status(400).json({ error: 'Missing Razorpay payment verification parameters.' });
      return;
    }

    const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const keySecret = await getServerSecret('razorpay_key_secret');
    if (!keySecret) {
      res.status(503).json({ error: 'Razorpay credentials not configured.' });
      return;
    }

    const isValid = verifyRazorpayCheckoutSignature({
      razorpayOrderId,
      razorpayPaymentId,
      signature,
      keySecret,
    });
    if (!isValid) {
      await writeSecurityEvent({
        eventType: 'RAZORPAY_SIGNATURE_INVALID',
        severity: 'CRITICAL',
        description: `Rejected invalid Razorpay Checkout signature for order ${orderNumber}.`,
        req,
        metadata: { razorpayOrderId, razorpayPaymentId },
      });
      res.status(400).json({ error: 'Invalid payment signature. Transaction rejected.' });
      return;
    }

    // Fetch exact captured amount from Razorpay API so amount is never spoofed
    const cfg = await getPaymentSettingsConfig();
    const authHeader = `Basic ${Buffer.from(`${cfg.razorpayKeyId}:${keySecret}`).toString('base64')}`;
    const pRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
      headers: { Authorization: authHeader },
    });
    const pData = (await pRes.json()) as { amount?: number; status?: string; order_id?: string };
    if (!pRes.ok || !pData.amount || pData.order_id !== razorpayOrderId) {
      res.status(400).json({ error: 'Unable to confirm payment details with Razorpay.' });
      return;
    }

    const result = await applyVerifiedRazorpayPayment({
      orderId: order.id,
      razorpayOrderId,
      razorpayPaymentId,
      amountPaise: pData.amount,
      channel: 'RAZORPAY_CHECKOUT',
      sourceNote: `Verified via Razorpay Checkout HMAC signature (${cfg.razorpayMode} mode).`,
    });

    res.json({
      verified: true,
      duplicate: result.duplicate,
      payment: result.payment,
    });
  } catch (err) {
    console.error('Razorpay verify error:', err);
    res.status(500).json({ error: 'Unable to verify Razorpay payment.' });
  }
});

// Submit Manual UPI + UTR claim (strictly enters SUBMITTED, NEVER auto-verified!)
const manualUpiSchema = z.object({
  utr: z.string().trim().min(6).max(40),
  amountRupees: z.union([z.number(), z.string()]).optional(),
  receiptUrl: z.string().trim().max(500).optional().or(z.literal('')),
  customerPhone: z.string().trim().max(20).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

paymentRouter.post('/payments/public-order/:orderNumber/manual-upi', async (req, res) => {
  try {
    const orderNumber = String(req.params.orderNumber ?? '').trim().toUpperCase();
    const parsed = manualUpiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid UTR submission.' });
      return;
    }

    const utrCheck = validateUtrReference(parsed.data.utr);
    if (!utrCheck.valid) {
      res.status(400).json({ error: utrCheck.reason });
      return;
    }

    let safeReceiptUrl: string | null = null;
    if (parsed.data.receiptUrl) {
      safeReceiptUrl = safeExternalHttpUrl(parsed.data.receiptUrl);
      if (!safeReceiptUrl) {
        res.status(400).json({ error: 'Receipt link must start with https:// or http://.' });
        return;
      }
    }

    const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const summary = computeOrderPaymentSummary({
      totalAmountPaise: order.totalAmountPaise,
      collectedPaise: order.collectedPaise,
      refundedPaise: order.refundedPaise,
    });
    const amountPaise =
      parsed.data.amountRupees !== undefined
        ? rupeesToPaise(parsed.data.amountRupees)
        : summary.remainingBalancePaise;
    if (amountPaise <= 0) {
      res.status(400).json({ error: 'Amount must be greater than zero.' });
      return;
    }

    // Duplicate UTR prevention
    const dup = await db
      .select({ id: payments.id, paymentCode: payments.paymentCode })
      .from(payments)
      .where(eq(payments.transactionRef, utrCheck.normalized))
      .limit(1);
    if (dup.length > 0) {
      res.status(409).json({
        error: `This UTR / transaction reference has already been submitted (${dup[0].paymentCode}).`,
      });
      return;
    }

    const [{ value: pCnt }] = await db.select({ value: count() }).from(payments);
    const paymentCode = formatCode('FB-PAY', Number(pCnt) + 1);

    // Strictly SUBMITTED — UTR & screenshot are NOT proof of payment!
    const [created] = await db
      .insert(payments)
      .values({
        paymentCode,
        orderId: order.id,
        orderRef: order.orderNumber,
        customerName: order.customerName,
        customerPhone: parsed.data.customerPhone || order.customerPhone || null,
        method: 'MANUAL_UPI',
        paymentChannel: 'MANUAL_UPI',
        transactionRef: utrCheck.normalized,
        receiptUrl: safeReceiptUrl,
        receiptNotes: parsed.data.notes || null,
        idempotencyKey: `upi:${utrCheck.normalized}`,
        currency: 'INR',
        amountPaise,
        recordedBy: null, // Customer submission
        status: 'SUBMITTED',
        notes: 'Manual UPI claim submitted by customer. Awaiting Admin bank/UPI verification.',
      })
      .returning();

    await db
      .update(orders)
      .set({
        paymentMethod: 'MANUAL_UPI',
        paymentStatus: 'SUBMITTED',
        status: 'Payment Verification',
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));

    await writePaymentAuditEvent({
      paymentId: created.id,
      orderId: order.id,
      eventType: 'UTR_SUBMITTED',
      previousStatus: 'PENDING',
      newStatus: 'SUBMITTED',
      notes: `Customer submitted Manual UPI UTR ${utrCheck.normalized} for ${formatINR(amountPaise)}${safeReceiptUrl ? ' with receipt link.' : '.'}`,
      metadata: { utr: utrCheck.normalized, receiptUrl: safeReceiptUrl },
    });

    if (safeReceiptUrl) {
      await writePaymentAuditEvent({
        paymentId: created.id,
        orderId: order.id,
        eventType: 'RECEIPT_UPLOADED',
        newStatus: 'SUBMITTED',
        notes: `Receipt attached by customer: ${safeReceiptUrl}`,
      });
    }

    res.status(201).json({
      payment: {
        paymentCode: created.paymentCode,
        status: created.status,
        transactionRef: created.transactionRef,
        amountPaise: created.amountPaise,
      },
      message: 'UTR submitted successfully. Your payment will be marked Verified only after our team confirms receipt in the official company bank/UPI account.',
    });
  } catch (err) {
    console.error('Manual UPI submit error:', err);
    res.status(500).json({ error: 'Unable to submit UTR claim.' });
  }
});

// ==================== RAZORPAY WEBHOOK (RAW BODY HMAC + IDEMPOTENCY) ====================

webhookRouter.post('/razorpay', async (req: RawBodyRequest, res) => {
  try {
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const eventIdHeader = String(req.headers['x-razorpay-event-id'] ?? '');
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const payloadHash = sha256Hex(rawBody);
    const webhookSecret = await getServerSecret('razorpay_webhook_secret');

    const bodyObj = req.body as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            status?: string;
            notes?: { order_id?: string };
            error_description?: string;
          };
        };
        payment_link?: {
          entity?: {
            id?: string;
            amount?: number;
            status?: string;
            notes?: { order_id?: string };
          };
        };
      };
    };

    const eventType = String(bodyObj?.event ?? 'unknown');
    const eventId =
      eventIdHeader ||
      `${eventType}:${bodyObj?.payload?.payment?.entity?.id ?? bodyObj?.payload?.payment_link?.entity?.id ?? payloadHash.slice(0, 16)}`;

    if (!webhookSecret || !verifyRazorpayWebhookSignature({ rawBody, signature, webhookSecret })) {
      await db
        .insert(webhookLogs)
        .values({
          source: 'RAZORPAY',
          eventId: `rejected:${payloadHash.slice(0, 24)}:${Date.now()}`,
          eventType,
          signatureValid: false,
          payloadHash,
          status: 'REJECTED_SIGNATURE',
          errorMessage: webhookSecret ? 'Invalid x-razorpay-signature HMAC' : 'Webhook secret not configured',
        })
        .onConflictDoNothing();
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    // Strict idempotency check
    const existing = await db
      .select({ id: webhookLogs.id })
      .from(webhookLogs)
      .where(and(eq(webhookLogs.source, 'RAZORPAY'), eq(webhookLogs.eventId, eventId)))
      .limit(1);
    if (existing.length > 0) {
      res.json({ ok: true, duplicate: true });
      return;
    }

    let status: 'PROCESSED' | 'FAILED' = 'PROCESSED';
    let errMsg: string | null = null;

    try {
      const payEntity = bodyObj?.payload?.payment?.entity;
      const linkEntity = bodyObj?.payload?.payment_link?.entity;

      if (eventType === 'payment.captured' && payEntity?.id && payEntity.amount) {
        await applyVerifiedRazorpayPayment({
          orderId: payEntity.notes?.order_id ?? null,
          razorpayOrderId: payEntity.order_id ?? null,
          razorpayPaymentId: payEntity.id,
          amountPaise: payEntity.amount,
          channel: 'RAZORPAY_CHECKOUT',
          sourceNote: `Confirmed via verified Razorpay webhook event ${eventId}.`,
        });
      } else if (eventType === 'payment.failed' && payEntity?.id) {
        await writePaymentAuditEvent({
          orderId: payEntity.notes?.order_id ?? null,
          eventType: 'WEBHOOK_RECEIVED',
          newStatus: 'FAILED',
          actorEmail: 'razorpay-webhook',
          notes: `Razorpay payment ${payEntity.id} failed: ${payEntity.error_description || 'Declined'}.`,
        });
      } else if (eventType === 'payment_link.paid' && linkEntity?.id) {
        const [pl] = await db
          .select()
          .from(paymentLinks)
          .where(eq(paymentLinks.razorpayLinkId, linkEntity.id))
          .limit(1);
        if (payEntity?.id && (payEntity.amount || linkEntity.amount)) {
          await applyVerifiedRazorpayPayment({
            orderId: pl?.orderId ?? linkEntity.notes?.order_id ?? null,
            razorpayOrderId: payEntity.order_id ?? null,
            razorpayPaymentId: payEntity.id,
            razorpayLinkId: linkEntity.id,
            amountPaise: payEntity.amount ?? linkEntity.amount ?? 0,
            channel: 'RAZORPAY_PAYMENT_LINK',
            sourceNote: `Confirmed via verified Razorpay payment_link.paid webhook (${linkEntity.id}).`,
          });
        } else if (pl) {
          await db
            .update(paymentLinks)
            .set({ status: 'PAID', paidAt: new Date(), updatedAt: new Date() })
            .where(eq(paymentLinks.id, pl.id));
        }
      } else if (eventType === 'payment_link.expired' && linkEntity?.id) {
        await db
          .update(paymentLinks)
          .set({ status: 'EXPIRED', updatedAt: new Date() })
          .where(eq(paymentLinks.razorpayLinkId, linkEntity.id));
      } else if (eventType === 'payment_link.cancelled' && linkEntity?.id) {
        await db
          .update(paymentLinks)
          .set({ status: 'CANCELLED', cancelledAt: new Date(), updatedAt: new Date() })
          .where(eq(paymentLinks.razorpayLinkId, linkEntity.id));
      }
    } catch (procErr) {
      status = 'FAILED';
      errMsg = procErr instanceof Error ? procErr.message : 'Webhook processing failed';
    }

    await db.insert(webhookLogs).values({
      source: 'RAZORPAY',
      eventId,
      eventType,
      signatureValid: true,
      payloadHash,
      status,
      errorMessage: errMsg,
    });

    res.json({ ok: true, status });
  } catch (err) {
    console.error('Razorpay webhook error:', err);
    res.status(500).json({ error: 'Webhook handler error.' });
  }
});

// ==================== PAYMENT LINKS (ADMIN / AUTHORIZED STAFF) ====================

paymentRouter.get('/payment-links', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (
      !hasPermission(user.roleCode, 'finance.view', user.overrides) &&
      !hasPermission(user.roleCode, 'payment.links', user.overrides)
    ) {
      res.status(403).json({ error: 'You do not have permission to view payment links.' });
      return;
    }
    const rows = await db.select().from(paymentLinks).orderBy(desc(paymentLinks.createdAt));
    res.json({ paymentLinks: rows });
  } catch (err) {
    console.error('Fetch payment links error:', err);
    res.status(500).json({ error: 'Unable to load payment links.' });
  }
});

const createPaymentLinkSchema = z.object({
  orderId: z.string().uuid().optional().or(z.literal('')),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(8).max(20),
  customerEmail: z.string().trim().email().optional().or(z.literal('')),
  description: z.string().trim().min(3).max(200),
  amountRupees: z.union([z.number(), z.string()]),
  expiryHours: z.coerce.number().int().min(1).max(720).optional(),
});

paymentRouter.post('/payment-links', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (
      !hasPermission(user.roleCode, 'payment.links', user.overrides) &&
      !hasPermission(user.roleCode, 'finance.verify_payment', user.overrides)
    ) {
      res.status(403).json({ error: 'Missing payment.links permission.' });
      return;
    }

    const parsed = createPaymentLinkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment link details.' });
      return;
    }
    const d = parsed.data;
    let amountPaise = rupeesToPaise(d.amountRupees);
    let linkedOrder: typeof orders.$inferSelect | null = null;
    if (d.orderId) {
      const [ord] = await db.select().from(orders).where(eq(orders.id, d.orderId)).limit(1);
      if (!ord) {
        res.status(404).json({ error: 'Linked order not found.' });
        return;
      }
      linkedOrder = ord;
      const summary = computeOrderPaymentSummary({
        totalAmountPaise: ord.totalAmountPaise,
        collectedPaise: ord.collectedPaise,
        refundedPaise: ord.refundedPaise,
      });
      if (summary.remainingBalancePaise > 0) {
        amountPaise = Math.min(amountPaise > 0 ? amountPaise : summary.remainingBalancePaise, summary.remainingBalancePaise);
      }
    }
    if (amountPaise <= 0) {
      res.status(400).json({ error: 'Amount must be greater than zero.' });
      return;
    }

    const cfg = await getPaymentSettingsConfig();
    const keySecret = await getServerSecret('razorpay_key_secret');
    if (!cfg.razorpayPaymentLinksEnabled || !cfg.razorpayKeyId || !keySecret) {
      res.status(503).json({
        error: 'Razorpay Payment Links require Razorpay Key ID & Secret configured in Super Admin Payment Settings.',
      });
      return;
    }

    const [{ value: lCnt }] = await db.select({ value: count() }).from(paymentLinks);
    const linkCode = formatCode('FB-LNK', Number(lCnt) + 1);
    const referenceId = `${linkCode}-${Date.now().toString(36)}`;
    const expiryHours = d.expiryHours ?? cfg.defaultPaymentLinkExpiryHours ?? 72;
    const expireBySec = Math.floor(Date.now() / 1000) + expiryHours * 3600;

    const authHeader = `Basic ${Buffer.from(`${cfg.razorpayKeyId}:${keySecret}`).toString('base64')}`;
    const rzpRes = await fetch('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: amountPaise,
        currency: cfg.currency || 'INR',
        accept_partial: false,
        reference_id: referenceId,
        description: d.description,
        expire_by: expireBySec,
        customer: {
          name: d.customerName,
          contact: d.customerPhone,
          ...(d.customerEmail ? { email: d.customerEmail } : {}),
        },
        notify: { sms: false, email: false },
        notes: {
          order_id: linkedOrder?.id ?? '',
          order_number: linkedOrder?.orderNumber ?? '',
          link_code: linkCode,
        },
      }),
    });
    const rzpData = (await rzpRes.json()) as {
      id?: string;
      short_url?: string;
      error?: { description?: string };
    };
    if (!rzpRes.ok || !rzpData.id || !rzpData.short_url) {
      res.status(502).json({ error: rzpData.error?.description || 'Razorpay failed to create payment link.' });
      return;
    }

    const [created] = await db
      .insert(paymentLinks)
      .values({
        linkCode,
        orderId: linkedOrder?.id ?? null,
        customerName: d.customerName,
        customerPhone: d.customerPhone,
        customerEmail: d.customerEmail || null,
        description: d.description,
        amountPaise,
        currency: cfg.currency || 'INR',
        referenceId,
        razorpayLinkId: rzpData.id,
        shortUrl: rzpData.short_url,
        status: 'CREATED',
        whatsappDeliveryStatus: 'NOT_SENT',
        expiresAt: new Date(expireBySec * 1000),
        createdBy: user.id,
      })
      .returning();

    await writePaymentAuditEvent({
      orderId: linkedOrder?.id ?? null,
      eventType: 'LINK_CREATED',
      newStatus: 'CREATED',
      actorId: user.id,
      actorEmail: user.email,
      notes: `Razorpay Payment Link ${linkCode} created for ${formatINR(amountPaise)} (${rzpData.id}).`,
    });

    await writeAuditLog({
      actor: user,
      action: 'PAYMENT_LINK_CREATED',
      entityType: 'payment_link',
      entityId: created.id,
      details: { linkCode, razorpayLinkId: rzpData.id, amountPaise },
      req,
    });

    res.status(201).json({ paymentLink: created });
  } catch (err) {
    console.error('Create payment link error:', err);
    res.status(500).json({ error: 'Unable to create Razorpay payment link.' });
  }
});

paymentRouter.post('/payment-links/:id/cancel', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (
      !hasPermission(user.roleCode, 'payment.links', user.overrides) &&
      !hasPermission(user.roleCode, 'finance.verify_payment', user.overrides)
    ) {
      res.status(403).json({ error: 'Missing payment.links permission.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(paymentLinks)
      .where(eq(paymentLinks.id, req.params.id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Payment link not found.' });
      return;
    }
    if (existing.status === 'PAID') {
      res.status(400).json({ error: 'Paid payment links cannot be cancelled.' });
      return;
    }

    const cfg = await getPaymentSettingsConfig();
    const keySecret = await getServerSecret('razorpay_key_secret');
    if (existing.razorpayLinkId && cfg.razorpayKeyId && keySecret) {
      const authHeader = `Basic ${Buffer.from(`${cfg.razorpayKeyId}:${keySecret}`).toString('base64')}`;
      await fetch(`https://api.razorpay.com/v1/payment_links/${encodeURIComponent(existing.razorpayLinkId)}/cancel`, {
        method: 'POST',
        headers: { Authorization: authHeader },
      }).catch(() => {});
    }

    const [updated] = await db
      .update(paymentLinks)
      .set({ status: 'CANCELLED', cancelledAt: new Date(), updatedAt: new Date() })
      .where(eq(paymentLinks.id, existing.id))
      .returning();

    await writePaymentAuditEvent({
      orderId: existing.orderId,
      eventType: 'LINK_CANCELLED',
      previousStatus: existing.status,
      newStatus: 'CANCELLED',
      actorId: user.id,
      actorEmail: user.email,
      notes: `Payment link ${existing.linkCode} cancelled.`,
    });

    res.json({ paymentLink: updated });
  } catch (err) {
    console.error('Cancel payment link error:', err);
    res.status(500).json({ error: 'Unable to cancel payment link.' });
  }
});

// Send Razorpay Payment Link via WhatsApp (Payment-Only Policy!)
paymentRouter.post('/payment-links/:id/send-whatsapp', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (
      !hasPermission(user.roleCode, 'payment.links', user.overrides) &&
      !hasPermission(user.roleCode, 'comms.whatsapp', user.overrides)
    ) {
      res.status(403).json({ error: 'Missing permission to send payment links via WhatsApp.' });
      return;
    }

    const [link] = await db
      .select()
      .from(paymentLinks)
      .where(eq(paymentLinks.id, req.params.id))
      .limit(1);
    if (!link || !link.shortUrl) {
      res.status(404).json({ error: 'Active payment link not found.' });
      return;
    }

    const body = `FIXBYTE INDIA Payment Request: Hello ${link.customerName}, please complete your payment of ${formatINR(link.amountPaise)} for "${link.description}" using this secure Razorpay link: ${link.shortUrl}`;
    const dispatch = await sendPaymentOnlyWhatsApp({
      recipientPhone: link.customerPhone,
      recipientName: link.customerName,
      messageType: 'RAZORPAY_PAYMENT_LINK',
      body,
      orderId: link.orderId,
      sentBy: user.id,
      idempotencyKey: `plink_wa:${link.id}`,
    });

    await db
      .update(paymentLinks)
      .set({
        whatsappDeliveryStatus:
          dispatch.status === 'SENT'
            ? 'SENT'
            : dispatch.status === 'CLICK_TO_CHAT'
              ? 'CLICK_TO_CHAT'
              : 'FAILED',
        status: dispatch.status === 'SENT' && link.status === 'CREATED' ? 'SENT' : link.status,
        updatedAt: new Date(),
      })
      .where(eq(paymentLinks.id, link.id));

    res.json(dispatch);
  } catch (err) {
    console.error('Send payment link WhatsApp error:', err);
    res.status(500).json({ error: 'Unable to dispatch payment link on WhatsApp.' });
  }
});

// ==================== PAYMENT AUDIT TRAIL, MANUAL UPI TRANSITION & RECONCILIATION ====================

paymentRouter.get('/payments/:id/audit', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (!hasPermission(user.roleCode, 'finance.view', user.overrides)) {
      res.status(403).json({ error: 'Finance view permission required.' });
      return;
    }
    const events = await db
      .select()
      .from(paymentAuditEvents)
      .where(eq(paymentAuditEvents.paymentId, req.params.id))
      .orderBy(desc(paymentAuditEvents.createdAt));
    res.json({ events });
  } catch (err) {
    console.error('Payment audit error:', err);
    res.status(500).json({ error: 'Unable to load payment audit history.' });
  }
});

paymentRouter.post('/payments/:id/mark-under-verification', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    const canVerify =
      hasPermission(user.roleCode, 'payment.verify', user.overrides) ||
      hasPermission(user.roleCode, 'finance.verify_payment', user.overrides);
    if (!canVerify) {
      res.status(403).json({ error: 'payment.verify permission required.' });
      return;
    }
    const [existing] = await db.select().from(payments).where(eq(payments.id, req.params.id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }
    if (!canTransitionPaymentStatus(existing.status, 'UNDER_VERIFICATION')) {
      res.status(400).json({ error: `Cannot move payment from ${existing.status} to UNDER_VERIFICATION.` });
      return;
    }
    const [updated] = await db
      .update(payments)
      .set({ status: 'UNDER_VERIFICATION', updatedAt: new Date() })
      .where(eq(payments.id, existing.id))
      .returning();

    if (existing.orderId) {
      await db
        .update(orders)
        .set({ paymentStatus: 'UNDER_VERIFICATION', status: 'Payment Verification', updatedAt: new Date() })
        .where(eq(orders.id, existing.orderId));
    }

    await writePaymentAuditEvent({
      paymentId: existing.id,
      orderId: existing.orderId,
      eventType: 'UNDER_VERIFICATION',
      previousStatus: existing.status,
      newStatus: 'UNDER_VERIFICATION',
      actorId: user.id,
      actorEmail: user.email,
      notes: String(req.body?.notes ?? 'Moved to Under Verification while checking bank/UPI statement.'),
    });

    res.json({ payment: updated });
  } catch (err) {
    console.error('Mark under verification error:', err);
    res.status(500).json({ error: 'Unable to update payment status.' });
  }
});

// Send Payment-Only WhatsApp message (strict allowlist!)
paymentRouter.post('/whatsapp/send-payment', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (
      !hasPermission(user.roleCode, 'comms.whatsapp', user.overrides) &&
      !hasPermission(user.roleCode, 'payment.links', user.overrides)
    ) {
      res.status(403).json({ error: 'Permission required to send payment WhatsApp messages.' });
      return;
    }
    const messageType = String(req.body?.messageType ?? '');
    const recipientPhone = String(req.body?.recipientPhone ?? '').trim();
    const recipientName = String(req.body?.recipientName ?? '').trim();
    const body = String(req.body?.body ?? '').trim();

    if (!ALLOWED_PAYMENT_WHATSAPP_TYPES.includes(messageType as AllowedPaymentWhatsAppType)) {
      await writeSecurityEvent({
        eventType: 'WHATSAPP_POLICY_VIOLATION',
        severity: 'WARNING',
        actorId: user.id,
        description: `Blocked non-payment WhatsApp messageType "${messageType}" by ${user.email}.`,
        req,
      });
      res.status(403).json({
        error: 'WhatsApp Payment-Only Policy: only the 8 approved payment-related message types are allowed.',
      });
      return;
    }

    const result = await sendPaymentOnlyWhatsApp({
      recipientPhone,
      recipientName: recipientName || null,
      messageType: messageType as AllowedPaymentWhatsAppType,
      body,
      paymentId: req.body?.paymentId || null,
      orderId: req.body?.orderId || null,
      sentBy: user.id,
      idempotencyKey: req.body?.idempotencyKey || undefined,
    });

    if (result.status === 'POLICY_BLOCKED') {
      await writeSecurityEvent({
        eventType: 'WHATSAPP_POLICY_VIOLATION',
        severity: 'WARNING',
        actorId: user.id,
        description: `Blocked prohibited WhatsApp content by ${user.email}: ${result.error}`,
        req,
      });
      res.status(403).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Send payment WhatsApp error:', err);
    res.status(500).json({ error: 'Unable to send payment WhatsApp message.' });
  }
});

// Reconciliation & export
paymentRouter.get('/payments/reconciliation', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (!hasPermission(user.roleCode, 'finance.view', user.overrides)) {
      res.status(403).json({ error: 'Finance view permission required.' });
      return;
    }
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const statusFilter = String(req.query.status ?? '').trim().toUpperCase();
    const channelFilter = String(req.query.channel ?? '').trim().toUpperCase();
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();

    const [allPayments, allRefunds, allLinks] = await Promise.all([
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(refunds).orderBy(desc(refunds.createdAt)),
      db.select().from(paymentLinks).orderBy(desc(paymentLinks.createdAt)),
    ]);

    const filtered = allPayments.filter((p) => {
      if (statusFilter && p.status.toUpperCase() !== statusFilter) return false;
      if (channelFilter && (p.paymentChannel || '').toUpperCase() !== channelFilter) return false;
      if (from && new Date(p.createdAt).toISOString().slice(0, 10) < from) return false;
      if (to && new Date(p.createdAt).toISOString().slice(0, 10) > to) return false;
      if (q) {
        const hay = `${p.paymentCode} ${p.orderRef ?? ''} ${p.customerName} ${p.customerPhone ?? ''} ${p.transactionRef} ${p.razorpayPaymentId ?? ''} ${p.razorpayOrderId ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (req.query.format === 'csv') {
      const csv = toCsvString(
        ['Payment Code', 'Order Ref', 'Channel', 'Customer', 'Phone', 'UTR / Payment ID', 'Razorpay Order ID', 'Amount (INR)', 'Status', 'Verified At', 'Created At'],
        filtered.map((p) => [
          p.paymentCode,
          p.orderRef ?? '',
          p.paymentChannel,
          p.customerName,
          p.customerPhone ?? '',
          p.transactionRef,
          p.razorpayOrderId ?? '',
          (p.amountPaise / 100).toFixed(2),
          p.status,
          p.verifiedAt ? new Date(p.verifiedAt).toISOString() : '',
          new Date(p.createdAt).toISOString(),
        ]),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="fixbyte-payments-reconciliation.csv"');
      res.send(csv);
      return;
    }

    const verifiedPaise = allPayments.filter((p) => p.status === 'VERIFIED').reduce((s, p) => s + p.amountPaise, 0);
    const pendingPaise = allPayments
      .filter((p) => ['SUBMITTED', 'UNDER_VERIFICATION', 'PENDING_VERIFICATION', 'PENDING'].includes(p.status))
      .reduce((s, p) => s + p.amountPaise, 0);
    const rejectedPaise = allPayments.filter((p) => p.status === 'REJECTED').reduce((s, p) => s + p.amountPaise, 0);
    const failedPaise = allPayments.filter((p) => p.status === 'FAILED').reduce((s, p) => s + p.amountPaise, 0);
    const refundedPaise = allRefunds.reduce((s, r) => s + r.amountPaise, 0);

    res.json({
      summary: {
        verifiedPaise,
        pendingPaise,
        rejectedPaise,
        failedPaise,
        refundedPaise,
        netCollectedPaise: verifiedPaise - refundedPaise,
        activeLinksCount: allLinks.filter((l) => ['CREATED', 'SENT'].includes(l.status)).length,
        pendingQueueCount: allPayments.filter((p) =>
          ['SUBMITTED', 'UNDER_VERIFICATION', 'PENDING_VERIFICATION'].includes(p.status),
        ).length,
      },
      payments: filtered,
      refunds: allRefunds,
    });
  } catch (err) {
    console.error('Reconciliation error:', err);
    res.status(500).json({ error: 'Unable to load payment reconciliation.' });
  }
});

// Verified-only P&L, Cash Flow, GST & Performance report
paymentRouter.get('/finance/reports', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (!hasPermission(user.roleCode, 'finance.view', user.overrides)) {
      res.status(403).json({ error: 'Finance view permission required.' });
      return;
    }

    const [allOrders, allPayments, allRefunds, allExpenses, allComms, allStaff] = await Promise.all([
      db.select().from(orders),
      db.select().from(payments),
      db.select().from(refunds),
      db.select().from(expenses),
      db.select().from(commissions),
      db.select({ id: profiles.id, fullName: profiles.fullName, staffCode: profiles.staffCode }).from(profiles),
    ]);

    const verifiedPaymentsPaise = allPayments.filter((p) => p.status === 'VERIFIED').reduce((s, p) => s + p.amountPaise, 0);
    const pendingVerificationPaise = allPayments
      .filter((p) => ['SUBMITTED', 'UNDER_VERIFICATION', 'PENDING_VERIFICATION'].includes(p.status))
      .reduce((s, p) => s + p.amountPaise, 0);
    const totalRefundsPaise = allRefunds.reduce((s, r) => s + r.amountPaise, 0);
    const totalExpensesPaise = allExpenses.reduce((s, e) => s + e.amountPaise, 0);
    const gstCollectedPaise = allOrders
      .filter((o) => o.collectedPaise > 0)
      .reduce((s, o) => s + Math.round((o.gstAmountPaise * Math.min(o.collectedPaise, o.totalAmountPaise)) / Math.max(1, o.totalAmountPaise)), 0);
    const commPaidPaise = allComms.filter((c) => c.status === 'PAID').reduce((s, c) => s + c.netCommissionPaise, 0);
    const commLiabilityPaise = allComms
      .filter((c) => ['PENDING', 'APPROVED', 'PAYABLE'].includes(c.status))
      .reduce((s, c) => s + c.netCommissionPaise, 0);

    const netRevenuePaise = verifiedPaymentsPaise - totalRefundsPaise;
    const netProfitPaise = netRevenuePaise - gstCollectedPaise - totalExpensesPaise - commPaidPaise;

    const staffMap = new Map(allStaff.map((s) => [s.id, s]));
    const perfMap = new Map<string, { staffId: string; name: string; staffCode: string; orders: number; collectedPaise: number }>();
    for (const o of allOrders) {
      if (!o.salesOwnerId) continue;
      const st = staffMap.get(o.salesOwnerId);
      const curr = perfMap.get(o.salesOwnerId) ?? {
        staffId: o.salesOwnerId,
        name: st?.fullName ?? 'Unknown',
        staffCode: st?.staffCode ?? '',
        orders: 0,
        collectedPaise: 0,
      };
      curr.orders += 1;
      curr.collectedPaise += Math.max(0, o.collectedPaise - o.refundedPaise);
      perfMap.set(o.salesOwnerId, curr);
    }

    res.json({
      pnl: {
        verifiedPaymentsPaise,
        pendingVerificationPaise,
        totalRefundsPaise,
        netRevenuePaise,
        gstCollectedPaise,
        totalExpensesPaise,
        commPaidPaise,
        commLiabilityPaise,
        netProfitPaise,
      },
      staffPerformance: Array.from(perfMap.values()).sort((a, b) => b.collectedPaise - a.collectedPaise),
      channelBreakdown: {
        RAZORPAY_CHECKOUT: allPayments.filter((p) => p.status === 'VERIFIED' && p.paymentChannel === 'RAZORPAY_CHECKOUT').reduce((s, p) => s + p.amountPaise, 0),
        RAZORPAY_PAYMENT_LINK: allPayments.filter((p) => p.status === 'VERIFIED' && p.paymentChannel === 'RAZORPAY_PAYMENT_LINK').reduce((s, p) => s + p.amountPaise, 0),
        MANUAL_UPI: allPayments.filter((p) => p.status === 'VERIFIED' && ['MANUAL_UPI', 'UPI'].includes(p.paymentChannel || p.method)).reduce((s, p) => s + p.amountPaise, 0),
      },
    });
  } catch (err) {
    console.error('Finance reports error:', err);
    res.status(500).json({ error: 'Unable to compute financial report.' });
  }
});

// Update Order lifecycle status cleanly
paymentRouter.patch('/orders/:id/status', requireSession(), async (req: AuthRequest, res) => {
  try {
    const user = req.sessionUser!;
    if (
      !hasPermission(user.roleCode, 'finance.verify_payment', user.overrides) &&
      !hasPermission(user.roleCode, 'projects.manage', user.overrides)
    ) {
      res.status(403).json({ error: 'Permission denied to update order status.' });
      return;
    }
    const allowed = [
      'New', 'Pending Payment', 'Partially Paid', 'Payment Verification', 'Confirmed',
      'In Progress', 'Under Review', 'Revision', 'Completed', 'Delivered', 'Cancelled', 'Refunded',
    ];
    const nextStatus = String(req.body?.status ?? '');
    if (!allowed.includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }
    const [updated] = await db
      .update(orders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(orders.id, req.params.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    await writeAuditLog({
      actor: user,
      action: 'ORDER_STATUS_UPDATED',
      entityType: 'order',
      entityId: updated.id,
      details: { orderNumber: updated.orderNumber, status: nextStatus },
      req,
    });
    res.json({ order: updated });
  } catch (err) {
    console.error('Update order status error:', err);
    res.status(500).json({ error: 'Unable to update order status.' });
  }
});
