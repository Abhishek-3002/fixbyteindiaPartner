/**
 * Pure, deterministic business logic for FIXBYTE INDIA Enterprise OS.
 * Uses integer paise for ALL monetary math — zero floating-point drift.
 */

export const COMPANY_INFO = {
  name: 'FIXBYTE INDIA',
  tagline: 'Enterprise Digital Services & Technology Partner',
  whatsapp: '7357204736',
  secondaryContact: '8000540156',
  email: 'fixbytesupports@gmail.com',
  country: 'India',
} as const;

export const ROLE_CODES = [
  'SUPER_ADMIN',
  'ADMIN',
  'SALES_MANAGER',
  'FINANCE_MANAGER',
  'FINANCE_EXECUTIVE',
  'OPERATIONS_MANAGER',
  'PROJECT_MANAGER',
  'HR_MANAGER',
  'SALES_EXECUTIVE',
  'SALES_PARTNER',
  'SUPPORT_EXECUTIVE',
  'DEVELOPER',
  'DESIGNER',
  'FIELD_SALES_EXECUTIVE',
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

export const ROLE_LABELS: Record<RoleCode, string> = {
  SUPER_ADMIN: 'Super Admin / Founder',
  ADMIN: 'Admin',
  SALES_MANAGER: 'Sales Manager',
  FINANCE_MANAGER: 'Finance Manager',
  FINANCE_EXECUTIVE: 'Finance Executive',
  OPERATIONS_MANAGER: 'Operations Manager',
  PROJECT_MANAGER: 'Project Manager',
  HR_MANAGER: 'HR Manager',
  SALES_EXECUTIVE: 'Sales Executive',
  SALES_PARTNER: 'Sales Partner',
  SUPPORT_EXECUTIVE: 'Support Executive',
  DEVELOPER: 'Developer',
  DESIGNER: 'Designer',
  FIELD_SALES_EXECUTIVE: 'Field Sales Executive',
};

export const ROLE_DASHBOARD_ROUTES: Record<RoleCode, string> = {
  SUPER_ADMIN: '/super-admin/dashboard',
  ADMIN: '/admin/dashboard',
  SALES_MANAGER: '/manager/dashboard',
  FINANCE_MANAGER: '/manager/finance',
  FINANCE_EXECUTIVE: '/manager/finance',
  OPERATIONS_MANAGER: '/manager/operations',
  PROJECT_MANAGER: '/manager/operations',
  HR_MANAGER: '/manager/hr',
  SALES_EXECUTIVE: '/staff/dashboard',
  SALES_PARTNER: '/staff/dashboard',
  SUPPORT_EXECUTIVE: '/staff/support',
  DEVELOPER: '/developer/dashboard',
  DESIGNER: '/developer/dashboard',
  FIELD_SALES_EXECUTIVE: '/staff/dashboard',
};

export function getDashboardRouteForRole(role: string): string {
  if (role in ROLE_DASHBOARD_ROUTES) {
    return ROLE_DASHBOARD_ROUTES[role as RoleCode];
  }
  return '/staff/dashboard';
}

export const PERMISSION_CATALOG = [
  { code: 'dashboard.admin', module: 'Dashboard', name: 'View Executive Dashboard' },
  { code: 'staff.view', module: 'HR', name: 'View Staff Directory' },
  { code: 'staff.manage', module: 'HR', name: 'Approve / Edit / Suspend Staff' },
  { code: 'staff.invite', module: 'HR', name: 'Invite Staff & Admins' },
  { code: 'attendance.manage', module: 'HR', name: 'Manage Employee Attendance & Leave' },
  { code: 'roles.manage', module: 'Security', name: 'Manage Roles & Permissions' },
  { code: 'security.view', module: 'Security', name: 'View Audit Logs, Sessions & Login History' },
  { code: 'security.revoke_sessions', module: 'Security', name: 'Revoke User Sessions' },
  { code: 'leads.view_all', module: 'CRM', name: 'View All Company Leads' },
  { code: 'leads.view_team', module: 'CRM', name: 'View Team Leads' },
  { code: 'leads.create', module: 'CRM', name: 'Create & Manage Own Leads' },
  { code: 'leads.reassign', module: 'CRM', name: 'Assign / Reassign Leads' },
  { code: 'customers.view_all', module: 'CRM', name: 'View All Customers' },
  { code: 'services.manage', module: 'Services', name: 'Create / Edit Services & Official Pricing' },
  { code: 'quotations.request', module: 'Sales', name: 'Request Quotations' },
  { code: 'quotations.approve', module: 'Sales', name: 'Approve Official Quotations' },
  { code: 'finance.view', module: 'Finance', name: 'View Payments, Invoices & P&L' },
  { code: 'finance.verify_payment', module: 'Finance', name: 'Verify Customer Payments & Create Orders' },
  { code: 'finance.manage_expenses', module: 'Finance', name: 'Record Expenses & Refunds' },
  { code: 'payment.verify', module: 'Payments', name: 'Verify Manual UPI & UTR Claims' },
  { code: 'payment.refund', module: 'Payments', name: 'Process Customer Refunds' },
  { code: 'payment.links', module: 'Payments', name: 'Create & Send Razorpay Payment Links' },
  { code: 'payment.settings', module: 'Payments', name: 'Manage Payment Gateway & Secret Settings (Super Admin)' },
  { code: 'website.sync', module: 'Integrations', name: 'View Website Sync & Webhook Logs' },
  { code: 'commissions.view_all', module: 'Commissions', name: 'View All Staff Commissions' },
  { code: 'commissions.approve', module: 'Commissions', name: 'Approve & Pay Commissions' },
  { code: 'projects.view_all', module: 'Projects', name: 'View All Projects' },
  { code: 'projects.manage', module: 'Projects', name: 'Assign Developers & Manage Projects' },
  { code: 'projects.work', module: 'Projects', name: 'Update Assigned Projects & Tasks' },
  { code: 'support.view_all', module: 'Support', name: 'View & Resolve Support Tickets' },
  { code: 'comms.whatsapp', module: 'Communication', name: 'Manage Payment-Only WhatsApp Templates & Logs' },
  { code: 'comms.announce', module: 'Communication', name: 'Publish Announcements' },
  { code: 'rules.manage', module: 'Governance', name: 'Edit Company Rules & Versions' },
  { code: 'reports.export', module: 'Reports', name: 'Export Authorized CSV Reports' },
] as const;

export type PermissionCode = (typeof PERMISSION_CATALOG)[number]['code'];

const ALL_PERMISSIONS: PermissionCode[] = PERMISSION_CATALOG.map((p) => p.code);

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleCode, PermissionCode[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  ADMIN: [
    'dashboard.admin',
    'staff.view',
    'staff.manage',
    'staff.invite',
    'attendance.manage',
    'security.view',
    'leads.view_all',
    'leads.create',
    'leads.reassign',
    'customers.view_all',
    'services.manage',
    'quotations.request',
    'quotations.approve',
    'finance.view',
    'finance.verify_payment',
    'finance.manage_expenses',
    'payment.links',
    'commissions.view_all',
    'commissions.approve',
    'projects.view_all',
    'projects.manage',
    'support.view_all',
    'comms.whatsapp',
    'comms.announce',
    'rules.manage',
    'reports.export',
  ],
  SALES_MANAGER: [
    'staff.view',
    'leads.view_all',
    'leads.view_team',
    'leads.create',
    'leads.reassign',
    'customers.view_all',
    'quotations.request',
    'quotations.approve',
    'commissions.view_all',
    'support.view_all',
    'reports.export',
  ],
  FINANCE_MANAGER: [
    'finance.view',
    'finance.verify_payment',
    'finance.manage_expenses',
    'payment.links',
    'commissions.view_all',
    'commissions.approve',
    'quotations.approve',
    'customers.view_all',
    'reports.export',
  ],
  FINANCE_EXECUTIVE: [
    'finance.view',
    'finance.manage_expenses',
    'commissions.view_all',
    'reports.export',
  ],
  OPERATIONS_MANAGER: [
    'staff.view',
    'projects.view_all',
    'projects.manage',
    'projects.work',
    'support.view_all',
    'customers.view_all',
    'reports.export',
  ],
  PROJECT_MANAGER: [
    'staff.view',
    'projects.view_all',
    'projects.manage',
    'projects.work',
    'support.view_all',
    'reports.export',
  ],
  HR_MANAGER: [
    'staff.view',
    'staff.manage',
    'staff.invite',
    'attendance.manage',
    'rules.manage',
    'comms.announce',
    'support.view_all',
    'reports.export',
  ],
  SALES_EXECUTIVE: ['leads.create', 'quotations.request', 'reports.export'],
  SALES_PARTNER: ['leads.create', 'quotations.request'],
  FIELD_SALES_EXECUTIVE: ['leads.create', 'quotations.request'],
  SUPPORT_EXECUTIVE: ['support.view_all', 'customers.view_all'],
  DEVELOPER: ['projects.work'],
  DESIGNER: ['projects.work'],
};

export function hasPermission(
  roleCode: string,
  permission: PermissionCode,
  userOverrides: Array<{ permissionCode: string; granted: boolean }> = [],
): boolean {
  if (roleCode === 'SUPER_ADMIN') return true;
  // Critical governance rule: ONLY Super Admin may manage permissions or secret payment settings
  if (permission === 'roles.manage' || permission === 'payment.settings') return false;
  const override = userOverrides.find((u) => u.permissionCode === permission);
  if (override) return override.granted;
  const rolePerms = DEFAULT_ROLE_PERMISSIONS[roleCode as RoleCode] ?? [];
  return rolePerms.includes(permission);
}

export function isPrivilegedRole(roleCode: string): boolean {
  return roleCode === 'SUPER_ADMIN' || roleCode === 'ADMIN';
}

export function canAccessFinancials(
  roleCode: string,
  overrides: Array<{ permissionCode: string; granted: boolean }> = [],
): boolean {
  return hasPermission(roleCode, 'finance.view', overrides);
}

export function canReassignLeads(
  roleCode: string,
  overrides: Array<{ permissionCode: string; granted: boolean }> = [],
): boolean {
  return hasPermission(roleCode, 'leads.reassign', overrides);
}

// ==================== INTEGER PAISE MONEY MATH ====================

export function rupeesToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? Number(rupees.replace(/,/g, '').trim()) : rupees;
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatINR(paise: number, options: { showPaise?: boolean } = {}): string {
  const negative = paise < 0;
  const absPaise = Math.abs(Math.round(paise));
  const rupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;
  const formatted = rupees.toLocaleString('en-IN');
  const suffix =
    options.showPaise || remPaise > 0 ? `.${String(remPaise).padStart(2, '0')}` : '';
  return `${negative ? '-' : ''}₹${formatted}${suffix}`;
}

export interface QuotationCalculationInput {
  unitPricePaise: number;
  discountPaise: number;
  thirdPartyExpensesPaise: number;
  gstPercent: number;
  commissionPercent: number;
}

export interface QuotationCalculationResult {
  subtotalPaise: number; // unitPrice - discount (clamped >= 0)
  eligibleServiceAmountPaise: number; // subtotal excluding third-party expenses
  gstAmountPaise: number; // GST applied on subtotal (integer rounded)
  totalPayablePaise: number; // subtotal + gst + third-party expenses
  projectedCommissionPaise: number; // commission on eligible service amount only
}

export function calculateQuotationTotals(
  input: QuotationCalculationInput,
): QuotationCalculationResult {
  const unitPrice = Math.max(0, Math.round(input.unitPricePaise));
  const discount = Math.min(unitPrice, Math.max(0, Math.round(input.discountPaise)));
  const thirdParty = Math.max(0, Math.round(input.thirdPartyExpensesPaise));
  const gstPct = Math.max(0, Math.min(100, Math.round(input.gstPercent)));
  const commPct = Math.max(0, Math.min(100, Math.round(input.commissionPercent)));

  const subtotalPaise = unitPrice - discount;
  const gstAmountPaise = Math.round((subtotalPaise * gstPct) / 100);
  const totalPayablePaise = subtotalPaise + gstAmountPaise + thirdParty;
  const projectedCommissionPaise = Math.round((subtotalPaise * commPct) / 100);

  return {
    subtotalPaise,
    eligibleServiceAmountPaise: subtotalPaise,
    gstAmountPaise,
    totalPayablePaise,
    projectedCommissionPaise,
  };
}

/**
 * Given a verified payment on an order, calculates the eligible service portion
 * excluding GST and separately billed third-party expenses, and returns the exact
 * commission amount in integer paise.
 */
export function calculateEligibleCommissionFromPayment(params: {
  paymentAmountPaise: number;
  orderTotalAmountPaise: number;
  orderEligibleServiceAmountPaise: number;
  commissionPercentSnapshot: number;
}): { eligiblePortionPaise: number; commissionAmountPaise: number } {
  const payment = Math.max(0, Math.round(params.paymentAmountPaise));
  const total = Math.max(1, Math.round(params.orderTotalAmountPaise));
  const eligibleTotal = Math.max(0, Math.round(params.orderEligibleServiceAmountPaise));
  const rate = Math.max(0, Math.min(100, Math.round(params.commissionPercentSnapshot)));

  // Proportional service-only portion of this payment (excludes GST and third-party expenses)
  const rawEligiblePortion = Math.round((payment * eligibleTotal) / total);
  const eligiblePortionPaise = Math.min(eligibleTotal, rawEligiblePortion);
  const commissionAmountPaise = Math.round((eligiblePortionPaise * rate) / 100);

  return { eligiblePortionPaise, commissionAmountPaise };
}

export function calculateRefundReversalPaise(params: {
  refundAmountPaise: number;
  paymentAmountPaise: number;
  commissionAmountPaise: number;
  alreadyReversedPaise: number;
}): number {
  const refund = Math.max(0, Math.round(params.refundAmountPaise));
  const payment = Math.max(1, Math.round(params.paymentAmountPaise));
  const comm = Math.max(0, Math.round(params.commissionAmountPaise));
  const alreadyReversed = Math.max(0, Math.round(params.alreadyReversedPaise));
  const remaining = Math.max(0, comm - alreadyReversed);

  const proportional = Math.round((comm * refund) / payment);
  return Math.min(remaining, proportional);
}

export const COMMISSION_TRANSITIONS: Record<string, string[]> = {
  PENDING: ['APPROVED', 'REVERSED'],
  APPROVED: ['PAYABLE', 'REVERSED'],
  PAYABLE: ['PAID', 'REVERSED'],
  PAID: ['REVERSED'],
  REVERSED: [],
};

export function canTransitionCommission(fromStatus: string, toStatus: string): boolean {
  const allowed = COMMISSION_TRANSITIONS[fromStatus] ?? [];
  return allowed.includes(toStatus);
}

// ==================== CONSTANTS & HELPERS ====================

export const LEAD_SOURCES = [
  'Google',
  'Instagram',
  'Facebook',
  'WhatsApp',
  'Justdial',
  'IndiaMART',
  'LinkedIn',
  'Referral',
  'Website',
  'Direct Visit',
  'Other',
] as const;

export const LEAD_STAGES = [
  'New',
  'Contacted',
  'Interested',
  'Demo Scheduled',
  'Quotation Requested',
  'Quotation Sent',
  'Negotiation',
  'Payment Pending',
  'Won',
  'Lost',
] as const;

export const PROJECT_STATUSES = [
  'New',
  'Planning',
  'In Progress',
  'Review',
  'Revision',
  'Completed',
  'Delivered',
  'On Hold',
] as const;

export const TICKET_STATUSES = [
  'Open',
  'Assigned',
  'In Progress',
  'Waiting',
  'Resolved',
  'Closed',
] as const;

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Other',
] as const;

