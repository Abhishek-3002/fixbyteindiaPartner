import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileArchive,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  Settings,
  ShieldAlert,
  Ban,
  ExternalLink,
  History,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ALLOWED_PAYMENT_WHATSAPP_TYPES } from '../../lib/paymentLogic';

type SystemMode = 'company' | 'rbac' | 'whatsapp' | 'email' | 'documents' | 'backups' | 'settings';

export const SuperAdminSystemModules: React.FC<{ mode: SystemMode }> = ({ mode }) => {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Company / Settings
  const [companyInfo, setCompanyInfo] = useState({ name: 'FIXBYTE INDIA', whatsapp: '7357204736', secondaryContact: '8000540156', email: 'fixbytesupports@gmail.com', address: '', gstin: '' });
  const [integrations, setIntegrations] = useState<{ whatsappConfigured: boolean; smtpConfigured: boolean; founderEnvLocked: boolean } | null>(null);

  // RBAC
  const [rolesList, setRolesList] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [permsList, setPermsList] = useState<Array<{ id: string; code: string; module: string; name: string }>>([]);
  const [mappings, setMappings] = useState<Array<{ roleId: string; permissionId: string }>>([]);
  const [rbacStaff, setRbacStaff] = useState<Array<{ id: string; fullName: string; email: string; roleCode: string; status: string }>>([]);
  const [permHistory, setPermHistory] = useState<Array<{ id: string; actorEmail: string | null; targetType: string; targetLabel: string; permissionCode: string; previousValue: string | null; newValue: string; reason: string; createdAt: string }>>([]);
  const [newRoleForm, setNewRoleForm] = useState({ code: '', name: '', description: '' });
  const [overrideForm, setOverrideForm] = useState({ userId: '', permissionCode: 'payment.verify', mode: 'ALLOW', reason: '' });

  // Comms
  const [waTemplates, setWaTemplates] = useState<Array<{ id: string; name: string; category: string; body: string; approvalStatus: string }>>([]);
  const [waConsents, setWaConsents] = useState<Array<{ id: string; phone: string; customerName: string | null; optedIn: boolean; source: string }>>([]);
  const [waLogs, setWaLogs] = useState<Array<{ id: string; recipientPhone: string; messageType: string; status: string; deliveryConfirmed: boolean; body: string; createdAt: string }>>([]);
  const [emTemplates, setEmTemplates] = useState<Array<{ id: string; code: string; name: string; subject: string; category: string }>>([]);
  const [emLogs, setEmLogs] = useState<Array<{ id: string; recipientEmail: string; subject: string; status: string; createdAt: string }>>([]);
  const [waConfigured, setWaConfigured] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [waSendForm, setWaSendForm] = useState({ recipientPhone: '', recipientName: '', messageType: 'PAYMENT_REQUEST', body: '' });
  const [waClickUrl, setWaClickUrl] = useState<string | null>(null);

  // Docs
  const [docs, setDocs] = useState<Array<{ id: string; docCode: string; title: string; category: string; targetRole: string; version: string; isConfidential: boolean }>>([]);
  const [rules, setRules] = useState<Array<{ id: string; ruleNumber: number; title: string; content: string; version: number }>>([]);

  // Backups
  const [backups, setBackups] = useState<Array<{ id: string; backupCode: string; label: string; rowCount: number; snapshotSizeBytes: number; checksumSha256: string; status: string; createdAt: string }>>([]);
  const [backupLabel, setBackupLabel] = useState('');

  // Forms
  const [waForm, setWaForm] = useState({ name: '', category: 'PAYMENT_REQUEST', body: '' });
  const [emForm, setEmForm] = useState({ code: '', name: '', category: 'Sales', subject: '', body: '' });
  const [emSend, setEmSend] = useState({ recipientEmail: '', subject: '', body: '' });
  const [docForm, setDocForm] = useState({ title: '', category: 'POLICY', targetRole: 'ALL', version: '1.0', description: '', isConfidential: false });

  const loadData = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      if (mode === 'company' || mode === 'settings') {
        const res = await apiFetch('/api/super-admin/company-settings');
        if (res.ok) {
          const d = await res.json();
          const saved = (d.settings?.company_profile as Record<string, string>) ?? {};
          setCompanyInfo({
            name: saved.name || d.defaults?.name || 'FIXBYTE INDIA',
            whatsapp: saved.whatsapp || d.defaults?.whatsapp || '7357204736',
            secondaryContact: saved.secondaryContact || d.defaults?.secondaryContact || '8000540156',
            email: saved.email || d.defaults?.email || 'fixbytesupports@gmail.com',
            address: saved.address || '',
            gstin: saved.gstin || '',
          });
          setIntegrations(d.integrations ?? null);
        }
      } else if (mode === 'rbac') {
        const [res, histRes] = await Promise.all([
          apiFetch('/api/super-admin/rbac-matrix'),
          apiFetch('/api/super-admin/rbac/history'),
        ]);
        if (res.ok) {
          const d = await res.json();
          setRolesList(d.roles ?? []);
          setPermsList(d.permissions ?? []);
          setMappings(d.rolePermissions ?? []);
          setRbacStaff(d.staff ?? []);
        }
        if (histRes.ok) {
          const h = await histRes.json();
          setPermHistory(h.history ?? []);
        }
      } else if (mode === 'whatsapp' || mode === 'email') {
        const res = await apiFetch('/api/super-admin/communications');
        if (res.ok) {
          const d = await res.json();
          setWaTemplates(d.whatsappTemplates ?? []);
          setWaConsents(d.whatsappConsents ?? []);
          setWaLogs(d.whatsappLogs ?? []);
          setEmTemplates(d.emailTemplates ?? []);
          setEmLogs(d.emailLogs ?? []);
          setWaConfigured(Boolean(d.whatsappConfigured));
          setSmtpConfigured(Boolean(d.smtpConfigured));
        }
      } else if (mode === 'documents') {
        const res = await apiFetch('/api/super-admin/documents');
        if (res.ok) {
          const d = await res.json();
          setDocs(d.documents ?? []);
          setRules(d.rules ?? []);
        }
      } else if (mode === 'backups') {
        const res = await apiFetch('/api/super-admin/backups');
        if (res.ok) {
          const d = await res.json();
          setBackups(d.backups ?? []);
        }
      }
    } catch {
      setErr('Failed to load system module.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, mode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await apiFetch('/api/super-admin/company-settings/company_profile', {
      method: 'PUT',
      body: JSON.stringify({ value: companyInfo, description: 'Official FIXBYTE INDIA profile' }),
    });
    if (res.ok) setMsg('Company profile saved and audited.');
    else setErr('Unable to save company settings.');
  };

  const handleTogglePerm = async (roleId: string, permissionId: string, enabled: boolean) => {
    setErr(null);
    const res = await apiFetch('/api/super-admin/rbac/role-permission', {
      method: 'POST',
      body: JSON.stringify({ roleId, permissionId, enabled }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setMappings((prev) =>
        enabled ? [...prev, { roleId, permissionId }] : prev.filter((m) => !(m.roleId === roleId && m.permissionId === permissionId)),
      );
      setMsg('Role permission updated and recorded in permission history.');
      const histRes = await apiFetch('/api/super-admin/rbac/history');
      if (histRes.ok) setPermHistory((await histRes.json()).history ?? []);
    } else {
      setErr(d.error || 'Could not update permission.');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null);
    const res = await apiFetch('/api/super-admin/rbac/roles', {
      method: 'POST',
      body: JSON.stringify(newRoleForm),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.error || 'Could not create role.'); return; }
    setMsg(`Custom role "${d.role?.code}" created.`);
    setNewRoleForm({ code: '', name: '', description: '' });
    await loadData();
  };

  const handleUserOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null);
    const res = await apiFetch('/api/super-admin/rbac/user-permission', {
      method: 'POST',
      body: JSON.stringify(overrideForm),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.error || 'Override failed.'); return; }
    setMsg(`Permission override saved (${overrideForm.permissionCode} → ${d.newValue}). Takes effect immediately.`);
    setOverrideForm({ ...overrideForm, reason: '' });
    await loadData();
  };

  const handleSuspendUser = async (userId: string, suspend: boolean) => {
    setMsg(null); setErr(null);
    const res = await apiFetch(`/api/super-admin/rbac/suspend/${userId}`, {
      method: 'POST',
      body: JSON.stringify({ suspend, reason: suspend ? 'Suspended from Central Permission Engine' : 'Restored by Super Admin' }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.error || 'Status update failed.'); return; }
    setMsg(suspend ? 'User suspended and all active sessions revoked immediately.' : 'User account restored to ACTIVE.');
    await loadData();
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await apiFetch('/api/super-admin/backups', {
      method: 'POST',
      body: JSON.stringify({ label: backupLabel || undefined }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Backup failed.');
      return;
    }
    setBackupLabel('');
    setMsg(`Created snapshot ${d.backup?.backupCode} (${d.backup?.rowCount} rows).`);
    await loadData();
  };

  const handleDownloadBackup = async (id: string, code: string) => {
    const res = await apiFetch(`/api/super-admin/backups/${id}/download`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${code}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return <p className="text-sm text-slate-500 py-8">Loading system configuration...</p>;
  }

  return (
    <div className="space-y-6 text-xs">
      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 font-medium text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 font-medium text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {(mode === 'company' || mode === 'settings') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSaveCompany}
            className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h2 className="text-sm font-semibold">Official Company Identity</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Company Name</label>
                <input value={companyInfo.name} onChange={(e) => setCompanyInfo({ ...companyInfo, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Support Email</label>
                <input value={companyInfo.email} onChange={(e) => setCompanyInfo({ ...companyInfo, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Primary WhatsApp</label>
                <input value={companyInfo.whatsapp} onChange={(e) => setCompanyInfo({ ...companyInfo, whatsapp: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Secondary Contact</label>
                <input value={companyInfo.secondaryContact} onChange={(e) => setCompanyInfo({ ...companyInfo, secondaryContact: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">GSTIN (Optional)</label>
                <input value={companyInfo.gstin} onChange={(e) => setCompanyInfo({ ...companyInfo, gstin: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Registered Office</label>
                <input value={companyInfo.address} onChange={(e) => setCompanyInfo({ ...companyInfo, address: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
            </div>
            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">
              Save Company Profile
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold">Server Integration Status</h2>
            <div className="space-y-2.5">
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span>PostgreSQL & RLS</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">Connected</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span>Founder Auth Lock</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {integrations?.founderEnvLocked ? 'Env + DB Locked' : 'DB Authority Locked'}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span>WhatsApp Cloud API</span>
                <span className={`font-semibold ${integrations?.whatsappConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'}`}>
                  {integrations?.whatsappConfigured ? 'Configured' : 'Awaiting Env Vars'}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span>SMTP Email Provider</span>
                <span className={`font-semibold ${integrations?.smtpConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'}`}>
                  {integrations?.smtpConfigured ? 'Configured' : 'Awaiting Env Vars'}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 pt-2">
              External API credentials are read exclusively from server environment variables and are never exposed to the browser.
            </p>
          </div>
        </div>
      )}

      {mode === 'rbac' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold">Central Permission Management Engine (Super Admin Only)</h2>
              </div>
              <span className="text-[11px] font-medium text-slate-500">
                Admins cannot grant permissions or hold <code className="font-mono">roles.manage</code> / <code className="font-mono">payment.settings</code>
              </span>
            </div>
            {rolesList.length === 0 ? (
              <p className="p-6 text-slate-500">Default server-enforced RBAC policy active.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3 sticky left-0 bg-slate-50 dark:bg-slate-950">Permission</th>
                      {rolesList.map((r) => (
                        <th key={r.id} className="px-3 py-3 text-center whitespace-nowrap">{r.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {permsList.map((p) => {
                      const founderOnly = p.code === 'roles.manage' || p.code === 'payment.settings';
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-2.5 sticky left-0 bg-white dark:bg-slate-900">
                            <p className="font-medium">{p.name}</p>
                            <p className="text-[10px] font-mono text-slate-400">{p.code}</p>
                          </td>
                          {rolesList.map((r) => {
                            const checked = r.code === 'SUPER_ADMIN' || (!founderOnly && mappings.some((m) => m.roleId === r.id && m.permissionId === p.id));
                            return (
                              <td key={r.id} className="px-3 py-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={r.code === 'SUPER_ADMIN' || founderOnly}
                                  onChange={(e) => handleTogglePerm(r.id, p.id, e.target.checked)}
                                  className="h-3.5 w-3.5 rounded accent-blue-700"
                                />
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleCreateRole} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold">Create Custom Role</h3>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="ROLE_CODE (e.g. AUDIT_LEAD)" value={newRoleForm.code} onChange={(e) => setNewRoleForm({ ...newRoleForm, code: e.target.value.toUpperCase() })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
                <input required placeholder="Display Name" value={newRoleForm.name} onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <input placeholder="Role description" value={newRoleForm.description} onChange={(e) => setNewRoleForm({ ...newRoleForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">
                <Plus className="w-3.5 h-3.5" /> Create Role
              </button>
            </form>

            <form onSubmit={handleUserOverride} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold">Grant / Revoke Individual User Permission</h3>
              <select required value={overrideForm.userId} onChange={(e) => setOverrideForm({ ...overrideForm, userId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="">Select Admin or Staff Account *</option>
                {rbacStaff.filter((s) => s.roleCode !== 'SUPER_ADMIN').map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName} — {s.roleCode} ({s.status})</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select value={overrideForm.permissionCode} onChange={(e) => setOverrideForm({ ...overrideForm, permissionCode: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono">
                  {permsList.filter((p) => p.code !== 'roles.manage' && p.code !== 'payment.settings').map((p) => (
                    <option key={p.id} value={p.code}>{p.code}</option>
                  ))}
                </select>
                <select value={overrideForm.mode} onChange={(e) => setOverrideForm({ ...overrideForm, mode: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="ALLOW">ALLOW (Grant)</option>
                  <option value="DENY">DENY (Revoke)</option>
                  <option value="CLEAR">CLEAR (Inherit Role)</option>
                </select>
              </div>
              <input placeholder="Reason for change (audited)" value={overrideForm.reason} onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="rounded-lg bg-slate-900 dark:bg-blue-700 px-4 py-2 font-semibold text-white">Apply Immediate Override</button>
            </form>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Ban className="w-4 h-4 text-red-600" />
                <h3 className="text-sm font-semibold">Immediate Access Control</h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {rbacStaff.filter((s) => s.roleCode !== 'SUPER_ADMIN').length === 0 ? (
                  <p className="text-slate-500 py-4">No non-Founder staff accounts created yet.</p>
                ) : rbacStaff.filter((s) => s.roleCode !== 'SUPER_ADMIN').map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{s.fullName} <span className="font-mono text-[10px] text-slate-400">{s.roleCode}</span></p>
                      <p className="text-[11px] text-slate-500">{s.email} · <strong>{s.status}</strong></p>
                    </div>
                    {s.status === 'SUSPENDED' ? (
                      <button type="button" onClick={() => handleSuspendUser(s.id, false)} className="rounded border border-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">Restore</button>
                    ) : (
                      <button type="button" onClick={() => handleSuspendUser(s.id, true)} className="rounded border border-red-600 px-2.5 py-1 text-[11px] font-semibold text-red-600">Suspend Now</button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h3 className="text-sm font-semibold">Permission Change History ({permHistory.length})</h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {permHistory.length === 0 ? (
                  <p className="text-slate-500 py-4">No permission changes logged yet.</p>
                ) : permHistory.map((h) => (
                  <div key={h.id} className="py-2 space-y-0.5">
                    <p className="font-medium">
                      <span className="font-mono text-[10px] text-blue-700 dark:text-blue-400">{h.permissionCode}</span>{' '}
                      {h.previousValue ? `${h.previousValue} → ` : ''}<strong>{h.newValue}</strong> · {h.targetLabel}
                    </p>
                    <p className="text-[10px] text-slate-500">{h.actorEmail || 'Super Admin'} · {h.reason} · {new Date(h.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'whatsapp' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-900 dark:text-amber-200">WhatsApp — Payment-Only Policy Enforced Server-Side</p>
                <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                  Marketing, promotions, recruitment, and general messages are automatically blocked (HTTP 403) and logged as security events.
                </p>
              </div>
            </div>
            <span className={`text-[11px] font-semibold ${waConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {waConfigured ? 'Cloud API Live' : 'Click-to-Chat Fallback Mode'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold">Dispatch Payment-Only WhatsApp Message</h2>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setMsg(null); setErr(null); setWaClickUrl(null);
                  const res = await apiFetch('/api/whatsapp/send-payment', { method: 'POST', body: JSON.stringify(waSendForm) });
                  const d = await res.json();
                  if (!res.ok) { setErr(d.error || 'Message blocked by policy.'); return; }
                  if (d.status === 'CLICK_TO_CHAT') {
                    setWaClickUrl(d.clickToChatUrl);
                    setMsg('WhatsApp API not configured — prepared honest Click-to-Chat link (not marked Sent).');
                  } else {
                    setMsg(`Dispatch status: ${d.status}`);
                  }
                  setWaSendForm({ recipientPhone: '', recipientName: '', messageType: 'PAYMENT_REQUEST', body: '' });
                  await loadData();
                }}
                className="space-y-2"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="Phone (e.g. 9876543210)" value={waSendForm.recipientPhone} onChange={(e) => setWaSendForm({ ...waSendForm, recipientPhone: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <input placeholder="Customer Name" value={waSendForm.recipientName} onChange={(e) => setWaSendForm({ ...waSendForm, recipientName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <select value={waSendForm.messageType} onChange={(e) => setWaSendForm({ ...waSendForm, messageType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono">
                  {ALLOWED_PAYMENT_WHATSAPP_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <textarea required rows={2} placeholder="Payment message referencing Order ID / Amount / Payment link..." value={waSendForm.body} onChange={(e) => setWaSendForm({ ...waSendForm, body: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <div className="flex flex-wrap items-center gap-2">
                  <button type="submit" className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 font-semibold text-white">Send Payment Message</button>
                  {waClickUrl && (
                    <a href={waClickUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 px-3 py-1.5 font-semibold text-emerald-700">
                      <ExternalLink className="w-3.5 h-3.5" /> Open Click-to-Chat
                    </a>
                  )}
                </div>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-semibold">Payment-Only Templates ({waTemplates.length})</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setMsg(null); setErr(null);
                  const res = await apiFetch('/api/super-admin/whatsapp/templates', { method: 'POST', body: JSON.stringify(waForm) });
                  const d = await res.json();
                  if (!res.ok) { setErr(d.error || 'Template blocked.'); return; }
                  setWaForm({ name: '', category: 'PAYMENT_REQUEST', body: '' });
                  setMsg('Payment WhatsApp template saved.');
                  await loadData();
                }}
                className="space-y-2"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="template_name_snake_case" value={waForm.name} onChange={(e) => setWaForm({ ...waForm, name: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <select value={waForm.category} onChange={(e) => setWaForm({ ...waForm, category: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono">
                    {ALLOWED_PAYMENT_WHATSAPP_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <textarea required rows={2} placeholder="Payment template body with {{1}} variables" value={waForm.body} onChange={(e) => setWaForm({ ...waForm, body: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white">
                  <Plus className="w-3.5 h-3.5" /> Save Template
                </button>
              </form>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto pt-1">
                {waTemplates.map((t) => (
                  <div key={t.id} className="py-2">
                    <p className="font-mono font-semibold">{t.name} <span className="font-sans text-slate-400">({t.approvalStatus})</span></p>
                    <p className="text-slate-500">{t.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-semibold">Outbound Payment Message Log ({waLogs.length})</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {waLogs.length === 0 ? (
                  <p className="text-slate-500 py-4">No payment WhatsApp messages logged yet.</p>
                ) : waLogs.map((l) => (
                  <div key={l.id} className="py-2 space-y-0.5">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono font-semibold">{l.recipientPhone} · {l.messageType}</span>
                      <span className="text-[10px] font-bold">{l.status}</span>
                    </div>
                    <p className="text-slate-500 truncate">{l.body}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-semibold">Opt-In Consent Register ({waConsents.length})</h2>
              {waConsents.length === 0 ? (
                <p className="text-slate-500">Customer WhatsApp opt-ins appear here automatically.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {waConsents.map((c) => (
                    <div key={c.id} className="py-2 flex justify-between">
                      <div>
                        <p className="font-semibold">{c.customerName || 'Lead'}</p>
                        <p className="font-mono text-slate-500">{c.phone}</p>
                      </div>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{c.optedIn ? 'OPTED IN' : 'OPTED OUT'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {mode === 'email' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold">Email Templates ({emTemplates.length})</h2>
              </div>
              <span className={`text-[11px] font-semibold ${smtpConfigured ? 'text-emerald-600' : 'text-amber-600'}`}>
                {smtpConfigured ? 'SMTP Live' : 'Log Mode (No SMTP)'}
              </span>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch('/api/super-admin/email/templates', { method: 'POST', body: JSON.stringify(emForm) });
                if (res.ok) {
                  setEmForm({ code: '', name: '', category: 'Sales', subject: '', body: '' });
                  setMsg('Email template saved.');
                  await loadData();
                }
              }}
              className="space-y-2"
            >
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="CODE (e.g. WELCOME_PARTNER)" value={emForm.code} onChange={(e) => setEmForm({ ...emForm, code: e.target.value.toUpperCase() })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input required placeholder="Template Name" value={emForm.name} onChange={(e) => setEmForm({ ...emForm, name: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <input required placeholder="Subject" value={emForm.subject} onChange={(e) => setEmForm({ ...emForm, subject: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <textarea required rows={2} placeholder="Body" value={emForm.body} onChange={(e) => setEmForm({ ...emForm, body: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white">Save Template</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
              {emTemplates.map((t) => (
                <div key={t.id} className="py-2">
                  <p className="font-semibold">{t.name} <span className="font-mono text-slate-400">{t.code}</span></p>
                  <p className="text-slate-500">{t.subject}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold">Queue / Log Outbound Email</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch('/api/super-admin/email/log', { method: 'POST', body: JSON.stringify(emSend) });
                if (res.ok) {
                  setEmSend({ recipientEmail: '', subject: '', body: '' });
                  setMsg('Email recorded in outbound log.');
                  await loadData();
                }
              }}
              className="space-y-2"
            >
              <input required type="email" placeholder="recipient@company.com" value={emSend.recipientEmail} onChange={(e) => setEmSend({ ...emSend, recipientEmail: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder="Subject" value={emSend.subject} onChange={(e) => setEmSend({ ...emSend, subject: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <textarea required rows={2} placeholder="Message body" value={emSend.body} onChange={(e) => setEmSend({ ...emSend, body: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="rounded-lg bg-slate-900 dark:bg-blue-700 px-3 py-1.5 font-semibold text-white">Record / Queue Email</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {emLogs.map((l) => (
                <div key={l.id} className="py-2 flex justify-between gap-2">
                  <div>
                    <p className="font-medium">{l.recipientEmail}</p>
                    <p className="text-slate-500">{l.subject}</p>
                  </div>
                  <span className="font-semibold text-slate-600">{l.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {mode === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <FileArchive className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h2 className="text-sm font-semibold">Company Documents Vault ({docs.length})</h2>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch('/api/super-admin/documents', { method: 'POST', body: JSON.stringify(docForm) });
                if (res.ok) {
                  setDocForm({ title: '', category: 'POLICY', targetRole: 'ALL', version: '1.0', description: '', isConfidential: false });
                  setMsg('Document added to vault.');
                  await loadData();
                }
              }}
              className="space-y-2"
            >
              <input required placeholder="Document Title" value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="grid grid-cols-3 gap-2">
                <select value={docForm.category} onChange={(e) => setDocForm({ ...docForm, category: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="POLICY">Policy</option>
                  <option value="AGREEMENT">Agreement</option>
                  <option value="NDA">NDA</option>
                  <option value="SOP">SOP</option>
                </select>
                <input placeholder="Target Role" value={docForm.targetRole} onChange={(e) => setDocForm({ ...docForm, targetRole: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input placeholder="Version" value={docForm.version} onChange={(e) => setDocForm({ ...docForm, version: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <button type="submit" className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white">Add Document</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
              {docs.map((d) => (
                <div key={d.id} className="py-2 flex justify-between">
                  <div>
                    <p className="font-semibold">{d.title}</p>
                    <p className="text-slate-500 font-mono text-[10px]">{d.docCode} · {d.category} · v{d.version}</p>
                  </div>
                  <span className="text-slate-500">{d.targetRole}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold">Active Staff Governance Rules ({rules.length})</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
              {rules.map((r) => (
                <div key={r.id} className="py-2.5">
                  <p className="font-semibold">{r.ruleNumber}. {r.title} <span className="text-slate-400">v{r.version}</span></p>
                  <p className="text-slate-500 mt-0.5">{r.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {mode === 'backups' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateBackup}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row gap-3 items-end"
          >
            <div className="flex-1 w-full">
              <div className="flex items-center gap-2 mb-1.5">
                <Database className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <label className="text-sm font-semibold">Create Verified Database Snapshot</label>
              </div>
              <input
                placeholder="Snapshot label (e.g. Pre-Release FY26 Audit)"
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 whitespace-nowrap">
              Create Snapshot
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Backup History ({backups.length})</h3>
            </div>
            {backups.length === 0 ? (
              <p className="p-8 text-center text-slate-500">No snapshots created yet. Every snapshot stores a SHA-256 checksum for integrity verification.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Label</th>
                      <th className="px-4 py-3">Rows / Size</th>
                      <th className="px-4 py-3">SHA-256</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3">Export</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {backups.map((b) => (
                      <tr key={b.id}>
                        <td className="px-4 py-3 font-mono">{b.backupCode}</td>
                        <td className="px-4 py-3 font-semibold">{b.label}</td>
                        <td className="px-4 py-3 tabular-nums">{b.rowCount} rows · {(b.snapshotSizeBytes / 1024).toFixed(1)} KB</td>
                        <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{b.checksumSha256.slice(0, 16)}…</td>
                        <td className="px-4 py-3">{new Date(b.createdAt).toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => handleDownloadBackup(b.id, b.backupCode)}
                            className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline font-medium"
                          >
                            <Download className="w-3.5 h-3.5" /> JSON
                          </button>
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
    </div>
  );
};
