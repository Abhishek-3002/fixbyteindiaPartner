import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Plus, Globe, FileText, Briefcase, Inbox, Megaphone } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../lib/businessLogic';

type CmsMode = 'website' | 'content' | 'careers' | 'enquiries' | 'marketing';

export const SuperAdminCmsModules: React.FC<{ mode: CmsMode }> = ({ mode }) => {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // CMS state
  const [pages, setPages] = useState<Array<{ slug: string; title: string; subtitle: string; bodyContent: string; seoTitle: string; seoDescription: string; isPublished: boolean }>>([]);
  const [selectedSlug, setSelectedSlug] = useState('home');
  const [pageDraft, setPageDraft] = useState({ title: '', subtitle: '', bodyContent: '', seoTitle: '', seoDescription: '' });

  const [portfolio, setPortfolio] = useState<Array<{ id: string; title: string; clientName: string; category: string; summary: string }>>([]);
  const [blogPosts, setBlogPosts] = useState<Array<{ id: string; title: string; category: string; excerpt: string; publishedAt: string }>>([]);
  const [faqs, setFaqs] = useState<Array<{ id: string; category: string; question: string; answer: string }>>([]);
  const [testimonials, setTestimonials] = useState<Array<{ id: string; clientName: string; companyName: string; quote: string; rating: number }>>([]);

  // Careers
  const [jobs, setJobs] = useState<Array<{ id: string; jobCode: string; title: string; department: string; location: string; salaryInfo: string; isOpen: boolean }>>([]);
  const [jobApps, setJobApps] = useState<Array<{ id: string; appCode: string; fullName: string; email: string; phone: string; location: string; experience: string; status: string }>>([]);
  const [inviteOut, setInviteOut] = useState<string | null>(null);

  // Enquiries
  const [enquiries, setEnquiries] = useState<Array<{ id: string; enquiryCode: string; fullName: string; phone: string; email: string | null; subject: string; serviceInterest: string | null; message: string; sourcePage: string; status: string; createdAt: string }>>([]);

  // Marketing
  const [coupons, setCoupons] = useState<Array<{ id: string; code: string; title: string; discountType: string; discountValue: number; usageLimit: number; usedCount: number }>>([]);
  const [campaigns, setCampaigns] = useState<Array<{ id: string; name: string; channel: string; sourceTag: string; offerText: string; budgetPaise: number }>>([]);

  // Forms
  const [portfolioForm, setPortfolioForm] = useState({ title: '', clientName: '', category: 'Web Development', summary: '', outcome: '' });
  const [blogForm, setBlogForm] = useState({ title: '', category: 'Insights', excerpt: '', content: '' });
  const [faqForm, setFaqForm] = useState({ category: 'General', question: '', answer: '' });
  const [testiForm, setTestiForm] = useState({ clientName: '', companyName: '', roleTitle: 'Founder', quote: '', rating: '5' });
  const [jobForm, setJobForm] = useState({ title: '', department: 'Sales', location: 'Remote / PAN India', salaryInfo: 'Fixed + Incentives', description: '' });
  const [couponForm, setCouponForm] = useState({ code: '', title: '', discountType: 'PERCENT', discountValue: '10', minOrderRupees: '0', maxDiscountRupees: '5000' });
  const [campaignForm, setCampaignForm] = useState({ name: '', channel: 'WhatsApp', sourceTag: '', offerText: '', budgetRupees: '0' });

  const loadData = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      if (mode === 'website' || mode === 'content') {
        const res = await apiFetch('/api/super-admin/cms');
        if (res.ok) {
          const d = await res.json();
          const p = d.pages ?? [];
          setPages(p);
          const match = p.find((x: { slug: string }) => x.slug === selectedSlug) ?? p[0];
          if (match) {
            setPageDraft({
              title: match.title ?? '',
              subtitle: match.subtitle ?? '',
              bodyContent: match.bodyContent ?? '',
              seoTitle: match.seoTitle ?? '',
              seoDescription: match.seoDescription ?? '',
            });
          }
          setPortfolio(d.portfolio ?? []);
          setBlogPosts(d.blogPosts ?? []);
          setFaqs(d.faqs ?? []);
          setTestimonials(d.testimonials ?? []);
        }
      } else if (mode === 'careers') {
        const res = await apiFetch('/api/super-admin/recruitment');
        if (res.ok) {
          const d = await res.json();
          setJobs(d.jobs ?? []);
          setJobApps(d.applications ?? []);
        }
      } else if (mode === 'enquiries') {
        const res = await apiFetch('/api/super-admin/enquiries');
        if (res.ok) {
          const d = await res.json();
          setEnquiries(d.enquiries ?? []);
        }
      } else if (mode === 'marketing') {
        const res = await apiFetch('/api/super-admin/marketing');
        if (res.ok) {
          const d = await res.json();
          setCoupons(d.coupons ?? []);
          setCampaigns(d.campaigns ?? []);
        }
      }
    } catch {
      setErr('Unable to load module data.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, mode, selectedSlug]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectPage = (slug: string) => {
    setSelectedSlug(slug);
    const match = pages.find((x) => x.slug === slug);
    setPageDraft({
      title: match?.title ?? '',
      subtitle: match?.subtitle ?? '',
      bodyContent: match?.bodyContent ?? '',
      seoTitle: match?.seoTitle ?? '',
      seoDescription: match?.seoDescription ?? '',
    });
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await apiFetch(`/api/super-admin/cms/pages/${selectedSlug}`, {
      method: 'PUT',
      body: JSON.stringify(pageDraft),
    });
    if (res.ok) {
      setMsg(`Saved CMS page "/${selectedSlug}".`);
      await loadData();
    } else {
      setErr('Failed to save CMS page.');
    }
  };

  const postJson = async (url: string, body: unknown, successText: string, reset?: () => void) => {
    setMsg(null);
    setErr(null);
    const res = await apiFetch(url, { method: 'POST', body: JSON.stringify(body) });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Action failed.');
      return;
    }
    setMsg(successText);
    reset?.();
    await loadData();
  };

  const handleAppDecision = async (id: string, status: string) => {
    setMsg(null);
    setInviteOut(null);
    const res = await apiFetch(`/api/super-admin/recruitment/applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, roleCode: 'SALES_PARTNER' }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Failed to update application.');
      return;
    }
    setMsg(`Candidate marked ${status}.`);
    if (d.inviteLink) {
      setInviteOut(`${window.location.origin}${d.inviteLink}`);
    }
    await loadData();
  };

  const handleEnquiryStatus = async (id: string, status: string) => {
    const res = await apiFetch(`/api/super-admin/enquiries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setMsg(`Enquiry status updated to ${status}.`);
      await loadData();
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-500 py-8">Loading module records...</p>;
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
          {err}
        </div>
      )}
      {inviteOut && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3 text-xs">
          <p className="font-semibold text-blue-900 dark:text-blue-200">Generated Onboarding Invite Link:</p>
          <p className="mt-1 font-mono break-all select-all">{inviteOut}</p>
        </div>
      )}

      {mode === 'website' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5">
            <div className="flex items-center gap-2 mb-3">
              <Globe className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h2 className="text-sm font-semibold">Public Pages</h2>
            </div>
            {['home', 'about', 'privacy-policy', 'terms', 'refund-policy'].map((slug) => (
              <button
                key={slug}
                type="button"
                onClick={() => selectPage(slug)}
                className={`w-full text-left rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  selectedSlug === slug
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                /{slug === 'home' ? '' : slug}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleSavePage}
            className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-semibold">Edit CMS Page: /{selectedSlug === 'home' ? '' : selectedSlug}</h3>
            <div>
              <label className="block font-medium mb-1">Page Title</label>
              <input
                required
                value={pageDraft.title}
                onChange={(e) => setPageDraft({ ...pageDraft, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Subtitle / Lead Copy</label>
              <input
                value={pageDraft.subtitle}
                onChange={(e) => setPageDraft({ ...pageDraft, subtitle: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Body Content</label>
              <textarea
                rows={7}
                value={pageDraft.bodyContent}
                onChange={(e) => setPageDraft({ ...pageDraft, bodyContent: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                placeholder="SEO Title"
                value={pageDraft.seoTitle}
                onChange={(e) => setPageDraft({ ...pageDraft, seoTitle: e.target.value })}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <input
                placeholder="SEO Description"
                value={pageDraft.seoDescription}
                onChange={(e) => setPageDraft({ ...pageDraft, seoDescription: e.target.value })}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">
              Publish Changes
            </button>
          </form>
        </div>
      )}

      {mode === 'content' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h3 className="text-sm font-semibold">Portfolio Case Studies ({portfolio.length})</h3>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postJson('/api/super-admin/cms/portfolio', portfolioForm, 'Portfolio project published.', () =>
                  setPortfolioForm({ title: '', clientName: '', category: 'Web Development', summary: '', outcome: '' }),
                );
              }}
              className="space-y-2"
            >
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Project Title" value={portfolioForm.title} onChange={(e) => setPortfolioForm({ ...portfolioForm, title: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input required placeholder="Client Name" value={portfolioForm.clientName} onChange={(e) => setPortfolioForm({ ...portfolioForm, clientName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <textarea required rows={2} placeholder="Project summary" value={portfolioForm.summary} onChange={(e) => setPortfolioForm({ ...portfolioForm, summary: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white">
                <Plus className="w-3.5 h-3.5" /> Add Case Study
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
              {portfolio.map((p) => (
                <div key={p.id} className="py-2">
                  <p className="font-semibold">{p.title} · <span className="text-slate-500">{p.clientName}</span></p>
                  <p className="text-slate-500">{p.summary}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Blog & Insights ({blogPosts.length})</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postJson('/api/super-admin/cms/blog', blogForm, 'Blog article published.', () =>
                  setBlogForm({ title: '', category: 'Insights', excerpt: '', content: '' }),
                );
              }}
              className="space-y-2"
            >
              <input required placeholder="Article Title" value={blogForm.title} onChange={(e) => setBlogForm({ ...blogForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder="Short Excerpt" value={blogForm.excerpt} onChange={(e) => setBlogForm({ ...blogForm, excerpt: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <textarea required rows={2} placeholder="Full article content" value={blogForm.content} onChange={(e) => setBlogForm({ ...blogForm, content: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white">
                <Plus className="w-3.5 h-3.5" /> Publish Post
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
              {blogPosts.map((b) => (
                <div key={b.id} className="py-2">
                  <p className="font-semibold">{b.title}</p>
                  <p className="text-slate-500">{b.excerpt}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">FAQs ({faqs.length})</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postJson('/api/super-admin/cms/faqs', faqForm, 'FAQ item added.', () =>
                  setFaqForm({ category: 'General', question: '', answer: '' }),
                );
              }}
              className="space-y-2"
            >
              <input required placeholder="Question" value={faqForm.question} onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <textarea required rows={2} placeholder="Answer" value={faqForm.answer} onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white">
                <Plus className="w-3.5 h-3.5" /> Add FAQ
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {faqs.map((f) => (
                <div key={f.id} className="py-2">
                  <p className="font-semibold">{f.question}</p>
                  <p className="text-slate-500">{f.answer}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Verified Client Testimonials ({testimonials.length})</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postJson('/api/super-admin/cms/testimonials', testiForm, 'Verified testimonial added.', () =>
                  setTestiForm({ clientName: '', companyName: '', roleTitle: 'Founder', quote: '', rating: '5' }),
                );
              }}
              className="space-y-2"
            >
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Client Name" value={testiForm.clientName} onChange={(e) => setTestiForm({ ...testiForm, clientName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input required placeholder="Company Name" value={testiForm.companyName} onChange={(e) => setTestiForm({ ...testiForm, companyName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <textarea required rows={2} placeholder="Verified client quote" value={testiForm.quote} onChange={(e) => setTestiForm({ ...testiForm, quote: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white">
                <Plus className="w-3.5 h-3.5" /> Add Testimonial
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {testimonials.map((t) => (
                <div key={t.id} className="py-2">
                  <p className="italic text-slate-700 dark:text-slate-300">&ldquo;{t.quote}&rdquo;</p>
                  <p className="text-slate-500 mt-0.5">— {t.clientName}, {t.companyName}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {mode === 'careers' && (
        <div className="space-y-6 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void postJson('/api/super-admin/recruitment/jobs', jobForm, 'Job opening published to /careers.', () =>
                setJobForm({ title: '', department: 'Sales', location: 'Remote / PAN India', salaryInfo: 'Fixed + Incentives', description: '' }),
              );
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h2 className="text-sm font-semibold">Post Job Opening ({jobs.length})</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input required placeholder="Job Title" value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder="Department" value={jobForm.department} onChange={(e) => setJobForm({ ...jobForm, department: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input placeholder="Location" value={jobForm.location} onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input placeholder="Compensation" value={jobForm.salaryInfo} onChange={(e) => setJobForm({ ...jobForm, salaryInfo: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <textarea required rows={2} placeholder="Role responsibilities and eligibility" value={jobForm.description} onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">
              <Plus className="w-3.5 h-3.5" /> Publish Role
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Candidate Applications ({jobApps.length})</h3>
            </div>
            {jobApps.length === 0 ? (
              <p className="p-8 text-center text-slate-500">No job applications received yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Candidate</th>
                      <th className="px-4 py-3">Location / Exp</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {jobApps.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-3 font-mono">{a.appCode}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{a.fullName}</p>
                          <p className="text-slate-500">{a.email} · {a.phone}</p>
                        </td>
                        <td className="px-4 py-3">{a.location} · {a.experience}</td>
                        <td className="px-4 py-3 font-semibold">{a.status}</td>
                        <td className="px-4 py-3 space-x-2">
                          <button type="button" onClick={() => handleAppDecision(a.id, 'SHORTLISTED')} className="text-blue-700 hover:underline font-medium">Shortlist</button>
                          <button type="button" onClick={() => handleAppDecision(a.id, 'APPROVED')} className="text-emerald-700 hover:underline font-medium">Approve & Invite</button>
                          <button type="button" onClick={() => handleAppDecision(a.id, 'REJECTED')} className="text-red-600 hover:underline font-medium">Reject</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {mode === 'enquiries' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden text-xs">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <Inbox className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Public Website Enquiries ({enquiries.length})</h2>
          </div>
          {enquiries.length === 0 ? (
            <p className="p-8 text-center text-slate-500">No public enquiries submitted yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Subject / Interest</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {enquiries.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-3 font-mono">{e.enquiryCode}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{e.fullName}</p>
                        <p className="text-slate-500">{e.phone}{e.email ? ` · ${e.email}` : ''}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{e.subject}</p>
                        <p className="text-slate-500 truncate max-w-xs">{e.message}</p>
                      </td>
                      <td className="px-4 py-3">{e.sourcePage}</td>
                      <td className="px-4 py-3 font-semibold">{e.status}</td>
                      <td className="px-4 py-3 space-x-2">
                        <button type="button" onClick={() => handleEnquiryStatus(e.id, 'CONTACTED')} className="text-blue-700 hover:underline">Contacted</button>
                        <button type="button" onClick={() => handleEnquiryStatus(e.id, 'CONVERTED')} className="text-emerald-700 hover:underline">Converted</button>
                        <button type="button" onClick={() => handleEnquiryStatus(e.id, 'CLOSED')} className="text-slate-500 hover:underline">Close</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {mode === 'marketing' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h3 className="text-sm font-semibold">Discount Coupons ({coupons.length})</h3>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postJson('/api/super-admin/marketing/coupons', couponForm, 'Coupon created.', () =>
                  setCouponForm({ code: '', title: '', discountType: 'PERCENT', discountValue: '10', minOrderRupees: '0', maxDiscountRupees: '5000' }),
                );
              }}
              className="grid grid-cols-2 gap-2"
            >
              <input required placeholder="Code (e.g. LAUNCH10)" value={couponForm.code} onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder="Title" value={couponForm.title} onChange={(e) => setCouponForm({ ...couponForm, title: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <select value={couponForm.discountType} onChange={(e) => setCouponForm({ ...couponForm, discountType: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="PERCENT">Percentage (%)</option>
                <option value="FLAT">Flat (₹)</option>
              </select>
              <input required type="number" placeholder="Value" value={couponForm.discountValue} onChange={(e) => setCouponForm({ ...couponForm, discountValue: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="col-span-2 rounded-lg bg-blue-700 py-2 font-semibold text-white">Create Coupon</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
              {coupons.map((c) => (
                <div key={c.id} className="py-2 flex justify-between">
                  <div>
                    <p className="font-mono font-bold">{c.code}</p>
                    <p className="text-slate-500">{c.title}</p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {c.discountType === 'FLAT' ? formatINR(c.discountValue) : `${c.discountValue}% OFF`} · {c.usedCount}/{c.usageLimit}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Campaigns & Lead Sources ({campaigns.length})</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postJson('/api/super-admin/marketing/campaigns', campaignForm, 'Campaign created.', () =>
                  setCampaignForm({ name: '', channel: 'WhatsApp', sourceTag: '', offerText: '', budgetRupees: '0' }),
                );
              }}
              className="grid grid-cols-2 gap-2"
            >
              <input required placeholder="Campaign Name" value={campaignForm.name} onChange={(e) => setCampaignForm({ ...campaignForm, name: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input placeholder="Channel" value={campaignForm.channel} onChange={(e) => setCampaignForm({ ...campaignForm, channel: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input placeholder="UTM / Source Tag" value={campaignForm.sourceTag} onChange={(e) => setCampaignForm({ ...campaignForm, sourceTag: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input type="number" placeholder="Budget (₹)" value={campaignForm.budgetRupees} onChange={(e) => setCampaignForm({ ...campaignForm, budgetRupees: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="col-span-2 rounded-lg bg-slate-900 dark:bg-blue-700 py-2 font-semibold text-white">Launch Campaign Record</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
              {campaigns.map((c) => (
                <div key={c.id} className="py-2 flex justify-between">
                  <div>
                    <p className="font-semibold">{c.name}</p>
                    <p className="text-slate-500">{c.channel} · tag: {c.sourceTag}</p>
                  </div>
                  <span className="font-mono tabular-nums">{formatINR(c.budgetPaise)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