export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

export function findDuplicateLeads(
  existing: Array<{ id: string; leadCode: string; customerName: string; phone: string; email?: string | null }>,
  candidate: { phone: string; email?: string | null },
): Array<{ id: string; leadCode: string; customerName: string; matchedBy: 'phone' | 'email' }> {
  const normPhone = normalizePhone(candidate.phone);
  const normEmail = candidate.email?.trim().toLowerCase() ?? '';
  const matches: Array<{ id: string; leadCode: string; customerName: string; matchedBy: 'phone' | 'email' }> = [];
  for (const lead of existing) {
    if (normPhone.length >= 10 && normalizePhone(lead.phone) === normPhone) {
      matches.push({
        id: lead.id,
        leadCode: lead.leadCode,
        customerName: lead.customerName,
        matchedBy: 'phone',
      });
    } else if (normEmail && lead.email && lead.email.trim().toLowerCase() === normEmail) {
      matches.push({
        id: lead.id,
        leadCode: lead.leadCode,
        customerName: lead.customerName,
        matchedBy: 'email',
      });
    }
  }
  return matches;
}

export function validatePasswordStrength(password: string): { valid: boolean; message: string } {
  if (password.length < 10) {
    return { valid: false, message: 'Password must be at least 10 characters long.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: 'Password must include at least one uppercase letter.' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, message: 'Password must include at least one lowercase letter.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, message: 'Password must include at least one number.' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, message: 'Password must include at least one special character.' };
  }
  return { valid: true, message: 'Strong password' };
}

