import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  jsonb,
  bigint,
} from 'drizzle-orm/pg-core';

// ==================== SECURITY, AUTH & RBAC ====================

export const adminSetupStatus = pgTable('admin_setup_status', {
  id: integer('id').primaryKey(), // Always 1 (singleton row enforces atomic single-use setup)
  isCompleted: boolean('is_completed').notNull().default(false),
  completedAt: timestamp('completed_at'),
  completedByUserId: uuid('completed_by_user_id'),
  setupNote: text('setup_note'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(), // SUPER_ADMIN, ADMIN, SALES_MANAGER, etc.
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  isSystem: boolean('is_system').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const permissions = pgTable('permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(), // e.g., leads.create, finance.verify_payment
  module: text('module').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('role_permissions_unique').on(t.roleId, t.permissionId)],
);

export const departments = pgTable('departments', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  headProfileId: uuid('head_profile_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').unique(),
    staffCode: text('staff_code').unique(), // FB-ADM-001, FB-STF-1001
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone'),
    passwordHash: text('password_hash'), // scrypt salt:hash (never plaintext)
    emailVerified: boolean('email_verified').notNull().default(false),
    roleCode: text('role_code').notNull().default('SALES_PARTNER'),
    departmentId: uuid('department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    managerId: uuid('manager_id'),
    workerType: text('worker_type').notNull().default('PARTNER'), // EMPLOYEE | PARTNER
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | PENDING | SUSPENDED | EXITED
    state: text('state'),
    city: text('city'),
    address: text('address'),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    mfaSecret: text('mfa_secret'), // base32 secret for RFC 6238 TOTP
    mfaPendingSecret: text('mfa_pending_secret'),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until'),
    passwordResetTokenHash: text('password_reset_token_hash'),
    passwordResetExpiresAt: timestamp('password_reset_expires_at'),
    lastLoginAt: timestamp('last_login_at'),
    agreementAcceptedVersion: integer('agreement_accepted_version'),
    agreementAcceptedAt: timestamp('agreement_accepted_at'),
    monthlyTargetPaise: bigint('monthly_target_paise', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('profiles_role_idx').on(t.roleCode),
    index('profiles_status_idx').on(t.status),
  ],
);

export const userPermissions = pgTable(
  'user_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    permissionCode: text('permission_code').notNull(),
    granted: boolean('granted').notNull().default(true),
    grantedBy: uuid('granted_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('user_permissions_unique').on(t.userId, t.permissionCode)],
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent').notNull().default('Unknown'),
    ipAddress: text('ip_address').notNull().default('Unknown'),
    rememberMe: boolean('remember_me').notNull().default(false),
    authMethod: text('auth_method').notNull().default('PASSWORD'), // PASSWORD | GOOGLE | SETUP
    deviceLabel: text('device_label'),
    mfaVerified: boolean('mfa_verified').notNull().default(false),
    revoked: boolean('revoked').notNull().default(false),
    revokedAt: timestamp('revoked_at'),
    expiresAt: timestamp('expires_at').notNull(),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('user_sessions_user_idx').on(t.userId)],
);

// Immutable singleton table binding the Founder's authorized Google identity & UUID
export const founderAuthority = pgTable('founder_authority', {
  id: integer('id').primaryKey(), // Always 1
  authorizedProfileId: uuid('authorized_profile_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'restrict' }),
  authorizedEmail: text('authorized_email').notNull().unique(),
  authorizedGoogleUid: text('authorized_google_uid').unique(),
  googleUidBoundAt: timestamp('google_uid_bound_at'),
  requireGoogleOAuth: boolean('require_google_oauth').notNull().default(true),
  requireMfa: boolean('require_mfa').notNull().default(true),
  isLocked: boolean('is_locked').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const loginHistory = pgTable(
  'login_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    email: text('email').notNull(),
    success: boolean('success').notNull(),
    method: text('method').notNull().default('PASSWORD'), // PASSWORD | GOOGLE | MFA | SETUP
    failureReason: text('failure_reason'),
    ipAddress: text('ip_address').notNull().default('Unknown'),
    userAgent: text('user_agent').notNull().default('Unknown'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('login_history_created_idx').on(t.createdAt)],
);

export const securityEvents = pgTable(
  'security_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventType: text('event_type').notNull(),
    severity: text('severity').notNull().default('INFO'), // INFO | WARNING | CRITICAL
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    targetUserId: uuid('target_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    description: text('description').notNull(),
    ipAddress: text('ip_address'),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('security_events_created_idx').on(t.createdAt)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    actorRole: text('actor_role'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    details: jsonb('details'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('audit_logs_created_idx').on(t.createdAt)],
);

// ==================== HR, STAFF APPLICATIONS & RULES ====================

export const staffInvitations = pgTable('staff_invitations', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  roleCode: text('role_code').notNull(),
  departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
  workerType: text('worker_type').notNull().default('EMPLOYEE'),
  invitedBy: uuid('invited_by').references(() => profiles.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('PENDING'), // PENDING | ACCEPTED | REVOKED | EXPIRED
  expiresAt: timestamp('expires_at').notNull(),
  acceptedAt: timestamp('accepted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const staffApplications = pgTable(
  'staff_applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationCode: text('application_code').notNull().unique(),
    fullName: text('full_name').notNull(),
    mobile: text('mobile').notNull(),
    email: text('email').notNull(),
    state: text('state').notNull(),
    city: text('city').notNull(),
    address: text('address').notNull(),
    preferredWorkType: text('preferred_work_type').notNull(), // Sales Partner | Sales Executive | Developer | Support | Field Sales
    experience: text('experience').notNull(),
    skills: text('skills').notNull(),
    communicationLanguage: text('communication_language').notNull(),
    resumeUrl: text('resume_url'),
    reasonForJoining: text('reason_for_joining').notNull(),
    status: text('status').notNull().default('PENDING'), // PENDING | INFO_REQUESTED | APPROVED | REJECTED | SUSPENDED
    reviewNote: text('review_note'),
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    createdProfileId: uuid('created_profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('staff_applications_status_idx').on(t.status)],
);

export const staffRules = pgTable('staff_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  version: integer('version').notNull(),
  ruleNumber: integer('rule_number').notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const ruleAcceptances = pgTable(
  'rule_acceptances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    ruleVersion: integer('rule_version').notNull(),
    ipAddress: text('ip_address'),
    acceptedAt: timestamp('accepted_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('rule_acceptances_unique').on(t.userId, t.ruleVersion)],
);

export const employeeAttendance = pgTable(
  'employee_attendance',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    date: text('date').notNull(), // YYYY-MM-DD
    status: text('status').notNull().default('PRESENT'), // PRESENT | HALF_DAY | ABSENT | REMOTE
    checkInAt: timestamp('check_in_at').defaultNow(),
    checkOutAt: timestamp('check_out_at'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('attendance_user_date_unique').on(t.userId, t.date)],
);

export const employeeLeaves = pgTable('employee_leaves', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  leaveType: text('leave_type').notNull(), // CASUAL | SICK | EARNED | UNPAID
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED
  reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== SERVICES & PRICING ====================

export const services = pgTable('services', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  startingPricePaise: bigint('starting_price_paise', { mode: 'number' }).notNull(),
  minPricePaise: bigint('min_price_paise', { mode: 'number' }).notNull(),
  maxDiscountPercent: integer('max_discount_percent').notNull().default(10),
  gstPercent: integer('gst_percent').notNull().default(18),
  commissionPercent: integer('commission_percent').notNull().default(15), // basis points? stored as whole percent for simplicity
  deliveryDays: integer('delivery_days').notNull().default(7),
  terms: text('terms').notNull().default('50% advance before work begins. Balance on delivery.'),
  isActive: boolean('is_active').notNull().default(true),
  isArchived: boolean('is_archived').notNull().default(false),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const servicePriceHistory = pgTable('service_price_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  serviceId: uuid('service_id')
    .notNull()
    .references(() => services.id, { onDelete: 'cascade' }),
  previousStartingPaise: bigint('previous_starting_paise', { mode: 'number' }).notNull(),
  newStartingPaise: bigint('new_starting_paise', { mode: 'number' }).notNull(),
  previousCommissionPercent: integer('previous_commission_percent').notNull(),
  newCommissionPercent: integer('new_commission_percent').notNull(),
  changedBy: uuid('changed_by').references(() => profiles.id, { onDelete: 'set null' }),
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== CRM & CUSTOMERS ====================

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerCode: text('customer_code').notNull().unique(),
    name: text('name').notNull(),
    businessName: text('business_name'),
    businessCategory: text('business_category'),
    phone: text('phone').notNull(),
    whatsappNumber: text('whatsapp_number'),
    email: text('email'),
    gstNumber: text('gst_number'),
    city: text('city'),
    state: text('state'),
    country: text('country').notNull().default('India'),
    notes: text('notes'),
    assignedTo: uuid('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
    whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('customers_phone_idx').on(t.phone)],
);

export const leads = pgTable(
  'leads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    leadCode: text('lead_code').notNull().unique(),
    customerName: text('customer_name').notNull(),
    phone: text('phone').notNull(),
    whatsappNumber: text('whatsapp_number'),
    email: text('email'),
    businessName: text('business_name'),
    businessCategory: text('business_category'),
    city: text('city').notNull().default(''),
    state: text('state').notNull().default(''),
    country: text('country').notNull().default('India'),
    interestedServiceId: uuid('interested_service_id').references(() => services.id, {
      onDelete: 'set null',
    }),
    interestedServiceName: text('interested_service_name'),
    estimatedBudgetPaise: bigint('estimated_budget_paise', { mode: 'number' }).notNull().default(0),
    source: text('source').notNull().default('Website'), // Google, Instagram, Facebook, WhatsApp, Justdial, IndiaMART, LinkedIn, Referral, Website, Direct Visit, Other
    priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH
    status: text('status').notNull().default('New'), // New, Contacted, Interested, Demo Scheduled, Quotation Requested, Quotation Sent, Negotiation, Payment Pending, Won, Lost
    lostReason: text('lost_reason'),
    assignedTo: uuid('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    convertedCustomerId: uuid('converted_customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    followUpDate: text('follow_up_date'), // YYYY-MM-DD
    notes: text('notes'),
    externalLeadId: text('external_lead_id').unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('leads_assigned_idx').on(t.assignedTo),
    index('leads_status_idx').on(t.status),
    index('leads_phone_idx').on(t.phone),
  ],
);

export const leadAssignments = pgTable('lead_assignments', {
  id: uuid('id').defaultRandom().primaryKey(),
  leadId: uuid('lead_id')
    .notNull()
    .references(() => leads.id, { onDelete: 'cascade' }),
  fromUserId: uuid('from_user_id').references(() => profiles.id, { onDelete: 'set null' }),
  toUserId: uuid('to_user_id').references(() => profiles.id, { onDelete: 'set null' }),
  assignedBy: uuid('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const leadActivities = pgTable(
  'lead_activities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    activityType: text('activity_type').notNull(), // CALL | NOTE | STATUS_CHANGE | WHATSAPP | DEMO | FOLLOWUP | QUOTATION | ASSIGNMENT
    summary: text('summary').notNull(),
    details: text('details'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('lead_activities_lead_idx').on(t.leadId)],
);

// ==================== QUOTATIONS, ORDERS, PAYMENTS & FINANCE ====================

export const quotations = pgTable(
  'quotations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quotationNumber: text('quotation_number').notNull().unique(),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    customerEmail: text('customer_email'),
    businessName: text('business_name'),
    serviceId: uuid('service_id').references(() => services.id, { onDelete: 'set null' }),
    serviceNameSnapshot: text('service_name_snapshot').notNull(),
    unitPricePaise: bigint('unit_price_paise', { mode: 'number' }).notNull(),
    discountPaise: bigint('discount_paise', { mode: 'number' }).notNull().default(0),
    thirdPartyExpensesPaise: bigint('third_party_expenses_paise', { mode: 'number' })
      .notNull()
      .default(0),
    gstPercentSnapshot: integer('gst_percent_snapshot').notNull().default(18),
    gstAmountPaise: bigint('gst_amount_paise', { mode: 'number' }).notNull().default(0),
    totalPayablePaise: bigint('total_payable_paise', { mode: 'number' }).notNull(),
    commissionPercentSnapshot: integer('commission_percent_snapshot').notNull().default(15),
    validityDate: text('validity_date').notNull(),
    terms: text('terms').notNull(),
    notes: text('notes'),
    status: text('status').notNull().default('REQUESTED'), // REQUESTED | APPROVED | SENT | ACCEPTED | REJECTED | EXPIRED | CONVERTED
    requestedBy: uuid('requested_by').references(() => profiles.id, { onDelete: 'set null' }),
    approvedBy: uuid('approved_by').references(() => profiles.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('quotations_status_idx').on(t.status)],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderNumber: text('order_number').notNull().unique(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    quotationId: uuid('quotation_id').references(() => quotations.id, { onDelete: 'set null' }),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    businessName: text('business_name'),
    serviceId: uuid('service_id').references(() => services.id, { onDelete: 'set null' }),
    serviceName: text('service_name').notNull(),
    salesOwnerId: uuid('sales_owner_id').references(() => profiles.id, { onDelete: 'set null' }),
    eligibleServiceAmountPaise: bigint('eligible_service_amount_paise', { mode: 'number' }).notNull(),
    thirdPartyExpensesPaise: bigint('third_party_expenses_paise', { mode: 'number' })
      .notNull()
      .default(0),
    gstPercent: integer('gst_percent').notNull().default(18),
    gstAmountPaise: bigint('gst_amount_paise', { mode: 'number' }).notNull().default(0),
    totalAmountPaise: bigint('total_amount_paise', { mode: 'number' }).notNull(),
    collectedPaise: bigint('collected_paise', { mode: 'number' }).notNull().default(0),
    refundedPaise: bigint('refunded_paise', { mode: 'number' }).notNull().default(0),
    commissionPercentSnapshot: integer('commission_percent_snapshot').notNull().default(15),
    state: text('state'),
    city: text('city'),
    source: text('source').notNull().default('PORTAL'), // PORTAL | WEBSITE
    externalOrderId: text('external_order_id').unique(),
    customerPhone: text('customer_phone'),
    customerEmail: text('customer_email'),
    discountPaise: bigint('discount_paise', { mode: 'number' }).notNull().default(0),
    paymentMethod: text('payment_method'), // RAZORPAY_CHECKOUT | RAZORPAY_PAYMENT_LINK | MANUAL_UPI
    paymentStatus: text('payment_status').notNull().default('PENDING_PAYMENT'), // PENDING_PAYMENT | SUBMITTED | UNDER_VERIFICATION | PARTIALLY_PAID | VERIFIED | REJECTED | REFUNDED
    status: text('status').notNull().default('ACTIVE'), // New | Pending Payment | Partially Paid | Payment Verification | Confirmed | In Progress | Under Review | Revision | Completed | Delivered | Cancelled | Refunded | ACTIVE | COMPLETED | REFUNDED | CANCELLED
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('orders_owner_idx').on(t.salesOwnerId)],
);

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentCode: text('payment_code').notNull().unique(),
    quotationId: uuid('quotation_id').references(() => quotations.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    orderRef: text('order_ref'),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone'),
    method: text('method').notNull(), // RAZORPAY_CHECKOUT | RAZORPAY_PAYMENT_LINK | MANUAL_UPI | UPI | BANK_TRANSFER | CASH | GATEWAY
    paymentChannel: text('payment_channel').notNull().default('MANUAL_UPI'), // RAZORPAY_CHECKOUT | RAZORPAY_PAYMENT_LINK | MANUAL_UPI | BANK_TRANSFER | CASH
    transactionRef: text('transaction_ref').notNull().unique(), // UTR / Razorpay Payment ID — prevents duplicate claims
    razorpayOrderId: text('razorpay_order_id'),
    razorpayPaymentId: text('razorpay_payment_id').unique(),
    razorpayLinkId: text('razorpay_link_id'),
    razorpaySignatureVerified: boolean('razorpay_signature_verified').notNull().default(false),
    receiptUrl: text('receipt_url'),
    receiptNotes: text('receipt_notes'),
    idempotencyKey: text('idempotency_key').unique(),
    currency: text('currency').notNull().default('INR'),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    recordedBy: uuid('recorded_by').references(() => profiles.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('PENDING_VERIFICATION'), // PENDING | SUBMITTED | UNDER_VERIFICATION | PENDING_VERIFICATION | VERIFIED | FAILED | REJECTED | REFUNDED
    verifiedBy: uuid('verified_by').references(() => profiles.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at'),
    rejectionReason: text('rejection_reason'),
    notes: text('notes'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('payments_status_idx').on(t.status),
    index('payments_order_idx').on(t.orderId),
    index('payments_channel_idx').on(t.paymentChannel),
  ],
);

export const refunds = pgTable('refunds', {
  id: uuid('id').defaultRandom().primaryKey(),
  refundCode: text('refund_code').notNull().unique(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'restrict' }),
  paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
  amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
  reference: text('reference').notNull().unique(),
  reason: text('reason').notNull(),
  processedBy: uuid('processed_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const commissions = pgTable(
  'commissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    commissionCode: text('commission_code').notNull().unique(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    paymentId: uuid('payment_id')
      .notNull()
      .unique() // Prevent duplicate commission generation for the same payment
      .references(() => payments.id, { onDelete: 'restrict' }),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'restrict' }),
    serviceName: text('service_name').notNull(),
    eligibleAmountPaise: bigint('eligible_amount_paise', { mode: 'number' }).notNull(),
    ratePercentSnapshot: integer('rate_percent_snapshot').notNull(),
    commissionAmountPaise: bigint('commission_amount_paise', { mode: 'number' }).notNull(),
    reversedAmountPaise: bigint('reversed_amount_paise', { mode: 'number' }).notNull().default(0),
    netCommissionPaise: bigint('net_commission_paise', { mode: 'number' }).notNull(),
    status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | PAYABLE | PAID | REVERSED
    approvedBy: uuid('approved_by').references(() => profiles.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at'),
    payoutReference: text('payout_reference'),
    paidAt: timestamp('paid_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('commissions_staff_idx').on(t.staffId),
    index('commissions_status_idx').on(t.status),
  ],
);

// Append-only financial ledger for commissions
export const commissionTransactions = pgTable('commission_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  commissionId: uuid('commission_id')
    .notNull()
    .references(() => commissions.id, { onDelete: 'restrict' }),
  staffId: uuid('staff_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'restrict' }),
  txType: text('tx_type').notNull(), // ACCRUAL | APPROVAL | MARK_PAYABLE | PAYOUT | REFUND_REVERSAL
  amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(), // Positive for accrual, negative for reversal
  reference: text('reference'),
  actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
  note: text('note').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const expenses = pgTable('expenses', {
  id: uuid('id').defaultRandom().primaryKey(),
  expenseCode: text('expense_code').notNull().unique(),
  category: text('category').notNull(), // Infrastructure, Marketing, Salaries, Software, Office, Vendor, Legal, Other
  vendorName: text('vendor_name'),
  description: text('description').notNull(),
  amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
  expenseDate: text('expense_date').notNull(),
  reference: text('reference'),
  recordedBy: uuid('recorded_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== PROJECTS & OPERATIONS ====================

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectCode: text('project_code').notNull().unique(),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    serviceName: text('service_name').notNull(),
    title: text('title').notNull(),
    assignedDeveloperId: uuid('assigned_developer_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    projectManagerId: uuid('project_manager_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH | URGENT
    status: text('status').notNull().default('New'), // New, Planning, In Progress, Review, Revision, Completed, Delivered, On Hold
    progressPercent: integer('progress_percent').notNull().default(0),
    startDate: text('start_date'),
    dueDate: text('due_date'),
    internalNotes: text('internal_notes'),
    deliveryNotes: text('delivery_notes'),
    qaChecklistPassed: boolean('qa_checklist_passed').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('projects_dev_idx').on(t.assignedDeveloperId)],
);

export const projectTasks = pgTable('project_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  assignedTo: uuid('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
  priority: text('priority').notNull().default('MEDIUM'),
  status: text('status').notNull().default('TODO'), // TODO | IN_PROGRESS | REVIEW | DONE
  dueDate: text('due_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== SUPPORT, COMMS & SETTINGS ====================

export const supportTickets = pgTable('support_tickets', {
  id: uuid('id').defaultRandom().primaryKey(),
  ticketCode: text('ticket_code').notNull().unique(),
  subject: text('subject').notNull(),
  category: text('category').notNull(), // Internal IT, HR Request, Finance Query, Customer Escalation, Compliance
  priority: text('priority').notNull().default('MEDIUM'),
  status: text('status').notNull().default('Open'), // Open, Assigned, In Progress, Waiting, Resolved, Closed
  description: text('description').notNull(),
  customerName: text('customer_name'),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  assignedTo: uuid('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
  resolutionNote: text('resolution_note'),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const announcements = pgTable('announcements', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  audience: text('audience').notNull().default('ALL'), // ALL | SALES | DEVELOPERS | EMPLOYEES | PARTNERS
  isPinned: boolean('is_pinned').notNull().default(false),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    link: text('link'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('notifications_user_idx').on(t.userId)],
);

export const whatsappMessages = pgTable('whatsapp_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  recipientPhone: text('recipient_phone').notNull(),
  recipientName: text('recipient_name'),
  templateName: text('template_name').notNull(),
  messageType: text('message_type').notNull().default('PAYMENT_REQUEST'), // Payment-only allowlist
  paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  providerMessageId: text('provider_message_id'),
  deliveryConfirmed: boolean('delivery_confirmed').notNull().default(false),
  body: text('body').notNull(),
  status: text('status').notNull().default('QUEUED'), // QUEUED | SENT | DELIVERED | FAILED | CLICK_TO_CHAT
  errorMessage: text('error_message'),
  sentBy: uuid('sent_by').references(() => profiles.id, { onDelete: 'set null' }),
  idempotencyKey: text('idempotency_key').unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  description: text('description'),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ==================== PRODUCTS, PACKAGES & CUSTOM PRICING ====================

export const productCategories = pgTable('product_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  categoryId: uuid('category_id').references(() => productCategories.id, { onDelete: 'set null' }),
  categoryName: text('category_name').notNull().default('Software'),
  shortDescription: text('short_description').notNull().default(''),
  description: text('description').notNull(),
  imageUrl: text('image_url'),
  galleryUrls: jsonb('gallery_urls').$type<string[]>().notNull().default([]),
  demoVideoUrl: text('demo_video_url'),
  brochureUrl: text('brochure_url'),
  specifications: jsonb('specifications').$type<Record<string, string>>().notNull().default({}),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  addons: jsonb('addons').$type<Array<{ name: string; pricePaise: number }>>().notNull().default([]),
  basePricePaise: bigint('base_price_paise', { mode: 'number' }).notNull().default(0),
  minPricePaise: bigint('min_price_paise', { mode: 'number' }).notNull().default(0),
  maxPricePaise: bigint('max_price_paise', { mode: 'number' }).notNull().default(0),
  installationFeePaise: bigint('installation_fee_paise', { mode: 'number' }).notNull().default(0),
  maintenanceFeePaise: bigint('maintenance_fee_paise', { mode: 'number' }).notNull().default(0),
  subscriptionFeePaise: bigint('subscription_fee_paise', { mode: 'number' }).notNull().default(0),
  renewalFeePaise: bigint('renewal_fee_paise', { mode: 'number' }).notNull().default(0),
  promoPricePaise: bigint('promo_price_paise', { mode: 'number' }),
  promoValidUntil: text('promo_valid_until'),
  gstPercent: integer('gst_percent').notNull().default(18),
  discountLimitPercent: integer('discount_limit_percent').notNull().default(10),
  commissionPercent: integer('commission_percent').notNull().default(15),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | DRAFT | INACTIVE | ARCHIVED
  isFeatured: boolean('is_featured').notNull().default(false),
  isVisible: boolean('is_visible').notNull().default(true),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productPriceHistory = pgTable('product_price_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  previousBasePaise: bigint('previous_base_paise', { mode: 'number' }).notNull(),
  newBasePaise: bigint('new_base_paise', { mode: 'number' }).notNull(),
  previousMinPaise: bigint('previous_min_paise', { mode: 'number' }).notNull(),
  newMinPaise: bigint('new_min_paise', { mode: 'number' }).notNull(),
  previousGstPercent: integer('previous_gst_percent').notNull(),
  newGstPercent: integer('new_gst_percent').notNull(),
  previousCommissionPercent: integer('previous_commission_percent').notNull(),
  newCommissionPercent: integer('new_commission_percent').notNull(),
  version: integer('version').notNull(),
  changedBy: uuid('changed_by').references(() => profiles.id, { onDelete: 'set null' }),
  reason: text('reason').notNull().default('Super Admin price update'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const servicePackages = pgTable('service_packages', {
  id: uuid('id').defaultRandom().primaryKey(),
  serviceId: uuid('service_id')
    .notNull()
    .references(() => services.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  pricePaise: bigint('price_paise', { mode: 'number' }).notNull(),
  minPricePaise: bigint('min_price_paise', { mode: 'number' }).notNull().default(0),
  maxPricePaise: bigint('max_price_paise', { mode: 'number' }).notNull().default(0),
  installationFeePaise: bigint('installation_fee_paise', { mode: 'number' }).notNull().default(0),
  maintenanceFeePaise: bigint('maintenance_fee_paise', { mode: 'number' }).notNull().default(0),
  subscriptionFeePaise: bigint('subscription_fee_paise', { mode: 'number' }).notNull().default(0),
  renewalFeePaise: bigint('renewal_fee_paise', { mode: 'number' }).notNull().default(0),
  deliveryDays: integer('delivery_days').notNull().default(7),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ==================== MARKETING & OFFERS ====================

export const marketingCoupons = pgTable('marketing_coupons', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  discountType: text('discount_type').notNull().default('PERCENT'), // PERCENT | FLAT
  discountValue: integer('discount_value').notNull(), // percent (0-100) or paise for FLAT
  maxDiscountPaise: bigint('max_discount_paise', { mode: 'number' }).notNull().default(0),
  minOrderPaise: bigint('min_order_paise', { mode: 'number' }).notNull().default(0),
  validFrom: text('valid_from'),
  validUntil: text('valid_until'),
  usageLimit: integer('usage_limit').notNull().default(100),
  usedCount: integer('used_count').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const marketingCampaigns = pgTable('marketing_campaigns', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  channel: text('channel').notNull(), // WhatsApp | Email | Google Ads | Instagram | Referral | Offline
  offerText: text('offer_text').notNull().default(''),
  sourceTag: text('source_tag').notNull(),
  landingSlug: text('landing_slug'),
  budgetPaise: bigint('budget_paise', { mode: 'number' }).notNull().default(0),
  leadsCount: integer('leads_count').notNull().default(0),
  status: text('status').notNull().default('ACTIVE'), // DRAFT | ACTIVE | PAUSED | ENDED
  startDate: text('start_date'),
  endDate: text('end_date'),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== WEBSITE CMS, CONTENT, ENQUIRIES & ANALYTICS ====================

export const websitePages = pgTable('website_pages', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  heroCtaText: text('hero_cta_text').notNull().default('Get a Quote'),
  heroCtaLink: text('hero_cta_link').notNull().default('/quote'),
  bodyContent: text('body_content').notNull().default(''),
  seoTitle: text('seo_title').notNull().default(''),
  seoDescription: text('seo_description').notNull().default(''),
  isPublished: boolean('is_published').notNull().default(true),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const portfolioItems = pgTable('portfolio_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  clientName: text('client_name').notNull(),
  category: text('category').notNull(),
  summary: text('summary').notNull(),
  outcome: text('outcome').notNull().default(''),
  imageUrl: text('image_url'),
  projectUrl: text('project_url'),
  isFeatured: boolean('is_featured').notNull().default(false),
  isPublished: boolean('is_published').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const blogPosts = pgTable('blog_posts', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull().default('Company News'),
  excerpt: text('excerpt').notNull(),
  content: text('content').notNull(),
  coverImageUrl: text('cover_image_url'),
  authorName: text('author_name').notNull().default('FIXBYTE INDIA Editorial'),
  isPublished: boolean('is_published').notNull().default(true),
  publishedAt: timestamp('published_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const faqItems = pgTable('faq_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  category: text('category').notNull().default('General'),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const testimonials = pgTable('testimonials', {
  id: uuid('id').defaultRandom().primaryKey(),
  clientName: text('client_name').notNull(),
  companyName: text('company_name').notNull(),
  roleTitle: text('role_title').notNull().default('Founder'),
  quote: text('quote').notNull(),
  rating: integer('rating').notNull().default(5),
  isVerified: boolean('is_verified').notNull().default(true),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customerEnquiries = pgTable('customer_enquiries', {
  id: uuid('id').defaultRandom().primaryKey(),
  enquiryCode: text('enquiry_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email'),
  companyName: text('company_name'),
  subject: text('subject').notNull(),
  serviceInterest: text('service_interest'),
  budgetText: text('budget_text'),
  message: text('message').notNull(),
  sourcePage: text('source_page').notNull().default('/contact'),
  status: text('status').notNull().default('NEW'), // NEW | CONTACTED | CONVERTED | CLOSED
  assignedTo: uuid('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const websiteVisits = pgTable(
  'website_visits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pagePath: text('page_path').notNull(),
    source: text('source').notNull().default('Direct'),
    referrer: text('referrer'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('website_visits_created_idx').on(t.createdAt)],
);

// ==================== CAREERS & RECRUITMENT ====================

export const jobPosts = pgTable('job_posts', {
  id: uuid('id').defaultRandom().primaryKey(),
  jobCode: text('job_code').notNull().unique(),
  title: text('title').notNull(),
  department: text('department').notNull(),
  employmentType: text('employment_type').notNull().default('FULL_TIME'), // FULL_TIME | PART_TIME | COMMISSION_PARTNER
  location: text('location').notNull().default('Remote / PAN India'),
  eligibility: text('eligibility').notNull().default(''),
  salaryInfo: text('salary_info').notNull().default('Competitive / Role-based'),
  incentiveInfo: text('incentive_info').notNull().default('Performance incentives available'),
  description: text('description').notNull(),
  isOpen: boolean('is_open').notNull().default(true),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const jobApplications = pgTable('job_applications', {
  id: uuid('id').defaultRandom().primaryKey(),
  appCode: text('app_code').notNull().unique(),
  jobId: uuid('job_id').references(() => jobPosts.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  location: text('location').notNull(),
  experience: text('experience').notNull(),
  skills: text('skills').notNull(),
  resumeUrl: text('resume_url'),
  coverNote: text('cover_note').notNull().default(''),
  status: text('status').notNull().default('NEW'), // NEW | SHORTLISTED | INTERVIEW | APPROVED | REJECTED
  interviewDate: text('interview_date'),
  reviewNote: text('review_note'),
  convertedInviteId: uuid('converted_invite_id').references(() => staffInvitations.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ==================== EMAIL, WHATSAPP, DOCUMENTS, TRAINING & BACKUPS ====================

export const emailTemplates = pgTable('email_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull().default('Sales'),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const emailLogs = pgTable('email_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  recipientEmail: text('recipient_email').notNull(),
  recipientName: text('recipient_name'),
  templateCode: text('template_code'),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  status: text('status').notNull().default('QUEUED'), // QUEUED | SENT | FAILED | LOGGED
  errorMessage: text('error_message'),
  sentBy: uuid('sent_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const whatsappTemplates = pgTable('whatsapp_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  category: text('category').notNull().default('Utility'), // Utility | Marketing | Sales | Support
  body: text('body').notNull(),
  approvalStatus: text('approval_status').notNull().default('DRAFT'), // DRAFT | PENDING | APPROVED
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const whatsappConsents = pgTable('whatsapp_consents', {
  id: uuid('id').defaultRandom().primaryKey(),
  phone: text('phone').notNull().unique(),
  customerName: text('customer_name').notNull().default(''),
  optedIn: boolean('opted_in').notNull().default(true),
  source: text('source').notNull().default('Website Form'),
  consentedAt: timestamp('consented_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const companyDocuments = pgTable('company_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  docCode: text('doc_code').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull().default('POLICY'), // AGREEMENT | POLICY | BROCHURE | CONTRACT | CERTIFICATE | OTHER
  targetRole: text('target_role').notNull().default('ALL'),
  fileUrl: text('file_url'),
  version: text('version').notNull().default('1.0'),
  description: text('description').notNull().default(''),
  isConfidential: boolean('is_confidential').notNull().default(false),
  uploadedBy: uuid('uploaded_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const trainingCourses = pgTable('training_courses', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull().default('SALES'), // SALES | PRODUCT | POLICY | SCRIPT | TECHNICAL
  summary: text('summary').notNull(),
  content: text('content').notNull(),
  videoUrl: text('video_url'),
  durationMins: integer('duration_mins').notNull().default(15),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const trainingProgress = pgTable(
  'training_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => trainingCourses.id, { onDelete: 'cascade' }),
    completed: boolean('completed').notNull().default(true),
    score: integer('score').notNull().default(100),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('training_progress_unique').on(t.userId, t.courseId)],
);

export const databaseBackups = pgTable('database_backups', {
  id: uuid('id').defaultRandom().primaryKey(),
  backupCode: text('backup_code').notNull().unique(),
  label: text('label').notNull(),
  tablesSummary: jsonb('tables_summary').$type<Record<string, number>>().notNull(),
  rowCount: integer('row_count').notNull().default(0),
  snapshotSizeBytes: integer('snapshot_size_bytes').notNull().default(0),
  checksumSha256: text('checksum_sha256').notNull(),
  snapshotData: jsonb('snapshot_data').$type<Record<string, unknown[]>>(),
  status: text('status').notNull().default('COMPLETED'), // COMPLETED | RESTORED | FAILED
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== ENTERPRISE PAYMENT LINKS, AUDIT, WEBHOOKS, SECRETS & RBAC HISTORY ====================

export const paymentLinks = pgTable(
  'payment_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    linkCode: text('link_code').notNull().unique(),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    quotationId: uuid('quotation_id').references(() => quotations.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    customerEmail: text('customer_email'),
    description: text('description').notNull(),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('INR'),
    referenceId: text('reference_id').notNull().unique(),
    razorpayLinkId: text('razorpay_link_id').unique(),
    shortUrl: text('short_url'),
    status: text('status').notNull().default('CREATED'), // CREATED | SENT | PAID | EXPIRED | CANCELLED | FAILED
    whatsappDeliveryStatus: text('whatsapp_delivery_status'), // NOT_SENT | SENT | DELIVERED | FAILED | CLICK_TO_CHAT
    expiresAt: timestamp('expires_at'),
    paidAt: timestamp('paid_at'),
    cancelledAt: timestamp('cancelled_at'),
    failureReason: text('failure_reason'),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('payment_links_status_idx').on(t.status),
    index('payment_links_order_idx').on(t.orderId),
  ],
);

// Append-only payment audit history
export const paymentAuditEvents = pgTable(
  'payment_audit_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    eventType: text('event_type').notNull(), // CREATED | ORDER_CREATED | LINK_CREATED | UTR_SUBMITTED | RECEIPT_UPLOADED | UNDER_VERIFICATION | VERIFIED | REJECTED | WEBHOOK_RECEIVED | REFUNDED | LINK_CANCELLED
    previousStatus: text('previous_status'),
    newStatus: text('new_status'),
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    notes: text('notes').notNull().default(''),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('payment_audit_payment_idx').on(t.paymentId),
    index('payment_audit_order_idx').on(t.orderId),
    index('payment_audit_created_idx').on(t.createdAt),
  ],
);

export const webhookLogs = pgTable(
  'webhook_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    source: text('source').notNull(), // RAZORPAY | WHATSAPP | WEBSITE
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    signatureValid: boolean('signature_valid').notNull().default(false),
    payloadHash: text('payload_hash').notNull(),
    status: text('status').notNull().default('PROCESSED'), // PROCESSED | IGNORED_DUPLICATE | REJECTED_SIGNATURE | FAILED
    errorMessage: text('error_message'),
    receivedAt: timestamp('received_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('webhook_source_event_unique').on(t.source, t.eventId),
    index('webhook_logs_received_idx').on(t.receivedAt),
  ],
);

export const encryptedSecrets = pgTable('encrypted_secrets', {
  key: text('key').primaryKey(), // razorpay_key_secret | razorpay_webhook_secret | whatsapp_access_token | whatsapp_app_secret | website_webhook_secret
  ciphertext: text('ciphertext').notNull(),
  iv: text('iv').notNull(),
  authTag: text('auth_tag').notNull(),
  last4: text('last4').notNull().default(''),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const paymentSettingsHistory = pgTable(
  'payment_settings_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    settingKey: text('setting_key').notNull(),
    changedBy: uuid('changed_by').references(() => profiles.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    changeSummary: text('change_summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('payment_settings_history_created_idx').on(t.createdAt)],
);

export const permissionHistory = pgTable(
  'permission_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    targetType: text('target_type').notNull(), // ROLE | USER
    targetId: text('target_id').notNull(),
    targetLabel: text('target_label').notNull().default(''),
    permissionCode: text('permission_code').notNull(),
    previousValue: text('previous_value'),
    newValue: text('new_value').notNull(),
    reason: text('reason').notNull().default(''),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('permission_history_created_idx').on(t.createdAt)],
);
