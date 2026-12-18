import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  customerEnquiries,
  customers,
  leads,
  orders,
  payments,
  products,
  services,
  webhookLogs,
} from '../../db/schema.ts';
import { and, count, eq } from 'drizzle-orm';
import { formatCode, rupeesToPaise } from '../../lib/businessLogic.ts';
import { validateUtrReference } from '../../lib/paymentLogic.ts';
import { sha256Hex, verifyWebsiteWebhookSignature } from '../paymentCrypto.ts';
import { getServerSecret, writePaymentAuditEvent } from '../paymentSettingsService.ts';

/**
 * Signed Backend Integration API for https://fixbyteindiahook.vercel.app
 * Headers required on every request:
 *   x-fixbyte-timestamp: unix epoch seconds
 *   x-fixbyte-signature: HMAC-SHA256 hex of `${timestamp}.${rawBody}`
 *   x-fixbyte-event-id: unique event ID for idempotency
 */
export const websiteSyncRouter = Router();

interface RawBodyReq extends Request {
  rawBody?: Buffer;
}

async function verifyWebsiteAuth(req: RawBodyReq, res: Response, next: NextFunction): Promise<void> {
  const sharedSecret = await getServerSecret('website_webhook_secret');
  const timestamp = String(req.headers['x-fixbyte-timestamp'] ?? '');
  const signature = String(req.headers['x-fixbyte-signature'] ?? '');
  const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
  const payloadHash = sha256Hex(rawBody);

  const check = verifyWebsiteWebhookSignature({
    rawBody,
    timestamp,
    signature,
    sharedSecret: sharedSecret ?? '',
  });

  if (!check.valid) {
    await db
      .insert(webhookLogs)
      .values({
        source: 'WEBSITE',
        eventId: `rejected:${payloadHash.slice(0, 20)}:${Date.now()}`,
        eventType: req.path,
        signatureValid: false,
        payloadHash,
        status: 'REJECTED_SIGNATURE',
        errorMessage: check.reason,
      })
      .onConflictDoNothing();
    res.status(401).json({ error: check.reason });
    return;
  }

  next();
}

websiteSyncRouter.use(verifyWebsiteAuth);

// Sync approved products, services, and prices to main website backend
websiteSyncRouter.get('/catalog', async (_req, res) => {
  try {
    const [activeProducts, activeServices] = await Promise.all([
      db
        .select({
          code: products.code,
          slug: products.slug,
          name: products.name,
          categoryName: products.categoryName,
          shortDescription: products.shortDescription,
          basePricePaise: products.basePricePaise,
          promoPricePaise: products.promoPricePaise,
          gstPercent: products.gstPercent,
          version: products.version,
        })
        .from(products)
        .where(and(eq(products.status, 'ACTIVE'), eq(products.isVisible, true))),
      db
        .select({
          code: services.code,
          name: services.name,
          category: services.category,
          description: services.description,
          startingPricePaise: services.startingPricePaise,
          gstPercent: services.gstPercent,
          deliveryDays: services.deliveryDays,
        })
        .from(services)
        .where(and(eq(services.isActive, true), eq(services.isArchived, false))),
    ]);
    res.json({ products: activeProducts, services: activeServices, syncedAt: new Date().toISOString() });
  } catch (err) {
    console.error('Website catalog sync error:', err);
    res.status(500).json({ error: 'Unable to export catalog.' });
  }
});

// Website enquiry -> Portal CRM lead + customer_enquiries
const enquirySchema = z.object({
  externalLeadId: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(20),
  email: z.string().trim().email().optional().or(z.literal('')),
  companyName: z.string().trim().max(150).optional().or(z.literal('')),
  subject: z.string().trim().max(160).optional().default('Website Enquiry'),
  serviceInterest: z.string().trim().max(120).optional(),
  message: z.string().trim().min(2).max(2000),
});

