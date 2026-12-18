import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Mail,
  MessageSquare,
  Phone,
  ShieldCheck,
  UserCog,
  Users,
  Lock,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { COMPANY_INFO, formatINR, buildWhatsAppLink } from '../lib/businessLogic';

interface CmsSummary {
  pages: Array<{ slug: string; title: string; subtitle: string; bodyContent: string }>;
  portfolio: Array<{ id: string; title: string; clientName: string; category: string; summary: string; outcome: string | null }>;
  blogPosts: Array<{ id: string; title: string; category: string; excerpt: string; content: string; authorName: string; publishedAt: string }>;
  faqs: Array<{ id: string; category: string; question: string; answer: string }>;
  testimonials: Array<{ id: string; clientName: string; companyName: string; roleTitle: string; quote: string; rating: number }>;
  jobs: Array<{ id: string; jobCode: string; title: string; department: string; location: string; salaryInfo: string; description: string }>;
  services: Array<{ id: string; code: string; name: string; category: string; description: string; startingPricePaise: number; deliveryDays: number; gstPercent: number }>;
  products: Array<{ id: string; code: string; name: string; categoryName: string; shortDescription: string | null; description: string; basePricePaise: number; gstPercent: number }>;
}

const PublicShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();

  useEffect(() => {
    fetch('/api/public/track-visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pagePath: location.pathname,
        source: new URLSearchParams(location.search).get('utm_source') || 'Direct',
        referrer: document.referrer || undefined,
      }),
    }).catch(() => {});
  }, [location.pathname, location.search]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 py-4">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <BrandMark />
          </Link>
          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            <Link to="/about" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap">About</Link>
            <Link to="/services" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap">Services</Link>
            <Link to="/products" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap">Products</Link>
            <Link to="/pricing" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap">Pricing</Link>
            <Link to="/portfolio" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap">Portfolio</Link>
            <Link to="/careers" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap">Careers</Link>
            <Link to="/faq" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap">FAQ</Link>
            <Link to="/contact" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap">Contact</Link>
          </nav>
          <div className="flex items-center gap-2.5 shrink-0">
            <Link to="/quote" className="hidden sm:inline-flex rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-900 whitespace-nowrap">
              Get Quote
            </Link>
            <Link to="/login" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap">
              Portal Login
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-300 py-14">
        <div className="mx-auto max-w-7xl px-6 grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
          <div>
            <BrandMark darkText={false} />
            <p className="mt-3 text-slate-400 leading-relaxed">
              PAN-India Digital Agency delivering websites, GST billing software, ERP platforms,
              and mobile applications.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-white">Company</p>
            <div className="flex flex-col gap-1.5">
              <Link to="/about" className="hover:text-white">About Us</Link>
              <Link to="/portfolio" className="hover:text-white">Portfolio</Link>
              <Link to="/blog" className="hover:text-white">Blog & Insights</Link>
              <Link to="/careers" className="hover:text-white">Careers</Link>
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-white">Solutions & Legal</p>
            <div className="flex flex-col gap-1.5">
              <Link to="/services" className="hover:text-white">Services</Link>
              <Link to="/products" className="hover:text-white">Products</Link>
              <Link to="/pricing" className="hover:text-white">Pricing</Link>
              <Link to="/privacy-policy" className="hover:text-white">Privacy Policy</Link>
              <Link to="/terms" className="hover:text-white">Terms of Service</Link>
              <Link to="/refund-policy" className="hover:text-white">Refund Policy</Link>
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-white">Contact</p>
            <p className="flex items-center gap-2"><MessageSquare className="w-3.5 h-3.5 text-blue-400" /> +91 {COMPANY_INFO.whatsapp}</p>
            <p className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-blue-400" /> +91 {COMPANY_INFO.secondaryContact}</p>
            <p className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-blue-400" /> {COMPANY_INFO.email}</p>
          </div>
        </div>
        <div className="mx-auto max-w-7xl px-6 mt-10 pt-6 border-t border-slate-800 flex flex-wrap justify-between gap-4 text-[11px] text-slate-400">
          <span>© {new Date().getFullYear()} FIXBYTE INDIA. All rights reserved.</span>
          <div className="flex items-center gap-4">
            <Link to="/staff/login" className="hover:text-white">Staff Login</Link>
            <Link to="/admin/login" className="hover:text-white">Admin Login</Link>
            <Link to="/super-admin/login" className="hover:text-white">Super Admin</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

function useCmsSummary() {
  const [data, setData] = useState<CmsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetch('/api/public/cms/summary')
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  return { data, loading };
}

