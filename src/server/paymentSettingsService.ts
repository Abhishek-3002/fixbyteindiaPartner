import { db } from '../db/index.ts';
import {
  encryptedSecrets,
  paymentAuditEvents,
  systemSettings,
  whatsappConsents,
  whatsappMessages,
} from '../db/schema.ts';
import { eq } from 'drizzle-orm';
import { buildWhatsAppLink } from '../lib/businessLogic.ts';
import {
  OFFICIAL_UPI_ID,
  OFFICIAL_UPI_PAYEE,
  validatePaymentOnlyWhatsAppMessage,
  type AllowedPaymentWhatsAppType,
} from '../lib/paymentLogic.ts';
import { decryptSecret } from './paymentCrypto.ts';

export type SecretKeyName =
  | 'razorpay_key_secret'
  | 'razorpay_webhook_secret'
  | 'whatsapp_access_token'
  | 'whatsapp_app_secret'
  | 'website_webhook_secret';

const ENV_MAP: Record<SecretKeyName, string> = {
  razorpay_key_secret: 'RAZORPAY_KEY_SECRET',
  razorpay_webhook_secret: 'RAZORPAY_WEBHOOK_SECRET',
  whatsapp_access_token: 'WHATSAPP_ACCESS_TOKEN',
  whatsapp_app_secret: 'WHATSAPP_APP_SECRET',
  website_webhook_secret: 'WEBSITE_WEBHOOK_SECRET',
};

export interface PaymentSettingsConfig {
  razorpayMode: 'TEST' | 'LIVE';
  razorpayKeyId: string;
  razorpayCheckoutEnabled: boolean;
  razorpayPaymentLinksEnabled: boolean;
  upiId: string;
  upiPayeeName: string;
  upiQrImageUrl: string;
  currency: string;
  defaultPaymentLinkExpiryHours: number;
  allowPartialPayments: boolean;
  refundPolicyDays: number;
  autoRefundEnabled: boolean;
  whatsappPhoneNumberId: string;
  whatsappBusinessAccountId: string;
  whatsappPaymentTemplates: Record<string, string>;
  websiteUrl: string;
}

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettingsConfig = {
  razorpayMode: 'TEST',
  razorpayKeyId: process.env['RAZORPAY_KEY_ID']?.trim() || '',
  razorpayCheckoutEnabled: true,
  razorpayPaymentLinksEnabled: true,
  upiId: OFFICIAL_UPI_ID,
  upiPayeeName: OFFICIAL_UPI_PAYEE,
  upiQrImageUrl: '',
  currency: 'INR',
  defaultPaymentLinkExpiryHours: 72,
  allowPartialPayments: true,
  refundPolicyDays: 7,
  autoRefundEnabled: false,
  whatsappPhoneNumberId: process.env['WHATSAPP_PHONE_NUMBER_ID']?.trim() || '',
  whatsappBusinessAccountId: process.env['WHATSAPP_BUSINESS_ACCOUNT_ID']?.trim() || '',
  whatsappPaymentTemplates: {
    PAYMENT_REQUEST: 'payment_request',
    RAZORPAY_PAYMENT_LINK: 'razorpay_payment_link',
    PAYMENT_REMINDER: 'payment_reminder',
    PAYMENT_SUCCESS: 'payment_confirmation',
    PAYMENT_FAILED: 'payment_failed',
    UPI_VERIFICATION_REQUEST: 'upi_verification_request',
    PENDING_PAYMENT_REMINDER: 'pending_payment_reminder',
    REFUND_CONFIRMATION: 'refund_confirmation',
  },
  websiteUrl: 'https://fixbyteindiahook.vercel.app',
};

export async function getPaymentSettingsConfig(): Promise<PaymentSettingsConfig> {
  const [row] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, 'payment_settings'))
    .limit(1);
  const stored = (row?.value as Partial<PaymentSettingsConfig>) ?? {};
  return {
    ...DEFAULT_PAYMENT_SETTINGS,
    ...stored,
    razorpayKeyId: stored.razorpayKeyId || process.env['RAZORPAY_KEY_ID']?.trim() || '',
    upiId: stored.upiId || OFFICIAL_UPI_ID,
    upiPayeeName: stored.upiPayeeName || OFFICIAL_UPI_PAYEE,
    whatsappPhoneNumberId:
      stored.whatsappPhoneNumberId || process.env['WHATSAPP_PHONE_NUMBER_ID']?.trim() || '',
    whatsappBusinessAccountId:
      stored.whatsappBusinessAccountId || process.env['WHATSAPP_BUSINESS_ACCOUNT_ID']?.trim() || '',
    whatsappPaymentTemplates: {
      ...DEFAULT_PAYMENT_SETTINGS.whatsappPaymentTemplates,
      ...(stored.whatsappPaymentTemplates ?? {}),
    },
  };
}