websiteSyncRouter.post('/enquiry', async (req: RawBodyReq, res) => {
  try {
    const parsed = enquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid enquiry payload.' });
      return;
    }
    const d = parsed.data;
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const eventId = String(req.headers['x-fixbyte-event-id'] ?? `enq:${d.externalLeadId}`);

    const dup = await db
      .select({ id: leads.id, leadCode: leads.leadCode })
      .from(leads)
      .where(eq(leads.externalLeadId, d.externalLeadId))
      .limit(1);
    if (dup.length > 0) {
      res.json({ ok: true, duplicate: true, leadCode: dup[0].leadCode });
      return;
    }

    const [{ value: lCnt }] = await db.select({ value: count() }).from(leads);
    const [{ value: eCnt }] = await db.select({ value: count() }).from(customerEnquiries);
    const leadCode = formatCode('FB-LD', Number(lCnt) + 1);

    const [lead] = await db
      .insert(leads)
      .values({
        leadCode,
        externalLeadId: d.externalLeadId,
        customerName: d.fullName,
        phone: d.phone,
        whatsappNumber: d.phone,
        email: d.email || null,
        businessName: d.companyName || null,
        interestedServiceName: d.serviceInterest || null,
        source: 'Website',
        priority: 'HIGH',
        status: 'New',
        notes: `${d.subject}: ${d.message}`,
      })
      .returning();

    await db.insert(customerEnquiries).values({
      enquiryCode: formatCode('FB-ENQ', Number(eCnt) + 1),
      fullName: d.fullName,
      phone: d.phone,
      email: d.email || null,
      companyName: d.companyName || null,
      subject: d.subject,
      serviceInterest: d.serviceInterest || null,
      message: d.message,
      sourcePage: 'https://fixbyteindiahook.vercel.app',
      status: 'NEW',
    });

    await db
      .insert(webhookLogs)
      .values({
        source: 'WEBSITE',
        eventId,
        eventType: 'enquiry.created',
        signatureValid: true,
        payloadHash: sha256Hex(rawBody),
        status: 'PROCESSED',
      })
      .onConflictDoNothing();

    res.status(201).json({ ok: true, leadCode: lead.leadCode, leadId: lead.id });
  } catch (err) {
    console.error('Website enquiry sync error:', err);
    res.status(500).json({ error: 'Unable to sync website enquiry.' });
  }
});

// Website order -> Portal Customer + Order (idempotent via externalOrderId)
const orderSyncSchema = z.object({
  externalOrderId: z.string().trim().min(2).max(120),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(7).max(20),
  customerEmail: z.string().trim().email().optional().or(z.literal('')),
  businessName: z.string().trim().max(150).optional().or(z.literal('')),
  serviceName: z.string().trim().min(2).max(150),
  amountRupees: z.union([z.number(), z.string()]),
  discountRupees: z.union([z.number(), z.string()]).optional().default(0),
  gstPercent: z.coerce.number().int().min(0).max(28).optional().default(18),
  state: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
});

websiteSyncRouter.post('/order', async (req: RawBodyReq, res) => {
  try {
    const parsed = orderSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid order payload.' });
      return;
    }
    const d = parsed.data;
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const eventId = String(req.headers['x-fixbyte-event-id'] ?? `ord:${d.externalOrderId}`);

    const dup = await db
      .select()
      .from(orders)
      .where(eq(orders.externalOrderId, d.externalOrderId))
      .limit(1);
    if (dup.length > 0) {
      res.json({ ok: true, duplicate: true, orderNumber: dup[0].orderNumber, paymentUrl: `/pay/${dup[0].orderNumber}` });
      return;
    }

    const totalPaise = rupeesToPaise(d.amountRupees);
    const discountPaise = rupeesToPaise(d.discountRupees);
    const eligibleServiceAmountPaise = Math.max(0, Math.round(totalPaise / (1 + d.gstPercent / 100)));
    const gstAmountPaise = Math.max(0, totalPaise - eligibleServiceAmountPaise);

    const [{ value: cusCnt }] = await db.select({ value: count() }).from(customers);
    const [cust] = await db
      .insert(customers)
      .values({
        customerCode: formatCode('FB-CUS', Number(cusCnt) + 1),
        name: d.customerName,
        businessName: d.businessName || null,
        phone: d.customerPhone,
        whatsappNumber: d.customerPhone,
        email: d.customerEmail || null,
        city: d.city || null,
        state: d.state || null,
      })
      .returning();

    const [{ value: ordCnt }] = await db.select({ value: count() }).from(orders);
    const seq = Number(ordCnt) + 1;
    const orderNumber = formatCode('FB-ORD', seq);

    const [created] = await db
      .insert(orders)
      .values({
        orderNumber,
        invoiceNumber: formatCode('FB-INV', seq),
        source: 'WEBSITE',
        externalOrderId: d.externalOrderId,
        customerId: cust.id,
        customerName: d.customerName,
        customerPhone: d.customerPhone,
        customerEmail: d.customerEmail || null,
        businessName: d.businessName || null,
        serviceName: d.serviceName,
        eligibleServiceAmountPaise,
        discountPaise,
        gstPercent: d.gstPercent,
        gstAmountPaise,
        totalAmountPaise: totalPaise,
        collectedPaise: 0,
        paymentStatus: 'PENDING_PAYMENT',
        status: 'Pending Payment',
        state: d.state || null,
        city: d.city || null,
      })
      .returning();

    await db
      .insert(webhookLogs)
      .values({
        source: 'WEBSITE',
        eventId,
        eventType: 'order.created',
        signatureValid: true,
        payloadHash: sha256Hex(rawBody),
        status: 'PROCESSED',
      })
      .onConflictDoNothing();

    res.status(201).json({
      ok: true,
      orderId: created.id,
      orderNumber: created.orderNumber,
      paymentUrl: `/pay/${created.orderNumber}`,
    });
  } catch (err) {
    console.error('Website order sync error:', err);
    res.status(500).json({ error: 'Unable to sync website order.' });
  }
});

