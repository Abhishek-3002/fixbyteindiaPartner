import React, { useCallback, useEffect, useState } from 'react';
import { Shield, UserPlus, LogOut, Copy } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_CODES, ROLE_LABELS } from '../../lib/businessLogic';

interface StaffRow {
  id: string;
  staffCode: string | null;
  fullName: string;
  email: string;
  roleCode: string;
  workerType: string;
  status: string;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
}

interface ApplicationRow {
  id: string;
  applicationCode: string;
  fullName: string;
  mobile: string;
  email: string;
  state: string;
  city: string;
  preferredWorkType: string;
  experience: string;
  status: string;
}

interface SecurityData {
  sessions: Array<{ id: string; userEmail: string; userName: string; roleCode: string; ipAddress: string; userAgent: string; mfaVerified: boolean; revoked: boolean; lastActiveAt: string }>;
  loginHistory: Array<{ id: string; email: string; success: boolean; method: string; failureReason: string | null; ipAddress: string; createdAt: string }>;
  auditLogs: Array<{ id: string; action: string; actorEmail: string | null; entityType: string; createdAt: string }>;
  securityEvents: Array<{ id: string; eventType: string; severity: string; description: string; createdAt: string }>;
}

export const HrSecurityView: React.FC<{ defaultTab?: 'staff' | 'applications' | 'attendance' | 'security' }> = ({
  defaultTab = 'staff',
}) => {
  const { apiFetch, can, user, refreshUser } = useAuth();
  const [tab, setTab] = useState<'staff' | 'applications' | 'attendance' | 'security'>(defaultTab);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [attendance, setAttendance] = useState<Array<{ id: string; date: string; status: string }>>([]);
  const [security, setSecurity] = useState<SecurityData | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [invForm, setInvForm] = useState({ fullName: '', email: '', roleCode: 'SALES_PARTNER' });
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);

  // Self-service MFA enrollment
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const loadData = useCallback(async () => {
    setErr(null);
    if (can('staff.view')) {
      const sRes = await apiFetch('/api/staff');
      if (sRes.ok) setStaff((await sRes.json()).staff ?? []);
    }
    if (can('staff.manage')) {
      const aRes = await apiFetch('/api/staff/applications');
      if (aRes.ok) setApplications((await aRes.json()).applications ?? []);
    }
    const attRes = await apiFetch('/api/hr/attendance');
    if (attRes.ok) setAttendance((await attRes.json()).attendance ?? []);

    if (can('security.view')) {
      const secRes = await apiFetch('/api/security/overview');
      if (secRes.ok) setSecurity(await secRes.json());
    }
  }, [apiFetch, can]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null); setGeneratedLink(null);
    const res = await apiFetch('/api/staff/invitations', { method: 'POST', body: JSON.stringify(invForm) });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Could not create invitation.');
    else {
      const fullUrl = `${window.location.origin}${data.inviteLink}`;
      setGeneratedLink(fullUrl);
      setMsg(`Invitation created for ${invForm.email}. Share this secure one-time link.`);
      setInvForm({ fullName: '', email: '', roleCode: 'SALES_PARTNER' });
    }
  };

  const handleReviewApp = async (id: string, decision: string) => {
    setMsg(null); setErr(null);
    const res = await apiFetch(`/api/staff/applications/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, roleCode: 'SALES_PARTNER' }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Review failed.');
    else {
      if (data.inviteLink) setGeneratedLink(`${window.location.origin}${data.inviteLink}`);
      setMsg(`Application marked ${decision}.`);
      await loadData();
    }
  };

  const handleUpdateStaff = async (id: string, body: Record<string, unknown>) => {
    const res = await apiFetch(`/api/staff/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Update denied.');
    else {
      setMsg('Staff record updated.');
      await loadData();
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    const res = await apiFetch(`/api/security/sessions/${sessionId}/revoke`, { method: 'POST' });
    if (res.ok) {
      setMsg('Session revoked immediately.');
      await loadData();
    }
  };

  const handleCheckIn = async () => {
    setErr(null); setMsg(null);
    const res = await apiFetch('/api/hr/attendance', { method: 'POST', body: JSON.stringify({ status: 'PRESENT' }) });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Attendance failed.');
    else {
      setMsg('Today’s attendance recorded.');
      await loadData();
    }
  };

  const startMfaEnroll = async () => {
    const res = await apiFetch('/api/auth/mfa/enroll', { method: 'POST' });
    const data = await res.json();
    if (res.ok) setMfaSecret(data.secret);
  };

  const confirmMfaEnroll = async () => {
    const res = await apiFetch('/api/auth/mfa/confirm-enroll', { method: 'POST', body: JSON.stringify({ code: mfaCode }) });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Invalid code.');
    else {
      setMfaSecret(null); setMfaCode('');
      setMsg('TOTP MFA is now enabled on your account.');
      await refreshUser();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          HR, Staff & Enterprise Security
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Staff invitations, application approvals, employee attendance, sessions, and audit logs
        </p>
      </div>

      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {can('staff.view') && <button type="button" onClick={() => setTab('staff')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'staff' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Staff & Invites</button>}
        {can('staff.manage') && <button type="button" onClick={() => setTab('applications')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'applications' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Applications ({applications.length})</button>}
        <button type="button" onClick={() => setTab('attendance')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'attendance' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Attendance</button>
        <button type="button" onClick={() => setTab('security')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'security' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>Security & Audit</button>
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-800 dark:text-emerald-200">{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">{err}</div>}
      {generatedLink && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono break-all">{generatedLink}</span>
          <button type="button" onClick={() => navigator.clipboard.writeText(generatedLink)} className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-300">
            <Copy className="w-3.5 h-3.5" /> Copy Link
          </button>
        </div>
      )}

      {/* STAFF */}
      {tab === 'staff' && can('staff.view') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {can('staff.invite') && (
            <form onSubmit={handleInvite} className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <h2 className="text-sm font-semibold inline-flex items-center gap-1.5"><UserPlus className="w-4 h-4" /> Invite Staff / Admin</h2>
              <input required placeholder="Full Name *" value={invForm.fullName} onChange={(e) => setInvForm({ ...invForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required type="email" placeholder="Email Address *" value={invForm.email} onChange={(e) => setInvForm({ ...invForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <select value={invForm.roleCode} onChange={(e) => setInvForm({ ...invForm, roleCode: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                {ROLE_CODES.filter((r) => r !== 'SUPER_ADMIN').map((rc) => (
                  <option key={rc} value={rc}>{ROLE_LABELS[rc]}</option>
                ))}
              </select>
              <button type="submit" className="w-full rounded-lg bg-blue-700 py-2 font-semibold text-white">Generate Invite Link</button>
            </form>
          )}
          <div className={`${can('staff.invite') ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto`}>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr><th className="py-3 px-4">ID</th><th className="py-3 px-4">Name / Email</th><th className="py-3 px-4">Role</th><th className="py-3 px-4">MFA</th><th className="py-3 px-4">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {staff.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-mono">{s.staffCode || '—'}</td>
                    <td className="py-3 px-4"><p className="font-semibold">{s.fullName}</p><p className="text-slate-500">{s.email}</p></td>
                    <td className="py-3 px-4">{ROLE_LABELS[s.roleCode as keyof typeof ROLE_LABELS] ?? s.roleCode}</td>
                    <td className="py-3 px-4">{s.mfaEnabled ? 'Enabled' : 'Off'}</td>
                    <td className="py-3 px-4">
                      {can('staff.manage') && s.roleCode !== 'SUPER_ADMIN' ? (
                        <select value={s.status} onChange={(e) => handleUpdateStaff(s.id, { status: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-xs">
                          <option value="ACTIVE">ACTIVE</option>
                          <option value="SUSPENDED">SUSPENDED</option>
                        </select>
                      ) : s.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* APPLICATIONS */}
      {tab === 'applications' && can('staff.manage') && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <tr><th className="py-3 px-4">Code</th><th className="py-3 px-4">Applicant</th><th className="py-3 px-4">Location / Type</th><th className="py-3 px-4">Status</th><th className="py-3 px-4 text-right">Review</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {applications.length === 0 ? <tr><td colSpan={5} className="py-10 text-center text-slate-500">No applications yet. Public applicants can apply at /staff/apply.</td></tr> : applications.map((a) => (
                <tr key={a.id}>
                  <td className="py-3 px-4 font-mono">{a.applicationCode}</td>
                  <td className="py-3 px-4"><p className="font-semibold">{a.fullName}</p><p className="text-slate-500">{a.email} · {a.mobile}</p></td>
                  <td className="py-3 px-4">{a.city}, {a.state} · {a.preferredWorkType}</td>
                  <td className="py-3 px-4">{a.status}</td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {a.status === 'PENDING' && (
                      <>
                        <button type="button" onClick={() => handleReviewApp(a.id, 'APPROVED')} className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">Approve</button>
                        <button type="button" onClick={() => handleReviewApp(a.id, 'REJECTED')} className="font-semibold text-red-600 hover:underline">Reject</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ATTENDANCE */}
      {tab === 'attendance' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Employee Attendance</h2>
              <p className="text-xs text-slate-500">Applicable only to salaried employees. Independent Sales Partners are excluded.</p>
            </div>
            {user?.workerType !== 'PARTNER' && (
              <button type="button" onClick={handleCheckIn} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white">Mark Present Today</button>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {attendance.length === 0 ? <p className="text-slate-500 py-4">No attendance records yet.</p> : attendance.map((at) => (
              <div key={at.id} className="py-2 flex justify-between"><span className="font-mono">{at.date}</span><span>{at.status}</span></div>
            ))}
          </div>
        </div>
      )}

      {/* SECURITY & AUDIT */}
      {tab === 'security' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold inline-flex items-center gap-1.5"><Shield className="w-4 h-4 text-blue-700" /> Your Account MFA (RFC 6238 TOTP)</h2>
                <p className="text-xs text-slate-500 mt-0.5">Status: {user?.mfaEnabled ? 'Enabled and protecting sign-ins' : 'Not enabled yet'}</p>
              </div>
              {!user?.mfaEnabled && !mfaSecret && (
                <button type="button" onClick={startMfaEnroll} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white">Enable MFA</button>
              )}
            </div>
            {mfaSecret && (
              <div className="pt-2 space-y-2 text-xs">
                <p>Add this key to Google Authenticator / Authy: <span className="font-mono font-semibold">{mfaSecret}</span></p>
                <div className="flex gap-2 max-w-xs">
                  <input placeholder="6-digit code" value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono" />
                  <button type="button" onClick={confirmMfaEnroll} className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white">Verify</button>
                </div>
              </div>
            )}
          </div>

          {security && (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">Active & Recent Sessions</div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950/50 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr><th className="py-2.5 px-4">User</th><th className="py-2.5 px-4">IP</th><th className="py-2.5 px-4">MFA</th><th className="py-2.5 px-4">State</th><th className="py-2.5 px-4 text-right">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {security.sessions.slice(0, 10).map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 px-4"><p className="font-medium">{s.userName}</p><p className="text-slate-500">{s.userEmail}</p></td>
                        <td className="py-2.5 px-4 font-mono">{s.ipAddress}</td>
                        <td className="py-2.5 px-4">{s.mfaVerified ? 'Verified' : 'Standard'}</td>
                        <td className="py-2.5 px-4">{s.revoked ? 'Revoked' : 'Active'}</td>
                        <td className="py-2.5 px-4 text-right">
                          {!s.revoked && can('security.revoke_sessions') && (
                            <button type="button" onClick={() => handleRevokeSession(s.id)} className="inline-flex items-center gap-1 text-red-600 font-medium hover:underline">
                              <LogOut className="w-3.5 h-3.5" /> Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h3 className="text-xs font-semibold mb-3">Login History (Real DB Records)</h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-72 overflow-y-auto">
                    {security.loginHistory.map((lh) => (
                      <div key={lh.id} className="py-2 flex justify-between gap-2">
                        <div><span className="font-medium">{lh.email}</span> · {lh.method} · {lh.success ? 'Success' : lh.failureReason || 'Failed'}</div>
                        <span className="font-mono text-slate-400 shrink-0">{new Date(lh.createdAt).toLocaleTimeString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h3 className="text-xs font-semibold mb-3">Audit Logs</h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-72 overflow-y-auto">
                    {security.auditLogs.map((al) => (
                      <div key={al.id} className="py-2 flex justify-between gap-2">
                        <div><span className="font-medium">{al.action}</span> · {al.actorEmail || 'System'}</div>
                        <span className="font-mono text-slate-400 shrink-0">{new Date(al.createdAt).toLocaleTimeString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
