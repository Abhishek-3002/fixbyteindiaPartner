import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rupeesToPaise,
  formatINR,
  calculateQuotationTotals,
  calculateEligibleCommissionFromPayment,
  calculateRefundReversalPaise,
  canTransitionCommission,
  hasPermission,
  getDashboardRouteForRole,
  findDuplicateLeads,
  validatePasswordStrength,
  toCsvString,
  formatCode,
} from './businessLogic';
import { generateTotpSecret, generateTotpCode, verifyTotpCode } from './totp';

test('integer paise conversion and INR formatting avoid floating-point drift', () => {
  assert.equal(rupeesToPaise(1499), 149900);
  assert.equal(rupeesToPaise('5,000.50'), 500050);
  assert.equal(formatINR(149900), '₹1,499');
  assert.equal(formatINR(12345678), '₹1,23,456.78');
});

test('quotation totals exclude GST and third-party expenses from commission base', () => {
  const result = calculateQuotationTotals({
    unitPricePaise: rupeesToPaise(10000),
    discountPaise: rupeesToPaise(1000),
    thirdPartyExpensesPaise: rupeesToPaise(2000),
    gstPercent: 18,
    commissionPercent: 15,
  });
  assert.equal(result.subtotalPaise, 900000);
  assert.equal(result.eligibleServiceAmountPaise, 900000);
  assert.equal(result.gstAmountPaise, 162000);
  assert.equal(result.totalPayablePaise, 1262000);
  assert.equal(result.projectedCommissionPaise, 135000); // 15% of ₹9,000, NOT ₹12,620
});

test('partial payment commission calculates proportionally on service-only amount', () => {
  const calc = calculateEligibleCommissionFromPayment({
    paymentAmountPaise: rupeesToPaise(6310), // exactly half of ₹12,620
    orderTotalAmountPaise: rupeesToPaise(12620),
    orderEligibleServiceAmountPaise: rupeesToPaise(9000),
    commissionPercentSnapshot: 15,
  });
  assert.equal(calc.eligiblePortionPaise, rupeesToPaise(4500));
  assert.equal(calc.commissionAmountPaise, rupeesToPaise(675));
});

test('refund reversal is proportional and capped at remaining commission', () => {
  const rev1 = calculateRefundReversalPaise({
    refundAmountPaise: rupeesToPaise(2000),
    paymentAmountPaise: rupeesToPaise(10000),
    commissionAmountPaise: rupeesToPaise(1500),
    alreadyReversedPaise: 0,
  });
  assert.equal(rev1, rupeesToPaise(300));

  const revCapped = calculateRefundReversalPaise({
    refundAmountPaise: rupeesToPaise(10000),
    paymentAmountPaise: rupeesToPaise(10000),
    commissionAmountPaise: rupeesToPaise(1500),
    alreadyReversedPaise: rupeesToPaise(1400),
  });
  assert.equal(revCapped, rupeesToPaise(100));
});

test('commission state transitions follow strict governance workflow', () => {
  assert.equal(canTransitionCommission('PENDING', 'APPROVED'), true);
  assert.equal(canTransitionCommission('PENDING', 'PAID'), false);
  assert.equal(canTransitionCommission('APPROVED', 'PAYABLE'), true);
  assert.equal(canTransitionCommission('PAYABLE', 'PAID'), true);
  assert.equal(canTransitionCommission('REVERSED', 'APPROVED'), false);
});

test('RBAC permission engine respects role defaults and explicit overrides', () => {
  assert.equal(hasPermission('SUPER_ADMIN', 'roles.manage'), true);
  assert.equal(hasPermission('SALES_PARTNER', 'services.manage'), false);
  assert.equal(hasPermission('SALES_PARTNER', 'commissions.approve'), false);
  assert.equal(hasPermission('DEVELOPER', 'finance.view'), false);
  assert.equal(
    hasPermission('ADMIN', 'finance.verify_payment', [
      { permissionCode: 'finance.verify_payment', granted: false },
    ]),
    false,
  );
  assert.equal(getDashboardRouteForRole('SUPER_ADMIN'), '/super-admin/dashboard');
  assert.equal(getDashboardRouteForRole('DEVELOPER'), '/developer/dashboard');
  assert.equal(getDashboardRouteForRole('SALES_PARTNER'), '/staff/dashboard');
});

test('duplicate lead detection matches normalized phone and email', () => {
  const existing = [
    {
      id: '1',
      leadCode: 'FB-LD-0001',
      customerName: 'Ramesh',
      phone: '+91 98765-43210',
      email: 'ramesh@example.com',
    },
  ];
  assert.equal(findDuplicateLeads(existing, { phone: '9876543210' }).length, 1);
  assert.equal(findDuplicateLeads(existing, { phone: '9999999999', email: 'RAMESH@EXAMPLE.COM' }).length, 1);
  assert.equal(findDuplicateLeads(existing, { phone: '9111111111', email: 'new@example.com' }).length, 0);
});

test('password strength and CSV formula neutralization work properly', () => {
  assert.equal(validatePasswordStrength('weak').valid, false);
  assert.equal(validatePasswordStrength('Fixbyte@2026').valid, true);
  const csv = toCsvString(['Name', 'Note'], [['=SUM(A1)', 'Safe "text"']]);
  assert.equal(csv.includes('"\'=SUM(A1)"'), true);
  assert.equal(formatCode('FB-LD', 7), 'FB-LD-0007');
});

test('RFC 6238 TOTP MFA generates and verifies 6-digit codes', () => {
  const secret = generateTotpSecret();
  const now = 1700000000000;
  const code = generateTotpCode(secret, now);
  assert.equal(/^\d{6}$/.test(code), true);
  assert.equal(verifyTotpCode(secret, code, now), true);
  assert.equal(verifyTotpCode(secret, '000000', now), false);
});
