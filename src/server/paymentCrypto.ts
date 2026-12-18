import crypto from 'node:crypto';

/**
 * Server-side cryptographic helpers for:
 * - Razorpay Checkout signature verification (HMAC-SHA256)
 * - Razorpay Webhook signature verification (HMAC-SHA256)
 * - Website Integration webhook signature verification (HMAC-SHA256 + timestamp replay window)
 * - AES-256-GCM encryption/decryption for secrets saved via Super Admin Payment Settings
 */

function safeHexEqual(expectedHex: string, providedHex: string): boolean {
  const a = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  const b = Buffer.from(providedHex.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayCheckoutSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  if (!params.razorpayOrderId || !params.razorpayPaymentId || !params.signature || !params.keySecret) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', params.keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');
  return safeHexEqual(expected, params.signature);
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: string | Buffer;
  signature: string;
  webhookSecret: string;
}): boolean {
  if (!params.rawBody || !params.signature || !params.webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', params.webhookSecret)
    .update(params.rawBody)
    .digest('hex');
  return safeHexEqual(expected, params.signature);
}

export function verifyWebsiteWebhookSignature(params: {
  rawBody: string | Buffer;
  timestamp: string;
  signature: string;
  sharedSecret: string;
  maxSkewSeconds?: number;
}): { valid: boolean; reason: string } {
  if (!params.sharedSecret) {
    return { valid: false, reason: 'Website webhook secret is not configured on the portal.' };
  }
  if (!params.timestamp || !params.signature) {
    return { valid: false, reason: 'Missing webhook timestamp or signature headers.' };
  }
  const ts = Number(params.timestamp);
  const maxSkew = params.maxSkewSeconds ?? 300;
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > maxSkew) {
    return { valid: false, reason: 'Webhook timestamp expired or invalid.' };
  }
  const payload = Buffer.concat([Buffer.from(`${params.timestamp}.`, 'utf8'), Buffer.isBuffer(params.rawBody) ? params.rawBody : Buffer.from(params.rawBody, 'utf8')]);
  const expected = crypto.createHmac('sha256', params.sharedSecret).update(payload).digest('hex');
  if (!safeHexEqual(expected, params.signature)) {
    return { valid: false, reason: 'Invalid webhook HMAC signature.' };
  }
  return { valid: true, reason: 'Valid' };
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// Ephemeral fallback key only if neither SETTINGS_ENCRYPTION_KEY nor SESSION_SECRET is provided
const FALLBACK_KEY = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const configured =
    process.env['SETTINGS_ENCRYPTION_KEY']?.trim() ||
    process.env['SESSION_SECRET']?.trim();
  if (!configured) return FALLBACK_KEY;
  return crypto.createHash('sha256').update(configured).digest();
}

export function encryptSecret(plaintext: string): {
  ciphertext: string;
  iv: string;
  authTag: string;
  last4: string;
} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    last4: plaintext.trim().slice(-4),
  };
}

export function decryptSecret(record: {
  ciphertext: string;
  iv: string;
  authTag: string;
}): string | null {
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(record.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(record.authTag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(record.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}