/**
 * Resolves a private integration secret server-side ONLY.
 * Priority: encrypted_secrets DB table -> process.env fallback.
 * Never return the raw output of this function in any HTTP response or log.
 */
export async function getServerSecret(key: SecretKeyName): Promise<string | null> {
  const [row] = await db
    .select()
    .from(encryptedSecrets)
    .where(eq(encryptedSecrets.key, key))
    .limit(1);
  if (row) {
    const decrypted = decryptSecret(row);
    if (decrypted) return decrypted;
  }
  const envVal = process.env[ENV_MAP[key]]?.trim();
  return envVal || null;
}

export async function getMaskedSecretStatuses(): Promise<
  Record<SecretKeyName, { configured: boolean; source: 'DB_ENCRYPTED' | 'ENV' | 'NONE'; masked: string }>
> {
  const rows = await db.select().from(encryptedSecrets);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const keys: SecretKeyName[] = [
    'razorpay_key_secret',
    'razorpay_webhook_secret',
    'whatsapp_access_token',
    'whatsapp_app_secret',
    'website_webhook_secret',
  ];
  const result = {} as Record<
    SecretKeyName,
    { configured: boolean; source: 'DB_ENCRYPTED' | 'ENV' | 'NONE'; masked: string }
  >;
  for (const k of keys) {
    const dbRow = byKey.get(k);
    if (dbRow) {
      result[k] = {
        configured: true,
        source: 'DB_ENCRYPTED',
        masked: `••••••••${dbRow.last4 || '****'}`,
      };
    } else if (process.env[ENV_MAP[k]]?.trim()) {
      const val = process.env[ENV_MAP[k]]!.trim();
      result[k] = {
        configured: true,
        source: 'ENV',
        masked: `••••••••${val.slice(-4)}`,
      };
    } else {
      result[k] = { configured: false, source: 'NONE', masked: 'Not configured' };
    }
  }
  return result;
}

export async function writePaymentAuditEvent(params: {
  paymentId?: string | null;
  orderId?: string | null;
  eventType: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  actorId?: string | null;
  actorEmail?: string | null;
  notes: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(paymentAuditEvents).values({
      paymentId: params.paymentId ?? null,
      orderId: params.orderId ?? null,
      eventType: params.eventType,
      previousStatus: params.previousStatus ?? null,
      newStatus: params.newStatus ?? null,
      actorId: params.actorId ?? null,
      actorEmail: params.actorEmail ?? null,
      notes: params.notes,
      metadata: params.metadata ?? null,
    });
  } catch (err) {
    console.error('Failed to write payment audit event:', err);
  }
}

/**
 * Payment-Only WhatsApp Dispatch Helper.
 * Strictly validates messageType against the 8 allowed payment categories.
 * Never marks a message as SENT/DELIVERED unless Meta Graph API confirms it.
 */
