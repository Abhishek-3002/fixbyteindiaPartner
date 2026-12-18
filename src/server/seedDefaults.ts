import { db } from '../db/index.ts';
import {
  adminSetupStatus,
  companyDocuments,
  departments,
  emailTemplates,
  faqItems,
  founderAuthority,
  permissions,
  productCategories,
  profiles,
  rolePermissions,
  roles,
  services,
  staffRules,
  trainingCourses,
  websitePages,
  whatsappTemplates,
} from '../db/schema.ts';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_CATALOG,
  ROLE_CODES,
  ROLE_LABELS,
} from '../lib/businessLogic.ts';
import { count, eq } from 'drizzle-orm';

let seededOnce = false;

export const DEFAULT_RULES = [
  { num: 1, title: 'No false promises to customers', content: 'Always represent FIXBYTE INDIA deliverables, timelines, and capabilities honestly.' },
  { num: 2, title: 'No unauthorized discounts', content: 'Discounts beyond the approved service limit require written Admin authorization.' },
  { num: 3, title: 'No private collection of company payments', content: 'All customer payments must be routed exclusively to official FIXBYTE INDIA company accounts.' },
  { num: 4, title: 'Confidential customer information', content: 'Customer phone numbers, pricing, business details, and contracts must never be shared externally.' },
  { num: 5, title: 'Record all leads in CRM', content: 'Every inbound or outbound lead must be logged in the CRM immediately with accurate source tracking.' },
  { num: 6, title: 'Maintain scheduled follow-ups', content: 'Follow-up dates must be updated after every call, meeting, or WhatsApp conversation.' },
  { num: 7, title: 'No unauthorized contracts', content: 'Only official approved quotations and authorized signatories may bind FIXBYTE INDIA.' },
  { num: 8, title: 'No fake commission claims', content: 'Commissions are calculated strictly on verified eligible collections excluding GST and third-party expenses.' },
  { num: 9, title: 'Protect company branding', content: 'Official logos, templates, and communication channels must be used without misrepresentation.' },
  { num: 10, title: 'Report all customer complaints', content: 'Any service complaint, billing dispute, or escalation must be logged immediately in the support desk.' },
];

const INITIAL_DEPARTMENTS = [
  { code: 'EXEC', name: 'Executive & Governance', description: 'Leadership, compliance, and platform administration.' },
  { code: 'SALES', name: 'Sales & Growth', description: 'PAN-India lead generation, closing, and partner network.' },
  { code: 'FIN', name: 'Finance & Accounts', description: 'Payment verification, invoicing, GST, and commission payouts.' },
  { code: 'OPS', name: 'Operations & Delivery', description: 'Engineering, design, QA, and project handover.' },
  { code: 'HR', name: 'Human Resources', description: 'Staff onboarding, rules, attendance, and training.' },
  { code: 'SUP', name: 'Support Desk', description: 'Internal ticketing and escalated customer issue tracking.' },
];

