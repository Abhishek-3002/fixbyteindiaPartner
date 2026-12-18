/**
 * Pure, deterministic payment, webhook, WhatsApp Payment-Only policy,
 * secret masking, and order/payment state machine logic for FIXBYTE INDIA.
 */

export const OFFICIAL_UPI_ID = '8000540156@ptsbi';
export const OFFICIAL_UPI_PAYEE = 'FIXBYTE INDIA';
export const MAIN_WEBSITE_URL = 'https://fixbyteindiahook.vercel.app';

export const PRIMARY_PAYMENT_METHODS = [
  'RAZORPAY_CHECKOUT',
  'RAZORPAY_PAYMENT_LINK',
  'MANUAL_UPI',
] as const;

export type PrimaryPaymentMethod = (typeof PRIMARY_PAYMENT_METHODS)[number];

export const ORDER_STATUSES = [
  'New',
  'Pending Payment',
  'Partially Paid',
  'Payment Verification',
  'Confirmed',
  'In Progress',
  'Under Review',
  'Revision',
  'Completed',
  'Delivered',
  'Cancelled',
  'Refunded',
] as const;

export type OrderLifecycleStatus = (typeof ORDER_STATUSES)[number];

export const MANUAL_UPI_STATUSES = [
  'PENDING',
  'SUBMITTED',
  'UNDER_VERIFICATION',
  'VERIFIED',
  'REJECTED',
  'REFUNDED',
] as const;

export type ManualUpiStatus = (typeof MANUAL_UPI_STATUSES)[number];

export const MANUAL_UPI_TRANSITIONS: Record<string, string[]> = {
  PENDING: ['SUBMITTED', 'REJECTED'],
  SUBMITTED: ['UNDER_VERIFICATION', 'VERIFIED', 'REJECTED'],
  PENDING_VERIFICATION: ['UNDER_VERIFICATION', 'VERIFIED', 'REJECTED'],
  UNDER_VERIFICATION: ['VERIFIED', 'REJECTED'],
  VERIFIED: ['REFUNDED'],
  REJECTED: [],
  REFUNDED: [],
};

export function canTransitionPaymentStatus(fromStatus: string, toStatus: string): boolean {
  const allowed = MANUAL_UPI_TRANSITIONS[fromStatus] ?? [];
  return allowed.includes(toStatus);
}

/**
 * Critical fraud-control rule:
 * No user may verify/approve their own submitted payment claim.
 */
export function canVerifyPaymentClaim(params: {
  actorId: string;
  recordedById: string | null | undefined;
}): { allowed: boolean; reason: string } {
  if (params.recordedById && params.actorId === params.recordedById) {
    return {
      allowed: false,
      reason: 'Self-approval blocked: you cannot verify a payment claim that you submitted.',
    };
  }
  return { allowed: true, reason: 'Allowed' };
}

/**
 * Strict WhatsApp Payment-Only Policy Allowlist.
 * ONLY these 8 exact payment-related message categories are permitted.
 */
export const ALLOWED_PAYMENT_WHATSAPP_TYPES = [
  'PAYMENT_REQUEST',
  'RAZORPAY_PAYMENT_LINK',
  'PAYMENT_REMINDER',
  'PAYMENT_SUCCESS',
  'PAYMENT_FAILED',
  'UPI_VERIFICATION_REQUEST',
  'PENDING_PAYMENT_REMINDER',
  'REFUND_CONFIRMATION',
] as const;

export type AllowedPaymentWhatsAppType = (typeof ALLOWED_PAYMENT_WHATSAPP_TYPES)[number];

export const WHATSAPP_PAYMENT_TYPE_LABELS: Record<AllowedPaymentWhatsAppType, string> = {
  PAYMENT_REQUEST: 'Payment Request',
  RAZORPAY_PAYMENT_LINK: 'Razorpay Payment Link',
  PAYMENT_REMINDER: 'Payment Reminder',
  PAYMENT_SUCCESS: 'Payment Successful Confirmation',
  PAYMENT_FAILED: 'Payment Failed Notification',
  UPI_VERIFICATION_REQUEST: 'UPI Verification Request',
  PENDING_PAYMENT_REMINDER: 'Pending Payment Reminder',
  REFUND_CONFIRMATION: 'Refund Confirmation',
};

const PROHIBITED_WHATSAPP_KEYWORDS = [
  /\bdiscount offer\b/i,
  /\bspecial offer\b/i,
  /\bpromo(tion|tional)?\b/i,
  /\bcoupon\b/i,
  /\bfestive sale\b/i,
  /\bwe are hiring\b/i,
  /\bjob opening\b/i,
  /\binterview scheduled\b/i,
  /\brecruitment\b/i,
  /\bnewsletter\b/i,
  /\bmarketing campaign\b/i,
];

export function isAllowedPaymentWhatsAppType(messageType: string): messageType is AllowedPaymentWhatsAppType {
  return (ALLOWED_PAYMENT_WHATSAPP_TYPES as readonly string[]).includes(messageType);
}

