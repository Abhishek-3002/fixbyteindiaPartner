import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  ALLOWED_PAYMENT_WHATSAPP_TYPES,
  buildUpiPaymentUri,
  canEnableLiveRazorpayMode,
  canTransitionPaymentStatus,
  canVerifyPaymentClaim,
  computeOrderPaymentSummary,
  maskSecret,
  OFFICIAL_UPI_ID,
  safeExternalHttpUrl,
  validatePaymentOnlyWhatsAppMessage,
  validateUtrReference,
} from './paymentLogic';
import {
  decryptSecret,
  encryptSecret,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
  verifyWebsiteWebhookSignature,
} from '../server/paymentCrypto';
import { hasPermission } from './businessLogic';

test('WhatsApp Payment-Only Policy allows all 8 payment types', () => {
  assert.equal(ALLOWED_PAYMENT_WHATSAPP_TYPES.length, 8);
  for (const type of ALLOWED_PAYMENT_WHATSAPP_TYPES) {
    const res = validatePaymentOnlyWhatsAppMessage({
      messageType: type,
      body: 'FIXBYTE INDIA: Your payment update for order FB-ORD-0001 is ready.',
    });
    assert.equal(res.allowed, true, `Expected ${type} to be allowed`);
  }
});

test('WhatsApp Payment-Only Policy strictly blocks non-payment & marketing messages', () => {
  assert.equal(
    validatePaymentOnlyWhatsAppMessage({
      messageType: 'MARKETING_PROMO',
      body: 'Check out our services!',
    }).allowed,
    false,
  );
  assert.equal(
    validatePaymentOnlyWhatsAppMessage({
      messageType: 'RECRUITMENT',
      body: 'Your interview is scheduled tomorrow.',
    }).allowed,
    false,
  );
  assert.equal(
    validatePaymentOnlyWhatsAppMessage({
      messageType: 'PAYMENT_REMINDER',
      body: 'Grab our festive sale discount offer today!',
    }).allowed,
    false,
  );
  assert.equal(
    validatePaymentOnlyWhatsAppMessage({
      messageType: 'PAYMENT_REQUEST',
      body: 'We are hiring developers across India.',
    }).allowed,
    false,
  );
});

test('Razorpay checkout signature verification accepts valid HMAC and rejects tampered signature', () => {
  const secret = 'rzp_test_secret_123';
  const orderId = 'order_ABC123';
  const paymentId = 'pay_XYZ789';
  const validSig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

  assert.equal(
    verifyRazorpayCheckoutSignature({ razorpayOrderId: orderId, razorpayPaymentId: paymentId, signature: validSig, keySecret: secret }),
    true,
  );
  assert.equal(
    verifyRazorpayCheckoutSignature({ razorpayOrderId: orderId, razorpayPaymentId: paymentId, signature: 'bad_sig', keySecret: secret }),
    false,
  );
  assert.equal(
    verifyRazorpayCheckoutSignature({ razorpayOrderId: 'order_OTHER', razorpayPaymentId: paymentId, signature: validSig, keySecret: secret }),
    false,
  );
});

test('Razorpay webhook signature verification rejects tampered raw body', () => {
  const secret = 'whsec_test_999';
  const body = JSON.stringify({ event: 'payment.captured', id: 'evt_1' });
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');

  assert.equal(verifyRazorpayWebhookSignature({ rawBody: body, signature: sig, webhookSecret: secret }), true);
  assert.equal(verifyRazorpayWebhookSignature({ rawBody: body + ' ', signature: sig, webhookSecret: secret }), false);
});

test('Website HMAC webhook verification enforces signature and replay timestamp window', () => {
  const secret = 'web_sync_secret_abc';
  const rawBody = JSON.stringify({ externalOrderId: 'WEB-101' });
  const nowSec = String(Math.floor(Date.now() / 1000));
  const validSig = crypto.createHmac('sha256', secret).update(`${nowSec}.${rawBody}`).digest('hex');

  assert.equal(
    verifyWebsiteWebhookSignature({ rawBody, timestamp: nowSec, signature: validSig, sharedSecret: secret }).valid,
    true,
  );
  const oldTs = String(Math.floor(Date.now() / 1000) - 900);
  const oldSig = crypto.createHmac('sha256', secret).update(`${oldTs}.${rawBody}`).digest('hex');
  assert.equal(
    verifyWebsiteWebhookSignature({ rawBody, timestamp: oldTs, signature: oldSig, sharedSecret: secret }).valid,
    false,
  );
});

test('Manual UPI URI uses official UPI ID and exact INR amount', () => {
  const uri = buildUpiPaymentUri({ amountPaise: 149950, orderNumber: 'FB-ORD-0042' });
  assert.ok(uri.startsWith('upi://pay?'));
  assert.ok(uri.includes(encodeURIComponent(OFFICIAL_UPI_ID)));
  assert.ok(uri.includes('am=1499.50'));
  assert.ok(uri.includes('cu=INR'));
});