const INITIAL_SERVICES = [
  {
    code: 'SRV-WEB-BIZ',
    name: 'Business Website',
    category: 'Web Development',
    description: 'Responsive corporate website with SEO essentials, contact integration, and mobile-first layout.',
    startingPricePaise: 149900,
    minPricePaise: 149900,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 7,
  },
  {
    code: 'SRV-WEB-ECOM',
    name: 'E-commerce Website',
    category: 'Web Development',
    description: 'Full online storefront with catalogue management, cart, checkout, and payment gateway setup.',
    startingPricePaise: 850000,
    minPricePaise: 700000,
    maxDiscountPercent: 12,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 18,
  },
  {
    code: 'SRV-WEB-HOTEL',
    name: 'Hotel & Hospitality Website',
    category: 'Web Development',
    description: 'Room showcase, booking enquiry flow, gallery, and local map discovery setup.',
    startingPricePaise: 450000,
    minPricePaise: 380000,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 12,
  },
  {
    code: 'SRV-WEB-CLINIC',
    name: 'Clinic & Healthcare Website',
    category: 'Web Development',
    description: 'Doctor profiles, department overview, appointment request flow, and WhatsApp enquiry link.',
    startingPricePaise: 350000,
    minPricePaise: 300000,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 10,
  },
  {
    code: 'SRV-SW-BIZ',
    name: 'Business Management Software',
    category: 'Software Solutions',
    description: 'Tailored internal operations suite for inventory, billing, customer tracking, and reporting.',
    startingPricePaise: 500000,
    minPricePaise: 450000,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 21,
  },
  {
    code: 'SRV-SW-BILL',
    name: 'GST Billing Software',
    category: 'Software Solutions',
    description: 'Invoice generation, stock tracking, tax summaries, and customer ledger export.',
    startingPricePaise: 500000,
    minPricePaise: 420000,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 14,
  },
  {
    code: 'SRV-SW-ERP',
    name: 'ERP & CRM Software',
    category: 'Software Solutions',
    description: 'Multi-department workflow automation, sales pipeline, procurement, and audit reporting.',
    startingPricePaise: 1500000,
    minPricePaise: 1250000,
    maxDiscountPercent: 12,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 35,
  },
  {
    code: 'SRV-APP-AND',
    name: 'Android Application',
    category: 'Mobile Apps',
    description: 'Native or cross-platform Android mobile app ready for Play Store deployment.',
    startingPricePaise: 400000,
    minPricePaise: 350000,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 12,
    deliveryDays: 25,
  },
  {
    code: 'SRV-SW-CUST',
    name: 'Custom Software Development',
    category: 'Software Solutions',
    description: 'End-to-end bespoke web, API, and database engineering scoped to business requirements.',
    startingPricePaise: 1200000,
    minPricePaise: 1000000,
    maxDiscountPercent: 15,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 30,
  },
  {
    code: 'SRV-DES-LOGO',
    name: 'Logo & Brand Identity',
    category: 'Design & Media',
    description: 'Custom vector logo suite, typography palette, brand guidelines, and print-ready files.',
    startingPricePaise: 149900,
    minPricePaise: 120000,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 4,
  },
  {
    code: 'SRV-DES-SM',
    name: 'Social Media Creative Package',
    category: 'Design & Media',
    description: 'Monthly branded post graphics, carousel templates, and promotional banner assets.',
    startingPricePaise: 299900,
    minPricePaise: 250000,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 7,
  },
  {
    code: 'SRV-VID-EDIT',
    name: 'Video Editing & Motion',
    category: 'Design & Media',
    description: 'Short-form reels, corporate explainers, colour grading, captions, and audio mastering.',
    startingPricePaise: 199900,
    minPricePaise: 150000,
    maxDiscountPercent: 10,
    gstPercent: 18,
    commissionPercent: 15,
    deliveryDays: 5,
  },
];

/**
 * Ensures structural reference records exist (roles, permissions, departments,
 * official service catalogue, and company rules). Does NOT create any user accounts
 * or fake business data. Safe to call repeatedly.
 */