export function validatePaymentOnlyWhatsAppMessage(params: {
  messageType: string;
  body: string;
  templateName?: string;
}): { allowed: boolean; reason: string } {
  if (!isAllowedPaymentWhatsAppType(params.messageType)) {
    return {
      allowed: false,
      reason: `WhatsApp Payment-Only Policy violation: "${params.messageType}" is prohibited. Only the 8 approved payment message types are permitted.`,
    };
  }
  const combined = `${params.templateName ?? ''} ${params.body}`.trim();
  for (const rx of PROHIBITED_WHATSAPP_KEYWORDS) {
    if (rx.test(combined)) {
      return {
        allowed: false,
        reason: 'WhatsApp Payment-Only Policy violation: marketing, promotional, recruitment, or non-payment content is strictly prohibited.',
      };
    }
  }
  if (params.body.trim().length < 8) {
    return { allowed: false, reason: 'Message body is too short.' };
  }
  return { allowed: true, reason: 'Allowed' };
}

/**
 * Builds a standards-compliant NPCI UPI deep link URI for Manual UPI payment & QR codes.
 */
export function buildUpiPaymentUri(params: {
  upiId?: string;
  payeeName?: string;
  amountPaise: number;
  orderNumber: string;
}): string {
  const pa = (params.upiId || OFFICIAL_UPI_ID).trim();
  const pn = (params.payeeName || OFFICIAL_UPI_PAYEE).trim();
  const am = (Math.max(0, Math.round(params.amountPaise)) / 100).toFixed(2);
  const tn = `FIXBYTE Order ${params.orderNumber}`.slice(0, 50);
  const query = new URLSearchParams({
    pa,
    pn,
    am,
    cu: 'INR',
    tn,
  });
  return `upi://pay?${query.toString()}`;
}

export function normalizeUtr(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

export function validateUtrReference(raw: string): { valid: boolean; normalized: string; reason: string } {
  const normalized = normalizeUtr(raw);
  if (normalized.length < 8 || normalized.length > 35) {
    return {
      valid: false,
      normalized,
      reason: 'Please enter a valid UTR / UPI transaction reference (8–35 alphanumeric characters).',
    };
  }
  if (/^(.)\1+$/.test(normalized)) {
    return { valid: false, normalized, reason: 'Invalid repetitive transaction reference.' };
  }
  return { valid: true, normalized, reason: 'Valid' };
}

export function maskSecret(value: string | null | undefined, visibleTail = 4): string {
  if (!value) return 'Not configured';
  const trimmed = value.trim();
  if (!trimmed) return 'Not configured';
  if (trimmed.length <= visibleTail) return '••••';
  return `••••••••${trimmed.slice(-visibleTail)}`;
}

export function safeExternalHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function computeOrderPaymentSummary(params: {
  totalAmountPaise: number;
  collectedPaise: number;
  refundedPaise: number;
}): {
  netPaidPaise: number;
  remainingBalancePaise: number;
  paymentStatus: 'PENDING_PAYMENT' | 'PARTIALLY_PAID' | 'VERIFIED' | 'REFUNDED';
} {
  const total = Math.max(0, Math.round(params.totalAmountPaise));
  const collected = Math.max(0, Math.round(params.collectedPaise));
  const refunded = Math.max(0, Math.round(params.refundedPaise));
  const netPaidPaise = Math.max(0, collected - refunded);
  const remainingBalancePaise = Math.max(0, total - netPaidPaise);

  if (collected > 0 && refunded >= collected) {
    return { netPaidPaise: 0, remainingBalancePaise: total, paymentStatus: 'REFUNDED' };
  }
  if (remainingBalancePaise === 0 && total > 0) {
    return { netPaidPaise, remainingBalancePaise: 0, paymentStatus: 'VERIFIED' };
  }
  if (netPaidPaise > 0) {
    return { netPaidPaise, remainingBalancePaise, paymentStatus: 'PARTIALLY_PAID' };
  }
  return { netPaidPaise: 0, remainingBalancePaise: total, paymentStatus: 'PENDING_PAYMENT' };
}

export function canEnableLiveRazorpayMode(params: {
  keyId: string;
  keySecretConfigured: boolean;
  webhookSecretConfigured: boolean;
}): { allowed: boolean; reason: string } {
  if (!params.keyId.startsWith('rzp_live_')) {
    return {
      allowed: false,
      reason: 'Live Mode requires a valid Razorpay Live Key ID starting with rzp_live_.',
    };
  }
  if (!params.keySecretConfigured) {
    return { allowed: false, reason: 'Razorpay Key Secret must be saved before enabling Live Mode.' };
  }
  if (!params.webhookSecretConfigured) {
    return { allowed: false, reason: 'Razorpay Webhook Secret must be saved before enabling Live Mode.' };
  }
  return { allowed: true, reason: 'Ready for Live Mode' };
}
