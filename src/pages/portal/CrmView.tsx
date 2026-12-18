import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  LayoutGrid,
  Table2,
  MessageSquare,
  X,
  History,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  buildWhatsAppLink,
  formatINR,
  INDIAN_STATES,
  LEAD_SOURCES,
  LEAD_STAGES,
  toCsvString,
} from '../../lib/businessLogic';

interface LeadRow {
  id: string;
  leadCode: string;
  customerName: string;
  phone: string;
  whatsappNumber: string | null;
  email: string | null;
  businessName: string | null;
  city: string;
  state: string;
  interestedServiceId: string | null;
  interestedServiceName: string | null;
  estimatedBudgetPaise: number;
  source: string;
  priority: string;
  status: string;
  lostReason: string | null;
  followUpDate: string | null;
  notes: string | null;
  assignedTo: string | null;
  assignedToName: string;
  createdAt: string;
}

interface CustomerRow {
  id: string;
  customerCode: string;
  name: string;
  businessName: string | null;
  phone: string;
  email: string | null;
  city: string | null;
  state: string | null;
  createdAt: string;
}

export const CrmView: React.FC = () => {
  const { apiFetch, can } = useAuth();
  const [tab, setTab] = useState<'leads' | 'customers'>('leads');
  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [services, setServices] = useState<Array<{ id: string; name: string }>>([]);
  const [staff, setStaff] = useState<Array<{ id: string; fullName: string; roleCode: string }>>([]);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('All');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    customerName: '',
    phone: '',
    email: '',
    businessName: '',
    city: '',
    state: 'Maharashtra',
    interestedServiceId: '',
    estimatedBudgetRupees: '',
    source: 'Google',
    priority: 'MEDIUM',
    followUpDate: '',
    notes: '',
    allowDuplicate: false,
  });
  const [dupWarning, setDupWarning] = useState<string | null>(null);

  // Activity modal
  const [selectedLead, setSelectedLead] = useState<LeadRow | null>(null);
  const [activities, setActivities] = useState<Array<{ id: string; activityType: string; summary: string; details: string | null; createdAt: string }>>([]);
  const [newActivity, setNewActivity] = useState('');
  const [assignToId, setAssignToId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [lRes, cRes, sRes] = await Promise.all([
        apiFetch('/api/leads'),
        apiFetch('/api/customers'),
        apiFetch('/api/services'),
      ]);
      const [lData, cData, sData] = await Promise.all([lRes.json(), cRes.json(), sRes.json()]);
      if (!lRes.ok) throw new Error(lData.error || 'Failed to load leads.');
      setLeads(lData.leads ?? []);
      setCustomers(cData.customers ?? []);
      setServices(sData.services ?? []);

      if (can('leads.reassign')) {
        const stRes = await apiFetch('/api/staff');
        if (stRes.ok) {
          const stData = await stRes.json();
          setStaff(stData.staff ?? []);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load CRM data.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, can]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateLead = async (e: React.FormEvent, allowDup = false) => {
    e.preventDefault();
    setError(null);
    setDupWarning(null);
    const res = await apiFetch('/api/leads', {
      method: 'POST',
      body: JSON.stringify({ ...form, allowDuplicate: allowDup }),
    });
    const data = await res.json();
    if (res.status === 409 && data.duplicates) {
      setDupWarning(data.error);
      return;
    }
    if (!res.ok) {
      setError(data.error || 'Unable to create lead.');
      return;
    }
    setShowCreate(false);
    setForm({
      customerName: '',
      phone: '',
      email: '',
      businessName: '',
      city: '',
      state: 'Maharashtra',
      interestedServiceId: '',
      estimatedBudgetRupees: '',
      source: 'Google',
      priority: 'MEDIUM',
      followUpDate: '',
      notes: '',
      allowDuplicate: false,
    });
    await loadData();
  };

  const handleStageChange = async (leadId: string, status: string) => {
    const res = await apiFetch(`/api/leads/${leadId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) await loadData();
  };

  const openLeadDetail = async (lead: LeadRow) => {
    setSelectedLead(lead);
    setAssignToId(lead.assignedTo || '');
    const res = await apiFetch(`/api/leads/${lead.id}/activities`);
    const data = await res.json();
    setActivities(data.activities ?? []);
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !newActivity.trim()) return;
    await apiFetch(`/api/leads/${selectedLead.id}/activities`, {
      method: 'POST',
      body: JSON.stringify({ activityType: 'CALL', summary: newActivity.trim() }),
    });
    setNewActivity('');
    await openLeadDetail(selectedLead);
  };

  const handleReassign = async () => {
    if (!selectedLead || !assignToId) return;
    const res = await apiFetch(`/api/leads/${selectedLead.id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ toUserId: assignToId, reason: 'Reassigned from CRM drawer' }),
    });
    if (res.ok) {
      await loadData();
      await openLeadDetail(selectedLead);
    }
  };

  const exportCsv = () => {
    const headers = ['Lead ID', 'Customer', 'Business', 'Phone', 'City', 'State', 'Service', 'Budget (INR)', 'Source', 'Stage', 'Owner', 'Follow-Up'];
    const rows = filteredLeads.map((l) => [
      l.leadCode,
      l.customerName,
      l.businessName ?? '',
      l.phone,
      l.city,
      l.state,
      l.interestedServiceName ?? '',
      Math.round(l.estimatedBudgetPaise / 100),
      l.source,
      l.status,
      l.assignedToName,
      l.followUpDate ?? '',
    ]);
    const csv = toCsvString(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fixbyte-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredLeads = leads.filter((l) => {
    if (stageFilter !== 'All' && l.status !== stageFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.customerName.toLowerCase().includes(q) ||
      l.leadCode.toLowerCase().includes(q) ||
      l.phone.includes(q) ||
      (l.businessName ?? '').toLowerCase().includes(q) ||
      l.city.toLowerCase().includes(q) ||
      l.state.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            CRM & Customer Database
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {leads.length} leads · {customers.length} converted customers · Duplicate phone/email protection active
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can('reports.export') && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          )}
          {can('leads.create') && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="w-3.5 h-3.5" /> New Lead
            </button>
          )}
        </div>
      </div>

      {/* Tabs & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
          <button
            type="button"
            onClick={() => setTab('leads')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'leads' ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Leads ({leads.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('customers')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'customers' ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Customers ({customers.length})
          </button>
        </div>

        {tab === 'leads' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search leads..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs w-52"
              />
            </div>
            <select
              aria-label="Filter by stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              <option value="All">All Stages</option>
              {LEAD_STAGES.map((st) => (
                <option key={st}>{st}</option>
              ))}
            </select>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
              <button
                type="button"
                aria-label="Table view"
                onClick={() => setViewMode('table')}
                className={`p-1 rounded ${viewMode === 'table' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-500'}`}
              >
                <Table2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Kanban view"
                onClick={() => setViewMode('kanban')}
                className={`p-1 rounded ${viewMode === 'kanban' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-500'}`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Leads View */}
      {tab === 'leads' && viewMode === 'table' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <tr>
                <th className="py-3 px-4 font-medium">Lead ID</th>
                <th className="py-3 px-4 font-medium">Customer / Business</th>
                <th className="py-3 px-4 font-medium">Location</th>
                <th className="py-3 px-4 font-medium">Service</th>
                <th className="py-3 px-4 font-medium text-right">Est. Budget</th>
                <th className="py-3 px-4 font-medium">Stage</th>
                <th className="py-3 px-4 font-medium">Owner</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-500">Loading leads...</td></tr>
              ) : filteredLeads.length === 0 ? (
                <tr><td colSpan={8} className="py-10 text-center text-slate-500">No leads match your filter. Click “New Lead” to log an enquiry.</td></tr>
              ) : (
                filteredLeads.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">{l.leadCode}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{l.customerName}</p>
                      <p className="text-slate-500">{l.businessName || '—'} · {l.phone}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{l.city || '—'}, {l.state || '—'}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{l.interestedServiceName || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(l.estimatedBudgetPaise)}</td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`Stage for ${l.leadCode}`}
                        value={l.status}
                        onChange={(e) => handleStageChange(l.id, e.target.value)}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs"
                      >
                        {LEAD_STAGES.map((st) => (
                          <option key={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{l.assignedToName}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={buildWhatsAppLink(l.whatsappNumber || l.phone, `Hello ${l.customerName}, reaching out from FIXBYTE INDIA regarding your enquiry.`)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`WhatsApp ${l.customerName}`}
                          className="text-emerald-600 hover:text-emerald-700"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => openLeadDetail(l)}
                          className="text-blue-700 dark:text-blue-400 font-medium hover:underline"
                        >
                          Timeline
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Kanban View */}
      {tab === 'leads' && viewMode === 'kanban' && (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {LEAD_STAGES.map((stage) => {
            const colLeads = filteredLeads.filter((l) => l.status === stage);
            return (
              <div
                key={stage}
                className="w-64 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">{stage}</h3>
                  <span className="text-xs font-mono text-slate-500">{colLeads.length}</span>
                </div>
                {colLeads.map((l) => (
                  <div
                    key={l.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1.5"
                  >
                    <p className="font-mono text-[11px] text-slate-400">{l.leadCode} · {l.priority}</p>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">{l.customerName}</p>
                    <p className="text-[11px] text-slate-500">{l.businessName || l.city || l.source}</p>
                    <p className="text-xs font-mono font-medium text-blue-700 dark:text-blue-400 tabular-nums">
                      {formatINR(l.estimatedBudgetPaise)}
                    </p>
                    <button
                      type="button"
                      onClick={() => openLeadDetail(l)}
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:underline pt-1"
                    >
                      Open Timeline
                    </button>
                  </div>
                ))}
                {colLeads.length === 0 && (
                  <p className="text-[11px] text-slate-400 px-1 py-4 text-center">No leads</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Customers Tab */}
      {tab === 'customers' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <tr>
                <th className="py-3 px-4 font-medium">Customer ID</th>
                <th className="py-3 px-4 font-medium">Name / Business</th>
                <th className="py-3 px-4 font-medium">Contact</th>
                <th className="py-3 px-4 font-medium">Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {customers.length === 0 ? (
                <tr><td colSpan={4} className="py-10 text-center text-slate-500">No converted customers yet. Win a lead or verify a quotation payment to create one automatically.</td></tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-mono">{c.customerCode}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                      <p className="text-slate-500">{c.businessName || '—'}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{c.phone} · {c.email || '—'}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{c.city || '—'}, {c.state || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Lead Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold">Create New Lead</h2>
              <button type="button" aria-label="Close modal" onClick={() => setShowCreate(false)}><X className="w-4 h-4" /></button>
            </div>
            {dupWarning && (
              <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-200">
                <p>{dupWarning}</p>
                <button
                  type="button"
                  onClick={(e) => handleCreateLead(e, true)}
                  className="mt-2 font-semibold underline"
                >
                  Save anyway as separate lead
                </button>
              </div>
            )}
            <form onSubmit={(e) => handleCreateLead(e, false)} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Customer Name *</label>
                <input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Phone / WhatsApp *</label>
                <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Business Name</label>
                <input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">City</label>
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">State</label>
                <select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {INDIAN_STATES.map((st) => <option key={st}>{st}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Interested Service</label>
                <select value={form.interestedServiceId} onChange={(e) => setForm({ ...form, interestedServiceId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">Select service</option>
                  {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Estimated Budget (INR)</label>
                <input type="number" min="0" value={form.estimatedBudgetRupees} onChange={(e) => setForm({ ...form, estimatedBudgetRupees: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Lead Source</label>
                <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {LEAD_SOURCES.map((src) => <option key={src}>{src}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Follow-Up Date</label>
                <input type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Notes</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">Cancel</button>
                <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">Save Lead</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lead Timeline / Assignment Modal */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-xs text-slate-400">{selectedLead.leadCode}</p>
                <h2 className="text-base font-semibold">{selectedLead.customerName}</h2>
                <p className="text-xs text-slate-500">{selectedLead.phone} · {selectedLead.source}</p>
              </div>
              <button type="button" aria-label="Close timeline" onClick={() => setSelectedLead(null)}><X className="w-4 h-4" /></button>
            </div>

            {can('leads.reassign') && staff.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-slate-500 shrink-0" />
                <select value={assignToId} onChange={(e) => setAssignToId(e.target.value)} className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs">
                  {staff.map((st) => <option key={st.id} value={st.id}>{st.fullName} ({st.roleCode})</option>)}
                </select>
                <button type="button" onClick={handleReassign} className="rounded bg-blue-700 px-3 py-1 text-xs font-semibold text-white">Assign</button>
              </div>
            )}

            <form onSubmit={handleAddActivity} className="flex gap-2">
              <input
                value={newActivity}
                onChange={(e) => setNewActivity(e.target.value)}
                placeholder="Log call note or follow-up summary..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button type="submit" className="rounded-lg bg-slate-900 dark:bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white">Log</button>
            </form>

            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <History className="w-3.5 h-3.5" /> Activity History
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activities.map((a) => (
                  <div key={a.id} className="py-2 text-xs">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{a.summary}</p>
                    <p className="text-slate-500 text-[11px]">{a.activityType} · {new Date(a.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