export const CmsTextPage: React.FC<{ slug: string; fallbackTitle: string }> = ({ slug, fallbackTitle }) => {
  const { data, loading } = useCmsSummary();
  const page = data?.pages.find((p) => p.slug === slug);

  return (
    <PublicShell>
      <section className="mx-auto max-w-4xl px-6 py-16 lg:py-20">
        {loading ? (
          <p className="text-sm text-slate-500">Loading page...</p>
        ) : (
          <>
            <h1 className="text-3xl lg:text-4xl font-bold tracking-tight">{page?.title ?? fallbackTitle}</h1>
            {page?.subtitle && <p className="mt-3 text-lg text-slate-600 dark:text-slate-400">{page.subtitle}</p>}
            <div className="mt-8 space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
              {page?.bodyContent || 'Content managed directly through the FIXBYTE INDIA Super Admin Control Center.'}
            </div>
          </>
        )}
      </section>
    </PublicShell>
  );
};

export const PublicCatalogPage: React.FC<{ mode: 'services' | 'products' | 'pricing' }> = ({ mode }) => {
  const { data, loading } = useCmsSummary();

  return (
    <PublicShell>
      <section className="mx-auto max-w-7xl px-6 py-16">
        <div className="max-w-2xl mb-10">
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight">
            {mode === 'products' ? 'Products & Software Platforms' : mode === 'pricing' ? 'Transparent Starting Pricing' : 'Digital Services'}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Official rates synced live from FIXBYTE INDIA master administration. Applicable GST and custom scope terms apply.
          </p>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Loading live catalogue...</p>
        ) : (
          <div className="space-y-12">
            {(mode === 'products' || mode === 'pricing') && (
              <div>
                <h2 className="text-lg font-bold mb-4">Products ({data?.products.length ?? 0})</h2>
                {(!data?.products || data.products.length === 0) ? (
                  <p className="text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
                    No public software products published yet. Contact us for custom builds.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {data.products.map((p) => (
                      <article key={p.id} className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-6">
                        <div>
                          <p className="text-xs text-blue-700 dark:text-blue-400 font-medium">{p.categoryName}</p>
                          <h3 className="mt-1 text-lg font-bold">{p.name}</h3>
                          <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{p.shortDescription || p.description}</p>
                        </div>
                        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                          <span className="text-xl font-bold font-mono tabular-nums">{formatINR(p.basePricePaise)}</span>
                          <Link to="/quote" className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">
                            Request Quote
                          </Link>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(mode === 'services' || mode === 'pricing') && (
              <div>
                <h2 className="text-lg font-bold mb-4">Official Services ({data?.services.length ?? 0})</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {(data?.services ?? []).map((s) => (
                    <article key={s.id} className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-6">
                      <div>
                        <div className="flex justify-between text-xs text-slate-500">
                          <span>{s.category}</span>
                          <span>{s.deliveryDays} days est.</span>
                        </div>
                        <h3 className="mt-1 text-lg font-bold">{s.name}</h3>
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{s.description}</p>
                      </div>
                      <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <div>
                          <span className="text-[11px] text-slate-500">Starting at</span>
                          <p className="text-xl font-bold font-mono tabular-nums">{formatINR(s.startingPricePaise)}</p>
                        </div>
                        <a
                          href={buildWhatsAppLink(COMPANY_INFO.whatsapp, `Hi FIXBYTE INDIA, I am interested in ${s.name}.`)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          WhatsApp Desk
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </PublicShell>
  );
};

export const PublicPortfolioPage: React.FC = () => {
  const { data, loading } = useCmsSummary();
  return (
    <PublicShell>
      <section className="mx-auto max-w-7xl px-6 py-16 space-y-12">
        <div>
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight">Portfolio & Delivered Projects</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Verified work published directly from FIXBYTE INDIA operations.
          </p>
        </div>
        {loading ? (
          <p className="text-sm text-slate-500">Loading portfolio...</p>
        ) : (!data?.portfolio || data.portfolio.length === 0) ? (
          <p className="text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
            Case studies will appear here as soon as they are published by administration.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.portfolio.map((item) => (
              <article key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-2">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">{item.category}</p>
                <h2 className="text-lg font-bold">{item.title}</h2>
                <p className="text-xs text-slate-500">Client: {item.clientName}</p>
                <p className="text-sm text-slate-600 dark:text-slate-300">{item.summary}</p>
                {item.outcome && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 pt-2">{item.outcome}</p>}
              </article>
            ))}
          </div>
        )}

        {data?.testimonials && data.testimonials.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold mb-6">Verified Client Testimonials</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {data.testimonials.map((t) => (
                <blockquote key={t.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-sm">
                  <p className="text-slate-700 dark:text-slate-300">&ldquo;{t.quote}&rdquo;</p>
                  <footer className="mt-4 text-xs text-slate-500">
                    <strong className="text-slate-900 dark:text-white">{t.clientName}</strong> · {t.roleTitle}, {t.companyName}
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        )}
      </section>
    </PublicShell>
  );
};

export const PublicFaqPage: React.FC = () => {
  const { data, loading } = useCmsSummary();
  return (
    <PublicShell>
      <section className="mx-auto max-w-4xl px-6 py-16">
        <h1 className="text-3xl lg:text-4xl font-bold tracking-tight">Frequently Asked Questions</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Clear answers about pricing, governance, payments, and project delivery.
        </p>
        <div className="mt-10 divide-y divide-slate-200 dark:divide-slate-800">
          {loading ? (
            <p className="text-sm text-slate-500 py-6">Loading FAQs...</p>
          ) : (data?.faqs ?? []).map((f) => (
            <div key={f.id} className="py-5">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">{f.category}</p>
              <h2 className="mt-1 text-base font-semibold">{f.question}</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{f.answer}</p>
            </div>
          ))}
        </div>
      </section>
    </PublicShell>
  );
};

export const PublicBlogPage: React.FC = () => {
  const { data, loading } = useCmsSummary();
  return (
    <PublicShell>
      <section className="mx-auto max-w-5xl px-6 py-16">
        <h1 className="text-3xl lg:text-4xl font-bold tracking-tight">Blog & Insights</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Updates and guides from the FIXBYTE INDIA team.</p>
        <div className="mt-10 space-y-6">
          {loading ? (
            <p className="text-sm text-slate-500">Loading articles...</p>
          ) : (!data?.blogPosts || data.blogPosts.length === 0) ? (
            <p className="text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
              No articles published yet.
            </p>
          ) : data.blogPosts.map((post) => (
            <article key={post.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-6">
              <p className="text-xs text-blue-700 dark:text-blue-400 font-medium">
                {post.category} · {new Date(post.publishedAt).toLocaleDateString('en-IN')}
              </p>
              <h2 className="mt-1 text-xl font-bold">{post.title}</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{post.excerpt}</p>
              <p className="mt-4 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">{post.content}</p>
            </article>
          ))}
        </div>
      </section>
    </PublicShell>
  );
};

export const PublicEnquiryPage: React.FC<{ isQuote?: boolean }> = ({ isQuote = false }) => {
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    companyName: '',
    serviceInterest: '',
    budgetText: '',
    subject: isQuote ? 'Project Quotation Request' : 'General Enquiry',
    message: '',
    whatsappConsent: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/public/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, sourcePage: isQuote ? '/quote' : '/contact' }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Could not submit enquiry.');
        return;
      }
      setCode(d.enquiryCode);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicShell>
      <section className="mx-auto max-w-5xl px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-4">
          <h1 className="text-3xl font-bold tracking-tight">
            {isQuote ? 'Request a Project Quote' : 'Contact FIXBYTE INDIA'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Share your requirements and our team will respond directly over email or WhatsApp.
          </p>
          <div className="space-y-2.5 pt-4 text-sm">
            <p className="flex items-center gap-2.5"><MessageSquare className="w-4 h-4 text-blue-700" /> WhatsApp: +91 {COMPANY_INFO.whatsapp}</p>
            <p className="flex items-center gap-2.5"><Phone className="w-4 h-4 text-blue-700" /> Secondary: +91 {COMPANY_INFO.secondaryContact}</p>
            <p className="flex items-center gap-2.5"><Mail className="w-4 h-4 text-blue-700" /> {COMPANY_INFO.email}</p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          {code ? (
            <div className="text-center py-8 space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h2 className="text-xl font-bold">Enquiry Received</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Reference code: <strong className="font-mono">{code}</strong>
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">{error}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="Full Name *" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
                <input required placeholder="Mobile / WhatsApp Number *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
                <input type="email" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
                <input placeholder="Business / Company Name" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
                <input placeholder="Service or Product Interest" value={form.serviceInterest} onChange={(e) => setForm({ ...form, serviceInterest: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
                {isQuote && (
                  <input placeholder="Approx. Budget (₹)" value={form.budgetText} onChange={(e) => setForm({ ...form, budgetText: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
                )}
              </div>
              <textarea required rows={4} placeholder="Describe your requirement *" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
              <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                <input type="checkbox" checked={form.whatsappConsent} onChange={(e) => setForm({ ...form, whatsappConsent: e.target.checked })} className="accent-blue-700" />
                I consent to receive updates about this enquiry on WhatsApp.
              </label>
              <button type="submit" disabled={submitting} className="w-full rounded-lg bg-blue-700 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
                {submitting ? 'Submitting...' : isQuote ? 'Submit Quote Request' : 'Send Enquiry'}
              </button>
            </form>
          )}
        </div>
      </section>
    </PublicShell>
  );
};

export const PublicCareersPage: React.FC = () => {
  const { data } = useCmsSummary();
  const [form, setForm] = useState({ jobId: '', fullName: '', email: '', phone: '', location: '', experience: '', skills: '', resumeUrl: '', coverNote: '' });
  const [appCode, setAppCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/public/job-applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Could not submit application.');
      return;
    }
    setAppCode(d.appCode);
  };

  return (
    <PublicShell>
      <section className="mx-auto max-w-6xl px-6 py-16 space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl lg:text-4xl font-bold tracking-tight">Careers at FIXBYTE INDIA</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Join our PAN-India sales, engineering, design, and customer operations network.
            </p>
          </div>
          <Link to="/staff/apply" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-900">
            Sales Partner Onboarding <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-4">
            <h2 className="text-lg font-bold">Open Positions ({data?.jobs.length ?? 0})</h2>
            {(!data?.jobs || data.jobs.length === 0) ? (
              <p className="text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6">
                Open applications are welcome using the form. You can also submit a partner application via{' '}
                <Link to="/staff/apply" className="text-blue-700 hover:underline">/staff/apply</Link>.
              </p>
            ) : data.jobs.map((job) => (
              <div key={job.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-1.5">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">{job.department} · {job.location}</p>
                <h3 className="text-base font-bold">{job.title}</h3>
                <p className="text-xs text-slate-500">{job.salaryInfo}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">{job.description}</p>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, jobId: job.id }))}
                  className="mt-2 text-xs font-semibold text-blue-700 hover:underline"
                >
                  Apply for this role →
                </button>
              </div>
            ))}
          </div>

          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-lg font-bold mb-4">Submit Application</h2>
            {appCode ? (
              <div className="py-8 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <p className="font-bold">Application Submitted</p>
                <p className="text-xs text-slate-500">Reference: <span className="font-mono font-bold">{appCode}</span></p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3 text-xs">
                {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">{error}</div>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input required placeholder="Full Name *" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <input required type="email" placeholder="Email *" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <input required placeholder="Phone *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <input required placeholder="City / State *" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <input required placeholder="Experience (e.g. 2 years) *" value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <input required placeholder="Key Skills *" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <input placeholder="Resume / Portfolio URL (optional)" value={form.resumeUrl} onChange={(e) => setForm({ ...form, resumeUrl: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <textarea rows={3} placeholder="Short note about why you want to join" value={form.coverNote} onChange={(e) => setForm({ ...form, coverNote: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <button type="submit" className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800">
                  Submit Application
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </PublicShell>
  );
};

export const PortalSelectorPage: React.FC = () => (
  <PublicShell>
    <section className="mx-auto max-w-4xl px-6 py-20">
      <div className="text-center mb-12">
        <h1 className="text-3xl font-bold tracking-tight">FIXBYTE INDIA Internal Sign In</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Select your authorized portal. Each access tier uses strictly isolated server authentication.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link to="/staff/login" className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 hover:border-blue-600 transition-colors space-y-3">
          <Users className="w-6 h-6 text-blue-700 dark:text-blue-400" />
          <h2 className="text-lg font-bold">Staff & Partners</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Sales Executives, Partners, Support Executives, Developers, and Designers.
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
            Staff Login <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </Link>

        <Link to="/admin/login" className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 hover:border-blue-600 transition-colors space-y-3">
          <UserCog className="w-6 h-6 text-blue-700 dark:text-blue-400" />
          <h2 className="text-lg font-bold">Admin & Managers</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Authorized Admins, Sales, Finance, Operations, Project, and HR Managers.
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
            Admin Login <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </Link>

        <Link to="/super-admin/login" className="rounded-xl border border-slate-900 bg-[#0B192C] text-white p-6 hover:bg-slate-900 transition-colors space-y-3">
          <Lock className="w-6 h-6 text-blue-400" />
          <h2 className="text-lg font-bold">Super Admin</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Exclusive Founder Control Center. Google OAuth + mandatory MFA required.
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-300">
            Founder Access <ShieldCheck className="w-3.5 h-3.5" />
          </span>
        </Link>
      </div>
    </section>
  </PublicShell>
);