export function formatCode(prefix: string, seq: number, width = 4): string {
  return `${prefix}-${String(Math.max(1, Math.floor(seq))).padStart(width, '0')}`;
}

export function safeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Neutralize CSV formula injection (Excel / Sheets)
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function toCsvString(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(safeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(safeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function buildWhatsAppLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`;
}

// ==================== EXCLUSIVE SUPER ADMIN AUTHORIZATION ====================

export interface SuperAdminAuthCheckInput {
  sessionActive: boolean;
  userId: string;
  email: string;
  roleCode: string;
  status: string;
  authMethod: string;
  mfaEnabled: boolean;
  mfaVerifiedInSession: boolean;
  founderProfileId: string;
  founderEmail: string;
  founderGoogleUid: string | null;
  userGoogleUid: string | null;
  requireGoogleOAuth: boolean;
  requireMfa: boolean;
}

export interface SuperAdminAuthCheckResult {
  allowed: boolean;
  code:
    | 'OK'
    | 'UNAUTHENTICATED'
    | 'NOT_SUPER_ADMIN'
    | 'INACTIVE_ACCOUNT'
    | 'FOUNDER_UUID_MISMATCH'
    | 'FOUNDER_EMAIL_MISMATCH'
    | 'GOOGLE_AUTH_REQUIRED'
    | 'GOOGLE_UID_MISMATCH'
    | 'MFA_ENROLL_REQUIRED'
    | 'MFA_REQUIRED';
  reason: string;
}

export function evaluateSuperAdminAccess(input: SuperAdminAuthCheckInput): SuperAdminAuthCheckResult {
  if (!input.sessionActive) {
    return { allowed: false, code: 'UNAUTHENTICATED', reason: 'Authentication required.' };
  }
  if (input.status !== 'ACTIVE') {
    return { allowed: false, code: 'INACTIVE_ACCOUNT', reason: 'Account is not active.' };
  }
  if (input.roleCode !== 'SUPER_ADMIN') {
    return { allowed: false, code: 'NOT_SUPER_ADMIN', reason: 'Super Admin role required.' };
  }
  if (input.userId !== input.founderProfileId) {
    return {
      allowed: false,
      code: 'FOUNDER_UUID_MISMATCH',
      reason: 'User UUID does not match the immutable Founder authority record.',
    };
  }
  if (input.email.trim().toLowerCase() !== input.founderEmail.trim().toLowerCase()) {
    return {
      allowed: false,
      code: 'FOUNDER_EMAIL_MISMATCH',
      reason: 'Email does not match the authorized Founder Google account.',
    };
  }
  if (input.requireGoogleOAuth && input.authMethod !== 'GOOGLE') {
    return {
      allowed: false,
      code: 'GOOGLE_AUTH_REQUIRED',
      reason: 'Super Admin Control Center requires verified Google OAuth authentication.',
    };
  }
  if (input.founderGoogleUid && input.userGoogleUid !== input.founderGoogleUid) {
    return {
      allowed: false,
      code: 'GOOGLE_UID_MISMATCH',
      reason: 'Google identity UID does not match the bound Founder account.',
    };
  }
  if (input.requireMfa && !input.mfaEnabled) {
    return {
      allowed: false,
      code: 'MFA_ENROLL_REQUIRED',
      reason: 'Multi-factor authentication enrollment is mandatory for Super Admin.',
    };
  }
  if (input.requireMfa && !input.mfaVerifiedInSession) {
    return {
      allowed: false,
      code: 'MFA_REQUIRED',
      reason: 'Multi-factor authentication verification required for this session.',
    };
  }
  return { allowed: true, code: 'OK', reason: 'Authorized' };
}

export function canActorModifyRole(params: {
  actorId: string;
  actorRole: string;
  targetId: string;
  targetCurrentRole: string;
  requestedRole: string;
}): { allowed: boolean; reason: string } {
  if (params.actorId === params.targetId && params.requestedRole !== params.targetCurrentRole) {
    return { allowed: false, reason: 'Users cannot change their own role.' };
  }
  if (params.targetCurrentRole === 'SUPER_ADMIN' && params.actorRole !== 'SUPER_ADMIN') {
    return { allowed: false, reason: 'Only the Super Admin can modify a Super Admin record.' };
  }
  if (params.requestedRole === 'SUPER_ADMIN' && params.targetCurrentRole !== 'SUPER_ADMIN') {
    return { allowed: false, reason: 'Super Admin role cannot be assigned or promoted.' };
  }
  if (params.requestedRole === 'ADMIN' && params.actorRole !== 'SUPER_ADMIN') {
    return { allowed: false, reason: 'Only the existing Super Admin can grant the Admin role.' };
  }
  return { allowed: true, reason: 'Allowed' };
}

export function calculateCouponDiscountPaise(params: {
  orderSubtotalPaise: number;
  discountType: 'PERCENT' | 'FLAT';
  discountValue: number;
  maxDiscountPaise: number;
  minOrderPaise: number;
}): number {
  const subtotal = Math.max(0, Math.round(params.orderSubtotalPaise));
  if (subtotal < Math.max(0, Math.round(params.minOrderPaise))) return 0;
  let discount =
    params.discountType === 'FLAT'
      ? Math.max(0, Math.round(params.discountValue))
      : Math.round((subtotal * Math.max(0, Math.min(100, params.discountValue))) / 100);
  if (params.maxDiscountPaise > 0) {
    discount = Math.min(discount, Math.round(params.maxDiscountPaise));
  }
  return Math.min(subtotal, discount);
}