test('UTR validation normalizes and rejects invalid/repetitive references', () => {
  const ok = validateUtrReference(' 4123-4567-8901 ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, '4123-4567-8901');
  assert.equal(validateUtrReference('111111111111').valid, false);
  assert.equal(validateUtrReference('1234').valid, false);
});

test('Self-approval of payment claims is strictly blocked', () => {
  assert.equal(canVerifyPaymentClaim({ actorId: 'u1', recordedById: 'u1' }).allowed, false);
  assert.equal(canVerifyPaymentClaim({ actorId: 'u2', recordedById: 'u1' }).allowed, true);
  assert.equal(canVerifyPaymentClaim({ actorId: 'u2', recordedById: null }).allowed, true);
});

test('Payment status transition rules enforce Manual UPI workflow', () => {
  assert.equal(canTransitionPaymentStatus('SUBMITTED', 'UNDER_VERIFICATION'), true);
  assert.equal(canTransitionPaymentStatus('SUBMITTED', 'VERIFIED'), true);
  assert.equal(canTransitionPaymentStatus('REJECTED', 'VERIFIED'), false);
  assert.equal(canTransitionPaymentStatus('VERIFIED', 'REFUNDED'), true);
});

test('Order payment summary computes exact balance and status in integer paise', () => {
  assert.deepEqual(computeOrderPaymentSummary({ totalAmountPaise: 100000, collectedPaise: 0, refundedPaise: 0 }), {
    netPaidPaise: 0,
    remainingBalancePaise: 100000,
    paymentStatus: 'PENDING_PAYMENT',
  });
  assert.deepEqual(computeOrderPaymentSummary({ totalAmountPaise: 100000, collectedPaise: 50000, refundedPaise: 0 }), {
    netPaidPaise: 50000,
    remainingBalancePaise: 50000,
    paymentStatus: 'PARTIALLY_PAID',
  });
  assert.deepEqual(computeOrderPaymentSummary({ totalAmountPaise: 100000, collectedPaise: 100000, refundedPaise: 0 }), {
    netPaidPaise: 100000,
    remainingBalancePaise: 0,
    paymentStatus: 'VERIFIED',
  });
  assert.deepEqual(computeOrderPaymentSummary({ totalAmountPaise: 100000, collectedPaise: 100000, refundedPaise: 100000 }), {
    netPaidPaise: 0,
    remainingBalancePaise: 100000,
    paymentStatus: 'REFUNDED',
  });
});

test('AES-256-GCM secret encryption roundtrips and masks secrets safely', () => {
  const enc = encryptSecret('rzp_live_secret_value_9876');
  assert.notEqual(enc.ciphertext, 'rzp_live_secret_value_9876');
  assert.equal(enc.last4, '9876');
  assert.equal(decryptSecret(enc), 'rzp_live_secret_value_9876');
  assert.equal(maskSecret('rzp_live_secret_value_9876'), '••••••••9876');
  assert.equal(maskSecret(''), 'Not configured');
});

test('Live Razorpay Mode guard blocks enabling Live Mode without verified live credentials', () => {
  assert.equal(
    canEnableLiveRazorpayMode({ keyId: 'rzp_test_123', keySecretConfigured: true, webhookSecretConfigured: true }).allowed,
    false,
  );
  assert.equal(
    canEnableLiveRazorpayMode({ keyId: 'rzp_live_123', keySecretConfigured: false, webhookSecretConfigured: true }).allowed,
    false,
  );
  assert.equal(
    canEnableLiveRazorpayMode({ keyId: 'rzp_live_123', keySecretConfigured: true, webhookSecretConfigured: true }).allowed,
    true,
  );
});

test('Admin cannot hold roles.manage, payment.settings, payment.verify, or payment.refund by default', () => {
  assert.equal(hasPermission('ADMIN', 'roles.manage'), false);
  assert.equal(hasPermission('ADMIN', 'payment.settings'), false);
  assert.equal(hasPermission('ADMIN', 'payment.verify'), false);
  assert.equal(hasPermission('ADMIN', 'payment.refund'), false);
  // Even an explicit override cannot grant roles.manage or payment.settings to ADMIN
  assert.equal(hasPermission('ADMIN', 'roles.manage', [{ permissionCode: 'roles.manage', granted: true }]), false);
  assert.equal(hasPermission('ADMIN', 'payment.settings', [{ permissionCode: 'payment.settings', granted: true }]), false);
  // Super Admin CAN explicitly grant payment.verify or payment.refund to Admin
  assert.equal(hasPermission('ADMIN', 'payment.verify', [{ permissionCode: 'payment.verify', granted: true }]), true);
  assert.equal(hasPermission('ADMIN', 'payment.refund', [{ permissionCode: 'payment.refund', granted: true }]), true);
  // Super Admin always has full authority
  assert.equal(hasPermission('SUPER_ADMIN', 'payment.settings'), true);
  assert.equal(hasPermission('SUPER_ADMIN', 'roles.manage'), true);
});

test('safeExternalHttpUrl blocks javascript: and data: schemes', () => {
  assert.equal(safeExternalHttpUrl('javascript:alert(1)'), null);
  assert.equal(safeExternalHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safeExternalHttpUrl('https://fixbyteindiahook.vercel.app/receipt/123'), 'https://fixbyteindiahook.vercel.app/receipt/123');
});
