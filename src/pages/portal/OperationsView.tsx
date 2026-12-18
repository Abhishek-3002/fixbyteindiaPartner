import React, { useCallback, useEffect, useState } from 'react';
import { CheckSquare, MessageSquare, Plus, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { buildWhatsAppLink, PROJECT_STATUSES, TICKET_STATUSES } from '../../lib/businessLogic';

interface ProjectRow {
  id: string;
  projectCode: string;
  customerName: string;
  serviceName: string;
  title: string;
  developerName: string;
  priority: string;
  status: string;
  progressPercent: number;
  dueDate: string | null;
  qaChecklistPassed: boolean;
  tasks: Array<{ id: string; title: string; status: string }>;
}

interface TicketRow {
  id: string;
  ticketCode: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  customerName: string | null;
  description: string;
  createdAt: string;
}

export const OperationsView: React.FC<{ defaultTab?: 'projects' | 'support' | 'comms' | 'rules' }> = ({
  defaultTab = 'projects',
}) => {
  const { apiFetch, can, user, refreshUser } = useAuth();
  const [tab, setTab] = useState<'projects' | 'support' | 'comms' | 'rules'>(defaultTab);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [announcements, setAnnouncements] = useState<Array<{ id: string; title: string; body: string; audience: string; createdAt: string }>>([]);
  const [rules, setRules] = useState<Array<{ id: string; version: number; ruleNumber: number; title: string; content: string }>>([]);
  const [acceptances, setAcceptances] = useState<Array<{ ruleVersion: number; acceptedAt: string }>>([]);
  const [waStatus, setWaStatus] = useState<{ configured: boolean; logs: Array<{ id: string; recipientPhone: string; templateName: string; status: string; createdAt: string }> } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Forms
  const [newTask, setNewTask] = useState<Record<string, string>>({});
  const [ticketForm, setTicketForm] = useState({ subject: '', category: 'Internal IT', priority: 'MEDIUM', customerName: '', description: '' });
  const [annForm, setAnnForm] = useState({ title: '', body: '', audience: 'ALL' });
  const [waPhone, setWaPhone] = useState('');
  const [waText, setWaText] = useState('');

  const loadData = useCallback(async () => {
    const [pRes, tRes, aRes, rRes] = await Promise.all([
      apiFetch('/api/projects'),
      apiFetch('/api/tickets'),
      apiFetch('/api/announcements'),
      apiFetch('/api/rules'),
    ]);
    setProjects((await pRes.json()).projects ?? []);
    setTickets((await tRes.json()).tickets ?? []);
    setAnnouncements((await aRes.json()).announcements ?? []);
    const rData = await rRes.json();
    setRules(rData.rules ?? []);
    setAcceptances(rData.acceptances ?? []);

    if (can('comms.whatsapp')) {
      const wRes = await apiFetch('/api/whatsapp');
      if (wRes.ok) setWaStatus(await wRes.json());
    }
  }, [apiFetch, can]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateProject = async (id: string, body: Record<string, unknown>) => {
    await apiFetch(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    await loadData();
  };

  const addTask = async (projectId: string) => {
    const title = (newTask[projectId] || '').trim();
    if (!title) return;
    await apiFetch(`/api/projects/${projectId}/tasks`, { method: 'POST', body: JSON.stringify({ title }) });
    setNewTask({ ...newTask, [projectId]: '' });
    await loadData();
  };

  const toggleTask = async (taskId: string, curr: string) => {
    await apiFetch(`/api/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ status: curr === 'DONE' ? 'TODO' : 'DONE' }) });
    await loadData();
  };

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/tickets', { method: 'POST', body: JSON.stringify(ticketForm) });
    if (res.ok) {
      setTicketForm({ subject: '', category: 'Internal IT', priority: 'MEDIUM', customerName: '', description: '' });
      setMsg('Support ticket created.');
      await loadData();
    }
  };

  const updateTicketStatus = async (id: string, status: string) => {
    await apiFetch(`/api/tickets/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    await loadData();
  };

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/announcements', { method: 'POST', body: JSON.stringify(annForm) });
    if (res.ok) {
      setAnnForm({ title: '', body: '', audience: 'ALL' });
      await loadData();
    }
  };

  const acceptRules = async () => {
    const res = await apiFetch('/api/auth/accept-rules', { method: 'POST' });
    if (res.ok) {
      setMsg('Digital rules agreement accepted and timestamped.');
      await refreshUser();
      await loadData();
    }
  };

  const logWaClick = async () => {
    if (!waPhone || !waText) return;
    await apiFetch('/api/whatsapp/log', {
      method: 'POST',
      body: JSON.stringify({ recipientPhone: waPhone, body: waText }),
    });
    window.open(buildWhatsAppLink(waPhone, waText), '_blank', 'noreferrer');
    setWaPhone(''); setWaText('');
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Operations, Support & Governance
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Delivery projects, internal support desk, WhatsApp communication logs, and company rules
        </p>
      </div>

      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {[
          { id: 'projects', label: 'Projects & Tasks' },
          { id: 'support', label: 'Support Desk' },
          { id: 'comms', label: 'WhatsApp & Notices' },
          { id: 'rules', label: 'Rules & Agreement' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === t.id ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-800 dark:text-emerald-200">{msg}</div>}

      {/* PROJECTS */}
      {tab === 'projects' && (
        <div className="space-y-4">
          {projects.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
              No assigned projects yet. Projects are automatically created when Finance verifies an order payment.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {projects.map((p) => (
                <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[11px] text-slate-400">{p.projectCode} · {p.priority}</p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{p.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{p.customerName} · Dev: {p.developerName}</p>
                    </div>
                    <select
                      aria-label={`Status for ${p.projectCode}`}
                      value={p.status}
                      onChange={(e) => updateProject(p.id, { status: e.target.value })}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                    >
                      {PROJECT_STATUSES.map((st) => <option key={st}>{st}</option>)}
                    </select>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-500">Delivery Progress</span>
                      <span className="font-mono tabular-nums">{p.progressPercent}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={p.progressPercent}
                      onChange={(e) => updateProject(p.id, { progressPercent: Number(e.target.value) })}
                      className="w-full accent-blue-700"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.qaChecklistPassed}
                      onChange={(e) => updateProject(p.id, { qaChecklistPassed: e.target.checked })}
                    />
                    QA checklist verified before delivery
                  </label>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Tasks ({p.tasks.length})</p>
                    {p.tasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTask(t.id, t.status)}
                        className="flex items-center gap-2 text-xs text-left w-full hover:text-blue-700"
                      >
                        <CheckSquare className={`w-3.5 h-3.5 ${t.status === 'DONE' ? 'text-emerald-600' : 'text-slate-400'}`} />
                        <span className={t.status === 'DONE' ? 'line-through text-slate-400' : ''}>{t.title}</span>
                      </button>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <input
                        placeholder="Add task..."
                        value={newTask[p.id] || ''}
                        onChange={(e) => setNewTask({ ...newTask, [p.id]: e.target.value })}
                        className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                      />
                      <button type="button" onClick={() => addTask(p.id)} className="rounded bg-slate-900 dark:bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUPPORT DESK */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={createTicket} className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Create Support Ticket</h2>
            <input required placeholder="Subject *" value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <select value={ticketForm.category} onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option>Internal IT</option><option>HR Request</option><option>Finance Query</option><option>Customer Escalation</option><option>Compliance</option>
            </select>
            <input placeholder="Customer Name (if escalation)" value={ticketForm.customerName} onChange={(e) => setTicketForm({ ...ticketForm, customerName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <textarea required rows={3} placeholder="Description *" value={ticketForm.description} onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <button type="submit" className="w-full rounded-lg bg-blue-700 py-2 font-semibold text-white">Submit Ticket</button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr><th className="py-3 px-4">ID</th><th className="py-3 px-4">Subject</th><th className="py-3 px-4">Category</th><th className="py-3 px-4">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tickets.length === 0 ? <tr><td colSpan={4} className="py-10 text-center text-slate-500">No open tickets.</td></tr> : tickets.map((t) => (
                  <tr key={t.id}>
                    <td className="py-3 px-4 font-mono">{t.ticketCode}</td>
                    <td className="py-3 px-4"><p className="font-semibold">{t.subject}</p><p className="text-slate-500">{t.description}</p></td>
                    <td className="py-3 px-4">{t.category}</td>
                    <td className="py-3 px-4">
                      <select value={t.status} onChange={(e) => updateTicketStatus(t.id, e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-xs">
                        {TICKET_STATUSES.map((st) => <option key={st}>{st}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMMS & WHATSAPP */}
      {tab === 'comms' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">WhatsApp Business Desk</h2>
              {waStatus && (
                <span className="text-xs text-slate-500">
                  Cloud API: {waStatus.configured ? 'Configured' : 'Click-to-chat mode'}
                </span>
              )}
            </div>
            <div className="space-y-2 text-xs">
              <input placeholder="Customer Phone (10 digits)" value={waPhone} onChange={(e) => setWaPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <textarea rows={2} placeholder="Message text..." value={waText} onChange={(e) => setWaText(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="button" onClick={logWaClick} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white">
                <MessageSquare className="w-3.5 h-3.5" /> Log & Open WhatsApp
              </button>
            </div>
            {waStatus && waStatus.logs.length > 0 && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {waStatus.logs.slice(0, 5).map((l) => (
                  <div key={l.id} className="py-2 flex justify-between">
                    <span>{l.recipientPhone} · {l.templateName}</span>
                    <span className="text-slate-500">{l.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold">Company Announcements</h2>
            {can('comms.announce') && (
              <form onSubmit={createAnnouncement} className="space-y-2 text-xs">
                <input required placeholder="Announcement title" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <textarea required rows={2} placeholder="Message..." value={annForm.body} onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Publish</button>
              </form>
            )}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {announcements.length === 0 ? <p className="text-slate-500 py-4">No announcements yet.</p> : announcements.map((a) => (
                <div key={a.id} className="py-2.5">
                  <p className="font-semibold text-slate-900 dark:text-white">{a.title}</p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">{a.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* RULES & AGREEMENTS */}
      {tab === 'rules' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">FIXBYTE INDIA Staff Rules & Agreement</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {user?.agreementAcceptedVersion
                  ? `Accepted version ${user.agreementAcceptedVersion}`
                  : 'Pending digital acceptance'}
                {acceptances[0] ? ` · Recorded ${new Date(acceptances[0].acceptedAt).toLocaleString('en-IN')}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={acceptRules}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <ShieldCheck className="w-4 h-4" /> Digitally Accept Rules
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rules.map((r) => (
              <div key={r.id} className="border-b border-slate-100 dark:border-slate-800 pb-3 text-xs">
                <p className="font-semibold text-slate-900 dark:text-white">{r.ruleNumber}. {r.title}</p>
                <p className="text-slate-600 dark:text-slate-400 mt-1">{r.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
