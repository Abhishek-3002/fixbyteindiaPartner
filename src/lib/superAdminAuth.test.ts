import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateSuperAdminAccess,
  canActorModifyRole,
  calculateCouponDiscountPaise,
  calculateQuotationTotals,
} from './businessLogic.ts';

const FOUNDER_ID = '9f4ee6c7-9461-4f6a-9f79-633473062e78';
const FOUNDER_EMAIL = 'hiddenvirus3002@gmail.com';
const FOUNDER_UID = 'google-uid-founder-123';

function validFounderInput() {
  return {
    sessionActive: true,
    userId: FOUNDER_ID,
    email: FOUNDER_EMAIL,
    roleCode: 'SUPER_ADMIN',
    status: 'ACTIVE',
    authMethod: 'GOOGLE',
    mfaEnabled: true,
    mfaVerifiedInSession: true,
    founderProfileId: FOUNDER_ID,
    founderEmail: FOUNDER_EMAIL,
    founderGoogleUid: FOUNDER_UID,
    userGoogleUid: FOUNDER_UID,
    requireGoogleOAuth: true,
    requireMfa: true,
  };
}

test('Super Admin: allows authorized Founder with verified Google OAuth, matching UUID/UID, and MFA', () => {
  const res = evaluateSuperAdminAccess(validFounderInput());
  assert.equal(res.allowed, true);
  assert.equal(res.code, 'OK');
});

test('Super Admin: rejects unauthenticated session', () => {
  const res = evaluateSuperAdminAccess({ ...validFounderInput(), sessionActive: false });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'UNAUTHENTICATED');
});

test('Super Admin: rejects inactive or suspended Founder record', () => {
  const res = evaluateSuperAdminAccess({ ...validFounderInput(), status: 'SUSPENDED' });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'INACTIVE_ACCOUNT');
});

test('Super Admin: rejects normal Admin even with Google OAuth and MFA', () => {
  const res = evaluateSuperAdminAccess({ ...validFounderInput(), roleCode: 'ADMIN' });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'NOT_SUPER_ADMIN');
});

test('Super Admin: rejects mismatched immutable Founder UUID', () => {
  const res = evaluateSuperAdminAccess({
    ...validFounderInput(),
    userId: '11111111-2222-3333-4444-555555555555',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'FOUNDER_UUID_MISMATCH');
});

test('Super Admin: rejects unauthorized Gmail account', () => {
  const res = evaluateSuperAdminAccess({
    ...validFounderInput(),
    email: 'attacker@gmail.com',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'FOUNDER_EMAIL_MISMATCH');
});

test('Super Admin: rejects password login session when Google OAuth is required', () => {
  const res = evaluateSuperAdminAccess({
    ...validFounderInput(),
    authMethod: 'PASSWORD',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'GOOGLE_AUTH_REQUIRED');
});

test('Super Admin: rejects mismatched Google UID even when email matches', () => {
  const res = evaluateSuperAdminAccess({
    ...validFounderInput(),
    userGoogleUid: 'impostor-uid-999',
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'GOOGLE_UID_MISMATCH');
});

test('Super Admin: requires MFA enrollment before unlocking Control Center', () => {
  const res = evaluateSuperAdminAccess({
    ...validFounderInput(),
    mfaEnabled: false,
    mfaVerifiedInSession: false,
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'MFA_ENROLL_REQUIRED');
});

test('Super Admin: requires MFA verification for current session', () => {
  const res = evaluateSuperAdminAccess({
    ...validFounderInput(),
    mfaEnabled: true,
    mfaVerifiedInSession: false,
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'MFA_REQUIRED');
});

test('RBAC: blocks users from changing their own role', () => {
  const res = canActorModifyRole({
    actorId: 'staff-1',
    actorRole: 'ADMIN',
    targetId: 'staff-1',
    targetCurrentRole: 'ADMIN',
    requestedRole: 'SUPER_ADMIN',
  });
  assert.equal(res.allowed, false);
});

test('RBAC: blocks Admin from promoting anyone to SUPER_ADMIN', () => {
  const res = canActorModifyRole({
    actorId: 'admin-1',
    actorRole: 'ADMIN',
    targetId: 'staff-2',
    targetCurrentRole: 'SALES_MANAGER',
    requestedRole: 'SUPER_ADMIN',
  });
  assert.equal(res.allowed, false);
});

test('RBAC: blocks Admin from granting ADMIN role to another user', () => {
  const res = canActorModifyRole({
    actorId: 'admin-1',
    actorRole: 'ADMIN',
    targetId: 'staff-2',
    targetCurrentRole: 'SALES_MANAGER',
    requestedRole: 'ADMIN',
  });
  assert.equal(res.allowed, false);
});

test('RBAC: allows Super Admin to grant ADMIN role', () => {
  const res = canActorModifyRole({
    actorId: FOUNDER_ID,
    actorRole: 'SUPER_ADMIN',
    targetId: 'staff-2',
    targetCurrentRole: 'SALES_MANAGER',
    requestedRole: 'ADMIN',
  });
  assert.equal(res.allowed, true);
});

test('Marketing: coupon discount caps percentage discounts and enforces min order', () => {
  // Below minimum order -> 0
  assert.equal(
    calculateCouponDiscountPaise({
      orderSubtotalPaise: 500000,
      discountType: 'PERCENT',
      discountValue: 10,
      maxDiscountPaise: 200000,
      minOrderPaise: 1000000,
    }),
    0,
  );
  // Percentage capped at maxDiscountPaise (₹2,000)
  assert.equal(
    calculateCouponDiscountPaise({
      orderSubtotalPaise: 3000000,
      discountType: 'PERCENT',
      discountValue: 10,
      maxDiscountPaise: 200000,
      minOrderPaise: 1000000,
    }),
    200000,
  );
  // Flat discount cannot exceed subtotal
  assert.equal(
    calculateCouponDiscountPaise({
      orderSubtotalPaise: 100000,
      discountType: 'FLAT',
      discountValue: 250000,
      maxDiscountPaise: 0,
      minOrderPaise: 0,
    }),
    100000,
  );
});

test('Pricing snapshot math excludes GST and third-party expenses from commission base', () => {
  const quote = calculateQuotationTotals({
    unitPricePaise: 2500000, // ₹25,000
    discountPaise: 500000, // ₹5,000 discount -> ₹20,000 eligible
    thirdPartyExpensesPaise: 300000, // ₹3,000 hosting/domain pass-through
    gstPercent: 18,
    commissionPercent: 15,
  });
  assert.equal(quote.eligibleServiceAmountPaise, 2000000);
  assert.equal(quote.gstAmountPaise, 360000);
  assert.equal(quote.totalPayablePaise, 2660000);
  assert.equal(quote.projectedCommissionPaise, 300000);
});
