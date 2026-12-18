import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail, Phone, MessageSquare, ShieldCheck, Globe, Layers, Users } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { COMPANY_INFO, formatINR, buildWhatsAppLink } from '../lib/businessLogic';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface PublicService {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  startingPricePaise: number;
  deliveryDays: number;
  gstPercent: number;
}

export const PublicSite: React.FC = () => {
  const [services, setServices] = useState<PublicService[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [setupCompleted, setSetupCompleted] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public/services')
      .then((r) => r.json())
      .then((data) => setServices(data.services ?? []))
      .catch(() => setLoadError('Unable to load the live service catalogue right now.'));

    fetch('/api/auth/setup-status')
      .then((r) => r.json())
      .then((data) => setSetupCompleted(Boolean(data.setupCompleted)))
      .catch(() => setSetupCompleted(true));
  }, []);

  const categories = ['All', ...Array.from(new Set(services.map((s) => s.category)))];
  const visibleServices =
    categoryFilter === 'All' ? services : services.filter((s) => s.category === categoryFilter);

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <BrandMark />
          </Link>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            <Link to="/about" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              About
            </Link>
            <Link to="/services" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Services
            </Link>
            <Link to="/products" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Products
            </Link>
            <Link to="/pricing" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Pricing
            </Link>
            <Link to="/careers" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Careers
            </Link>
            <Link to="/contact" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Contact
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={setupCompleted === false ? '/admin/initial-setup' : '/login'}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              {setupCompleted === false ? 'Initial Setup' : 'Portal Login'}
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split — crisp executive architecture */}
        <section className="mx-auto max-w-7xl px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400 tracking-wide mb-4">
                PAN-India Digital Agency · Enterprise Operations
              </p>
              <h1
                className="text-4xl lg:text-[3.25rem] font-bold tracking-tight leading-[1.08] text-slate-900 dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                Digital infrastructure built for Indian businesses to scale.
              </h1>
              <p className="mt-6 text-base lg:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                FIXBYTE INDIA delivers business websites, GST billing software, ERP platforms,
                Android applications, and brand design — coordinated by a verified nationwide
                sales and delivery network.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <a
                  href={buildWhatsAppLink(
                    COMPANY_INFO.whatsapp,
                    'Hello FIXBYTE INDIA, I would like to discuss a digital project for my business.',
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-4 h-4" aria-hidden="true" />
                  Request Project Quote
                </a>
                <Link
                  to="/staff/apply"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap"
                >
                  Join PAN-India Network
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <PWAInstallButton />
              </div>

              <div className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-6 max-w-lg">
                <div>
                  <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {services.length || 12}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Standardized services
                  </p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    100%
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Verified payment flow
                  </p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    22+
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    States supported
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[360px] lg:min-h-[480px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
              <img
                src="/src/assets/images/fixbyte_auth_architecture_1797620562142.jpg"
                alt="FIXBYTE INDIA modern corporate architecture"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-slate-950/10" />
              <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                <p className="text-xs font-medium text-blue-300">Official Operating Portal</p>
                <p className="mt-1 text-lg font-semibold leading-snug">
                  Role-isolated CRM, quotation governance, and project delivery workspace.
                </p>
                <p className="mt-2 text-xs text-slate-300">
                  Direct WhatsApp desk: +91 {COMPANY_INFO.whatsapp}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Live Service Catalogue */}
        <section id="services" className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Official Service Catalogue
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-xl">
                  Starting rates managed directly by FIXBYTE INDIA administration. Final quotations
                  include applicable GST and defined delivery terms.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      categoryFilter === cat
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {loadError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300 mb-6">
                {loadError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {visibleServices.map((srv, idx) => (
                <article
                  key={srv.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                      <span>{String(idx + 1).padStart(2, '0')}. {srv.category}</span>
                      <span className="tabular-nums">{srv.deliveryDays} days est.</span>
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {srv.name}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {srv.description}
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">Starting at</span>
                      <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatINR(srv.startingPricePaise)}
                      </p>
                    </div>
                    <a
                      href={buildWhatsAppLink(
                        COMPANY_INFO.whatsapp,
                        `Hello FIXBYTE INDIA, I am interested in ${srv.name} (starting ${formatINR(srv.startingPricePaise)}).`,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                    >
                      Enquire on WhatsApp
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Operating Standards */}
        <section id="operations" className="mx-auto max-w-7xl px-6 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-4">
              <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Built for transparent execution
              </h2>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Every customer quote, company payment, staff commission, and development project is
                tracked inside one governed system. Customers do not need a login portal — our
                authorized team coordinates delivery directly over verified email and WhatsApp.
              </p>
            </div>
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
              {[
                {
                  icon: ShieldCheck,
                  title: 'Strict Payment Governance',
                  desc: 'Payments go solely to official FIXBYTE INDIA accounts. Orders and commissions activate only after Finance verification.',
                },
                {
                  icon: Layers,
                  title: 'Service-Wise Commission Ledger',
                  desc: 'Frozen sale-time commission rates calculated strictly on eligible service amounts excluding GST and third-party expenses.',
                },
                {
                  icon: Users,
                  title: 'Nationwide Staff & Partner Network',
                  desc: 'Open applications across India with Admin approval, role-scoped CRM views, and versioned digital agreements.',
                },
                {
                  icon: Globe,
                  title: 'Dedicated Delivery Pipeline',
                  desc: 'Verified orders convert straight into assigned engineering projects with task checklists and QA handover tracking.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 bg-white dark:bg-slate-900"
                >
                  <item.icon className="w-5 h-5 text-blue-700 dark:text-blue-400 mb-3" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">{item.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Contact Strip */}
        <section id="contact" className="border-t border-slate-200 dark:border-slate-800 bg-slate-900 text-white py-16">
          <div className="mx-auto max-w-7xl px-6 grid grid-cols-1 md:grid-cols-3 gap-8 items-center">
            <div>
              <BrandMark darkText={false} />
              <p className="mt-3 text-sm text-slate-300">
                Internal Business Operating System for authorized staff, managers, partners, and developers.
              </p>
            </div>
            <div className="space-y-2.5 text-sm text-slate-200">
              <div className="flex items-center gap-2.5">
                <MessageSquare className="w-4 h-4 text-blue-400" aria-hidden="true" />
                <span>WhatsApp: +91 {COMPANY_INFO.whatsapp}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-blue-400" aria-hidden="true" />
                <span>Secondary: +91 {COMPANY_INFO.secondaryContact}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-blue-400" aria-hidden="true" />
                <span>{COMPANY_INFO.email}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 md:justify-end">
              <Link
                to="/staff/apply"
                className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 transition-colors"
              >
                Apply to Join
              </Link>
              <Link
                to="/admin/login"
                className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
              >
                Open Staff Portal
              </Link>
            </div>
          </div>
          <div className="mx-auto max-w-7xl px-6 mt-12 pt-6 border-t border-slate-800 flex flex-wrap justify-between gap-4 text-xs text-slate-400">
            <span>© {new Date().getFullYear()} FIXBYTE INDIA. All rights reserved.</span>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/portfolio" className="hover:text-white">Portfolio</Link>
              <Link to="/blog" className="hover:text-white">Blog</Link>
              <Link to="/faq" className="hover:text-white">FAQ</Link>
              <Link to="/privacy-policy" className="hover:text-white">Privacy</Link>
              <Link to="/terms" className="hover:text-white">Terms</Link>
              <Link to="/refund-policy" className="hover:text-white">Refunds</Link>
              <Link to="/staff/login" className="hover:text-white">Staff</Link>
              <Link to="/admin/login" className="hover:text-white">Admin</Link>
              <Link to="/super-admin/login" className="hover:text-white">Super Admin</Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