export async function ensureSystemDefaults(): Promise<void> {
  if (seededOnce) return;

  // Singleton setup status row (always starts incomplete until real owner completes /admin/initial-setup)
  await db
    .insert(adminSetupStatus)
    .values({ id: 1, isCompleted: false })
    .onConflictDoNothing();

  // Roles
  for (const code of ROLE_CODES) {
    await db
      .insert(roles)
      .values({ code, name: ROLE_LABELS[code], description: `${ROLE_LABELS[code]} system role`, isSystem: true })
      .onConflictDoNothing();
  }

  // Permissions
  for (const p of PERMISSION_CATALOG) {
    await db
      .insert(permissions)
      .values({ code: p.code, module: p.module, name: p.name, description: p.name })
      .onConflictDoNothing();
  }

  // Role -> Permission mappings
  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);
  const roleMap = new Map(allRoles.map((r) => [r.code, r.id]));
  const permMap = new Map(allPerms.map((p) => [p.code, p.id]));

  for (const code of ROLE_CODES) {
    const roleId = roleMap.get(code);
    if (!roleId) continue;
    const permCodes = DEFAULT_ROLE_PERMISSIONS[code];
    for (const pc of permCodes) {
      const permissionId = permMap.get(pc);
      if (!permissionId) continue;
      await db
        .insert(rolePermissions)
        .values({ roleId, permissionId })
        .onConflictDoNothing();
    }
  }

  // Departments
  for (const d of INITIAL_DEPARTMENTS) {
    await db.insert(departments).values(d).onConflictDoNothing();
  }

  // Default rules v1 (only if none exist yet)
  const [{ value: ruleCount }] = await db.select({ value: count() }).from(staffRules);
  if (Number(ruleCount) === 0) {
    for (const r of DEFAULT_RULES) {
      await db.insert(staffRules).values({
        version: 1,
        ruleNumber: r.num,
        title: r.title,
        content: r.content,
        isActive: true,
      });
    }
  }

  // Service catalogue (idempotent via unique code)
  for (const s of INITIAL_SERVICES) {
    const existing = await db.select({ id: services.id }).from(services).where(eq(services.code, s.code)).limit(1);
    if (existing.length === 0) {
      await db.insert(services).values({
        ...s,
        terms: '50% advance payment to official company account before work begins. Balance payable before final handover.',
        isActive: true,
        isArchived: false,
      });
    }
  }

  // Ensure founder_authority singleton exists when a SUPER_ADMIN profile already exists
  const [authRow] = await db.select({ id: founderAuthority.id }).from(founderAuthority).where(eq(founderAuthority.id, 1)).limit(1);
  if (!authRow) {
    const [sa] = await db
      .select({ id: profiles.id, email: profiles.email })
      .from(profiles)
      .where(eq(profiles.roleCode, 'SUPER_ADMIN'))
      .limit(1);
    if (sa) {
      await db
        .insert(founderAuthority)
        .values({
          id: 1,
          authorizedProfileId: sa.id,
          authorizedEmail: sa.email.toLowerCase(),
          requireGoogleOAuth: true,
          requireMfa: true,
          isLocked: true,
        })
        .onConflictDoNothing();
    }
  }

  // Product Categories
  for (const c of [
    { code: 'CAT-SW', name: 'Business Software', description: 'Billing, inventory, ERP, and CRM platforms.', sortOrder: 1 },
    { code: 'CAT-WEB', name: 'Website Kits', description: 'Ready-to-launch corporate and ecommerce storefronts.', sortOrder: 2 },
    { code: 'CAT-MOB', name: 'Mobile Apps', description: 'Android and cross-platform mobile applications.', sortOrder: 3 },
    { code: 'CAT-BRAND', name: 'Branding & Media', description: 'Identity kits, creative packs, and video assets.', sortOrder: 4 },
  ]) {
    await db.insert(productCategories).values(c).onConflictDoNothing();
  }

  // Core Website CMS pages
  for (const p of [
    {
      slug: 'home',
      title: 'Digital infrastructure built for Indian businesses to scale.',
      subtitle: 'FIXBYTE INDIA delivers business websites, GST billing software, ERP platforms, Android applications, and brand design — coordinated by a verified nationwide network.',
      heroCtaText: 'Get a Quote',
      heroCtaLink: '/quote',
      bodyContent: 'Founded by Abhishek, FIXBYTE INDIA partners with SMEs, clinics, hotels, retailers, and growing enterprises across India with transparent pricing, official payment governance, and dedicated delivery.',
      seoTitle: 'FIXBYTE INDIA — Enterprise Digital Services & Software Solutions',
      seoDescription: 'Web development, GST billing software, ERP/CRM, Android apps, and brand design across India.',
    },
    {
      slug: 'about',
      title: 'About FIXBYTE INDIA',
      subtitle: 'Technology-focused Indian digital agency governed by strict quality, transparent pricing, and verified delivery.',
      heroCtaText: 'Explore Services',
      heroCtaLink: '/services',
      bodyContent: 'FIXBYTE INDIA was founded by Abhishek to help Indian businesses adopt reliable digital systems without hidden charges or fragmented freelancers. Our operations run through a strict role-isolated Business Operating System covering sales, verified payments, project delivery, and ongoing support across 22+ states.',
      seoTitle: 'About Us — FIXBYTE INDIA',
      seoDescription: 'Learn about FIXBYTE INDIA, our founder Abhishek, and our nationwide delivery standards.',
    },
    {
      slug: 'privacy-policy',
      title: 'Privacy Policy',
      subtitle: 'How FIXBYTE INDIA handles enquiry and business contact data.',
      heroCtaText: 'Contact Us',
      heroCtaLink: '/contact',
      bodyContent: 'FIXBYTE INDIA collects only the contact and project details voluntarily submitted via our quote, enquiry, and career forms. Information is stored inside our secured database strictly for responding to business enquiries, preparing quotations, and recruitment review. We never sell or publicly expose customer or staff records. For removal requests, contact fixbytesupports@gmail.com.',
      seoTitle: 'Privacy Policy — FIXBYTE INDIA',
      seoDescription: 'FIXBYTE INDIA data privacy and confidentiality standards.',
    },
    {
      slug: 'terms',
      title: 'Terms & Conditions',
      subtitle: 'Standard commercial terms governing FIXBYTE INDIA services and quotations.',
      heroCtaText: 'Request a Quote',
      heroCtaLink: '/quote',
      bodyContent: 'All projects require an official approved quotation and advance payment strictly to authorized FIXBYTE INDIA company accounts. Quotations retain their confirmed pricing snapshot regardless of future catalogue revisions. GST and third-party hosting/domain/gateway charges are billed transparently as line items. Unauthorized discounts or verbal commitments outside official quotations are not binding.',
      seoTitle: 'Terms & Conditions — FIXBYTE INDIA',
      seoDescription: 'Official commercial terms for FIXBYTE INDIA projects and services.',
    },
    {
      slug: 'refund-policy',
      title: 'Refund & Cancellation Policy',
      subtitle: 'Transparent rules for project cancellations, refunds, and third-party costs.',
      heroCtaText: 'Contact Support',
      heroCtaLink: '/contact',
      bodyContent: 'Refund eligibility is evaluated strictly against project milestones and work already delivered. Third-party expenses (domains, hosting, paid plugins, SMS/WhatsApp API fees) are non-refundable once procured. Approved refunds are processed back to the original payment source and automatically trigger proportional commission reversal adjustments in our financial ledger.',
      seoTitle: 'Refund Policy — FIXBYTE INDIA',
      seoDescription: 'FIXBYTE INDIA refund and cancellation policy.',
    },
  ]) {
    await db.insert(websitePages).values(p).onConflictDoNothing();
  }

  // FAQs (only if table is empty)
  const [{ value: faqCnt }] = await db.select({ value: count() }).from(faqItems);
  if (Number(faqCnt) === 0) {
    await db.insert(faqItems).values([
      { category: 'Pricing', question: 'How are payments collected?', answer: 'All payments are collected exclusively through official FIXBYTE INDIA company bank/UPI accounts. Never pay staff personal accounts.', sortOrder: 1 },
      { category: 'Pricing', question: 'Does a confirmed quotation price change later?', answer: 'No. Confirmed quotations and orders keep an immutable snapshot of unit price, GST, discount, and commission rate even if catalogue prices change later.', sortOrder: 2 },
      { category: 'Delivery', question: 'How fast can a business website launch?', answer: 'Standard corporate websites typically deliver within 7 working days once content and the 50% advance payment are verified.', sortOrder: 3 },
      { category: 'Careers', question: 'Can I join FIXBYTE INDIA remotely from my city?', answer: 'Yes. We welcome full-time, part-time, and commission-based sales partners from across India via our verified application and approval process.', sortOrder: 4 },
    ]);
  }

  // Email Templates
  for (const t of [
    { code: 'QUOTE_SENT', name: 'Quotation Dispatch', category: 'Sales', subject: 'Official Quotation from FIXBYTE INDIA', body: 'Hello {{name}},\n\nPlease find your official FIXBYTE INDIA quotation attached. All payments are accepted solely in official company accounts.\n\nWarm regards,\nFIXBYTE INDIA' },
    { code: 'PAYMENT_VERIFIED', name: 'Payment Verified Receipt', category: 'Finance', subject: 'Payment Verified — Order Confirmed', body: 'Hello {{name}},\n\nYour payment has been verified by our Finance team and your delivery project is now active.\n\nThank you for choosing FIXBYTE INDIA.' },
    { code: 'STAFF_INVITE', name: 'Staff Onboarding Invitation', category: 'HR', subject: 'Welcome to FIXBYTE INDIA — Onboarding Invite', body: 'Hello {{name}},\n\nYour application has been approved. Use your secure one-time invite link to review our rules and activate your staff account.' },
  ]) {
    await db.insert(emailTemplates).values(t).onConflictDoNothing();
  }

  // WhatsApp Templates
  for (const w of [
    { name: 'welcome_enquiry', category: 'Utility', body: 'Hello {{1}}, thank you for contacting FIXBYTE INDIA. Our team will connect with you shortly regarding {{2}}.', approvalStatus: 'APPROVED' },
    { name: 'quotation_ready', category: 'Sales', body: 'Hello {{1}}, your official FIXBYTE INDIA quotation {{2}} for {{3}} is ready for review.', approvalStatus: 'PENDING' },
    { name: 'payment_confirmed', category: 'Utility', body: 'Hello {{1}}, we have verified your payment of {{2}} against order {{3}}. Project kickoff has begun.', approvalStatus: 'APPROVED' },
  ]) {
    await db.insert(whatsappTemplates).values(w).onConflictDoNothing();
  }

  // Staff Training Courses
  for (const tc of [
    { code: 'TRN-01', title: 'FIXBYTE INDIA Company Rules & Payment Governance', category: 'POLICY', summary: 'Mandatory compliance training on official payments, discounts, and confidentiality.', content: 'Never accept customer payments into personal accounts. All discounts beyond service caps require Admin approval. Record every lead and follow-up immediately in the CRM.', durationMins: 10, sortOrder: 1 },
    { code: 'TRN-02', title: 'Service Catalogue & Pricing Framework', category: 'PRODUCT', summary: 'Understand starting prices, GST handling, and eligible service commissions.', content: 'Commissions are calculated strictly on verified eligible service collections excluding GST and third-party expenses (domains, hosting, gateways).', durationMins: 15, sortOrder: 2 },
    { code: 'TRN-03', title: 'High-Trust B2B Sales Discovery Script', category: 'SALES', summary: 'Qualify Indian SMEs effectively on phone calls and WhatsApp follow-ups.', content: 'Ask about business goals, current billing/website bottlenecks, target launch date, and decision maker availability before requesting a custom quotation.', durationMins: 20, sortOrder: 3 },
  ]) {
    await db.insert(trainingCourses).values(tc).onConflictDoNothing();
  }

  // Governance Documents
  const [{ value: docCnt }] = await db.select({ value: count() }).from(companyDocuments);
  if (Number(docCnt) === 0) {
    await db.insert(companyDocuments).values([
      { docCode: 'FB-DOC-0001', title: 'Staff & Partner Code of Conduct v1.0', category: 'AGREEMENT', targetRole: 'ALL', version: '1.0', description: 'Official 10-rule compliance agreement accepted digitally by every team member.', isConfidential: false },
      { docCode: 'FB-DOC-0002', title: 'Official Payment Account Verification Policy', category: 'POLICY', targetRole: 'SALES', version: '1.0', description: 'Zero-tolerance policy prohibiting personal account payment collection.', isConfidential: false },
    ]);
  }

  seededOnce = true;
}