// Website payment claim sync (Manual UPI claims stay strictly SUBMITTED!)
const paySyncSchema = z.object({
  externalOrderId: z.string().trim().min(2).max(120),
  channel: z.enum(['MANUAL_UPI', 'RAZORPAY_CHECKOUT', 'RAZORPAY_PAYMENT_LINK']),
  transactionRef: z.string().trim().min(6).max(100),
  amountRupees: z.union([z.number(), z.string()]),
  receiptUrl: z.string().trim().max(500).optional(),
});

websiteSyncRouter.post('/payment', async (req: RawBodyReq, res) => {
  try {
    const parsed = paySyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment payload.' });
      return;
    }
    const d = parsed.data;
    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.externalOrderId, d.externalOrderId))
      .limit(1);
    if (!order) {
      res.status(404).json({ error: 'Synced order not found for externalOrderId.' });
      return;
    }

    const refCheck = validateUtrReference(d.transactionRef);
    const normalizedRef = refCheck.valid ? refCheck.normalized : d.transactionRef.trim();

    const dup = await db
      .select({ id: payments.id, paymentCode: payments.paymentCode })
      .from(payments)
      .where(eq(payments.transactionRef, normalizedRef))
      .limit(1);
    if (dup.length > 0) {
      res.json({ ok: true, duplicate: true, paymentCode: dup[0].paymentCode });
      return;
    }

    const [{ value: pCnt }] = await db.select({ value: count() }).from(payments);
    const amountPaise = rupeesToPaise(d.amountRupees);
    // Website sync NEVER auto-verifies Manual UPI or unverified Razorpay claims!
    const [created] = await db
      .insert(payments)
      .values({
        paymentCode: formatCode('FB-PAY', Number(pCnt) + 1),
        orderId: order.id,
        orderRef: order.orderNumber,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        method: d.channel,
        paymentChannel: d.channel,
        transactionRef: normalizedRef,
        receiptUrl: d.receiptUrl && /^https?:\/\//i.test(d.receiptUrl) ? d.receiptUrl : null,
        idempotencyKey: `web:${normalizedRef}`,
        currency: 'INR',
        amountPaise,
        status: 'SUBMITTED',
        notes: 'Synced from Website. Awaiting Admin / verified Razorpay webhook confirmation.',
      })
      .returning();

    await writePaymentAuditEvent({
      paymentId: created.id,
      orderId: order.id,
      eventType: 'UTR_SUBMITTED',
      newStatus: 'SUBMITTED',
      actorEmail: 'website-sync',
      notes: `Website payment claim synced (${d.channel}) ref ${normalizedRef}.`,
    });

    res.status(201).json({ ok: true, paymentCode: created.paymentCode, status: created.status });
  } catch (err) {
    console.error('Website payment sync error:', err);
    res.status(500).json({ error: 'Unable to sync website payment.' });
  }
});