export async function sendPaymentOnlyWhatsApp(params: {
  recipientPhone: string;
  recipientName?: string | null;
  messageType: AllowedPaymentWhatsAppType;
  body: string;
  paymentId?: string | null;
  orderId?: string | null;
  sentBy?: string | null;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  status: 'SENT' | 'FAILED' | 'CLICK_TO_CHAT' | 'DUPLICATE_SKIPPED' | 'POLICY_BLOCKED';
  clickToChatUrl: string;
  providerMessageId?: string | null;
  error?: string;
  logId?: string;
}> {
  const clickToChatUrl = buildWhatsAppLink(params.recipientPhone, params.body);
  const policyCheck = validatePaymentOnlyWhatsAppMessage({
    messageType: params.messageType,
    body: params.body,
  });
  if (!policyCheck.allowed) {
    return { ok: false, status: 'POLICY_BLOCKED', clickToChatUrl, error: policyCheck.reason };
  }

  if (params.idempotencyKey) {
    const existing = await db
      .select({ id: whatsappMessages.id, status: whatsappMessages.status })
      .from(whatsappMessages)
      .where(eq(whatsappMessages.idempotencyKey, params.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      return {
        ok: true,
        status: 'DUPLICATE_SKIPPED',
        clickToChatUrl,
        logId: existing[0].id,
      };
    }
  }

  const cfg = await getPaymentSettingsConfig();
  const accessToken = await getServerSecret('whatsapp_access_token');
  const templateName = cfg.whatsappPaymentTemplates[params.messageType] || params.messageType.toLowerCase();

  // Check explicit opt-out record
  const cleanDigits = params.recipientPhone.replace(/\D/g, '').slice(-10);
  const [consent] = await db
    .select()
    .from(whatsappConsents)
    .where(eq(whatsappConsents.phone, cleanDigits))
    .limit(1);
  if (consent && !consent.optedIn) {
    const [logged] = await db
      .insert(whatsappMessages)
      .values({
        recipientPhone: params.recipientPhone,
        recipientName: params.recipientName ?? null,
        templateName,
        messageType: params.messageType,
        paymentId: params.paymentId ?? null,
        orderId: params.orderId ?? null,
        body: params.body,
        status: 'FAILED',
        deliveryConfirmed: false,
        errorMessage: 'Recipient opted out of WhatsApp communications.',
        sentBy: params.sentBy ?? null,
        idempotencyKey: params.idempotencyKey ?? null,
      })
      .returning({ id: whatsappMessages.id });
    return {
      ok: false,
      status: 'FAILED',
      clickToChatUrl,
      error: 'Recipient has opted out of WhatsApp messages.',
      logId: logged.id,
    };
  }

  if (cfg.whatsappPhoneNumberId && accessToken) {
    try {
      const normalizedTo = params.recipientPhone.replace(/\D/g, '');
      const to = normalizedTo.length === 10 ? `91${normalizedTo}` : normalizedTo;
      const response = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(cfg.whatsappPhoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: { preview_url: true, body: params.body },
          }),
        },
      );
      const json = (await response.json()) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };
      if (response.ok && json.messages?.[0]?.id) {
        const providerId = json.messages[0].id;
        const [logged] = await db
          .insert(whatsappMessages)
          .values({
            recipientPhone: params.recipientPhone,
            recipientName: params.recipientName ?? null,
            templateName,
            messageType: params.messageType,
            paymentId: params.paymentId ?? null,
            orderId: params.orderId ?? null,
            providerMessageId: providerId,
            deliveryConfirmed: false, // Becomes true only when provider webhook confirms delivered
            body: params.body,
            status: 'SENT',
            sentBy: params.sentBy ?? null,
            idempotencyKey: params.idempotencyKey ?? null,
          })
          .returning({ id: whatsappMessages.id });
        return {
          ok: true,
          status: 'SENT',
          clickToChatUrl,
          providerMessageId: providerId,
          logId: logged.id,
        };
      }
      const errMsg = json.error?.message || `WhatsApp Cloud API HTTP ${response.status}`;
      const [logged] = await db
        .insert(whatsappMessages)
        .values({
          recipientPhone: params.recipientPhone,
          recipientName: params.recipientName ?? null,
          templateName,
          messageType: params.messageType,
          paymentId: params.paymentId ?? null,
          orderId: params.orderId ?? null,
          body: params.body,
          status: 'FAILED',
          deliveryConfirmed: false,
          errorMessage: errMsg,
          sentBy: params.sentBy ?? null,
          idempotencyKey: params.idempotencyKey ?? null,
        })
        .returning({ id: whatsappMessages.id });
      return { ok: false, status: 'FAILED', clickToChatUrl, error: errMsg, logId: logged.id };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'WhatsApp Cloud API network error';
      return { ok: false, status: 'FAILED', clickToChatUrl, error: errMsg };
    }
  }

  // Honest fallback: API not configured -> record CLICK_TO_CHAT (NEVER SENT or DELIVERED!)
  const [logged] = await db
    .insert(whatsappMessages)
    .values({
      recipientPhone: params.recipientPhone,
      recipientName: params.recipientName ?? null,
      templateName,
      messageType: params.messageType,
      paymentId: params.paymentId ?? null,
      orderId: params.orderId ?? null,
      body: params.body,
      status: 'CLICK_TO_CHAT',
      deliveryConfirmed: false,
      errorMessage: 'WhatsApp Business API not configured — manual click-to-chat link generated.',
      sentBy: params.sentBy ?? null,
      idempotencyKey: params.idempotencyKey ?? null,
    })
    .returning({ id: whatsappMessages.id });

  return {
    ok: true,
    status: 'CLICK_TO_CHAT',
    clickToChatUrl,
    logId: logged.id,
  };
}
