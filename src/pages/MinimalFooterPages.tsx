import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Mail, MessageSquare, Phone } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { COMPANY_INFO } from '../lib/businessLogic';

const MinimalShell: React.FC<{ title: string; subtitle?: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => (
  <div className="min-h-screen flex flex-col bg-[#F4F7FB] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
    <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="mx-auto max-w-3xl px-5 py-3.5 flex items-center justify-between gap-4">
        <Link to="/staff/login" className="shrink-0">
          <BrandMark />
        </Link>
        <Link
          to="/staff/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Staff Login
        </Link>
      </div>
    </header>

    <main className="flex-1 mx-auto w-full max-w-3xl px-5 py-10">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>

    <footer className="py-6 text-center text-[11px] text-slate-500 space-y-1">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link to="/help-support" className="hover:text-blue-700">Help &amp; Support</Link>
        <span>·</span>
        <Link to="/contact" className="hover:text-blue-700">Contact Us</Link>
        <span>·</span>
        <Link to="/privacy-policy" className="hover:text-blue-700">Privacy Policy</Link>
        <span>·</span>
        <Link to="/terms" className="hover:text-blue-700">Terms &amp; Conditions</Link>
      </div>
      <p>FIXBYTE INDIA · © {new Date().getFullYear()} All rights reserved.</p>
    </footer>
  </div>
);

export const MinimalLegalPage: React.FC<{ slug: string; fallbackTitle: string }> = ({
  slug,
  fallbackTitle,
}) => {
  const [content, setContent] = useState<{ title: string; subtitle: string; bodyContent: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/public/cms/summary')
      .then((r) => r.json())
      .then((d) => {
        const page = (d.pages ?? []).find((p: { slug: string }) => p.slug === slug);
        if (page) setContent(page);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <MinimalShell title={content?.title ?? fallbackTitle} subtitle={content?.subtitle}>
      {loading ? (
        <p className="text-sm text-slate-500">Loading...</p>
      ) : (
        <div className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
          {content?.bodyContent || 'Official policy maintained by FIXBYTE INDIA administration.'}
        </div>
      )}
    </MinimalShell>
  );
};

export const MinimalSupportPage: React.FC = () => {
  const [faqs, setFaqs] = useState<Array<{ id: string; category: string; question: string; answer: string }>>([]);

  useEffect(() => {
    fetch('/api/public/cms/summary')
      .then((r) => r.json())
      .then((d) => setFaqs(d.faqs ?? []))
      .catch(() => {});
  }, []);

  return (
    <MinimalShell
      title="Help & Support"
      subtitle="Assistance for authorized FIXBYTE INDIA staff, partners, and administrators."
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs mb-8">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
          <MessageSquare className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <p className="font-semibold">WhatsApp Desk</p>
          <p className="text-slate-500 font-mono">+91 {COMPANY_INFO.whatsapp}</p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
          <Phone className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <p className="font-semibold">Secondary Line</p>
          <p className="text-slate-500 font-mono">+91 {COMPANY_INFO.secondaryContact}</p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
          <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <p className="font-semibold">Official Email</p>
          <p className="text-slate-500 break-all">{COMPANY_INFO.email}</p>
        </div>
      </div>

      {faqs.length > 0 && (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {faqs.map((f) => (
            <div key={f.id} className="py-4">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">{f.question}</p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{f.answer}</p>
            </div>
          ))}
        </div>
      )}
    </MinimalShell>
  );
};

export const MinimalContactPage: React.FC = () => {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', subject: 'Portal Support', message: '' });
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const res = await fetch('/api/public/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, sourcePage: '/contact' }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || 'Unable to submit message.');
      else setCode(d.enquiryCode);
    } catch {
      setErr('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <MinimalShell title="Contact Us" subtitle="Reach the FIXBYTE INDIA administration desk.">
      {code ? (
        <div className="py-8 text-center space-y-2">
          <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
          <p className="font-bold text-base">Message Sent</p>
          <p className="text-xs text-slate-500">Reference ID: <span className="font-mono font-bold">{code}</span></p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {err && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">{err}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required placeholder="Full Name *" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
            <input required placeholder="Mobile Number *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
          </div>
          <input type="email" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
          <textarea required rows={4} placeholder="How can we help you? *" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5" />
          <button type="submit" disabled={loading} className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            {loading ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      )}
    </MinimalShell>
  );
};
