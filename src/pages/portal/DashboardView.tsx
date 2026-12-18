import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileBarChart2,
  Headphones,
  IndianRupee,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatINR, ROLE_LABELS, type RoleCode } from '../../lib/businessLogic';

interface SummaryResponse {
  range: string;
  isFinanceViewer: boolean;
  kpis: {
    totalStaff: number;
    activeStaff: number;
    activePartners: number;
    pendingApplications: number;
    totalLeads: number;
    newLeads: number;
    qualifiedLeads: number;
    followUpsDue: number;
    convertedLeads: number;
    lostLeads: number;
    totalCustomers: number;
    totalOrders: number;
    totalRevenuePaise: number;
    pendingPaymentsPaise: number;
    totalExpensesPaise: number;
    netOperatingPaise: number;
    commPendingPaise: number;
    commApprovedPaise: number;
    commPaidPaise: number;
    activeProjects: number;
    completedProjects: number;
    openTickets: number;
  };
  charts: {
    stateSales: Array<{ state: string; revenuePaise: number; orders: number }>;
    pipeline: Array<{ stage: string; count: number }>;
  };
  recentActivity: Array<{
    id: string;
    action: string;
    actorEmail: string | null;
    entityType: string;
    createdAt: string;
  }>;
}

interface LeadPreview {
  id: string;
  leadCode: string;
  customerName: string;
  status: string;
  followUpDate: string | null;
  phone: string;
}

interface NotifPreview {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

const DATE_RANGES = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'month', label: 'Month' },
  { id: 'all', label: 'All Time' },
];

export const DashboardView: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const [range, setRange] = useState('today');
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [leads, setLeads] = useState<LeadPreview[]>([]);
  const [notifs, setNotifs] = useState<NotifPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(
    async (selectedRange: string) => {
      setLoading(true);
      setError(null);
      try {
        const [sumRes, notifRes, leadsRes] = await Promise.all([
          apiFetch(`/api/dashboard/summary?range=${selectedRange}`),
          apiFetch('/api/notifications'),
          user?.roleCode === 'DEVELOPER' ? Promise.resolve(null) : apiFetch('/api/leads'),
        ]);
        const json = await sumRes.json();
        if (!sumRes.ok) throw new Error(json.error || 'Failed to load dashboard.');
        setData(json);
        if (notifRes.ok) {
          const nData = await notifRes.json();
          setNotifs(nData.notifications ?? []);
        }
        if (leadsRes && leadsRes.ok) {
          const lData = await leadsRes.json();
          setLeads(lData.leads ?? []);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, user?.roleCode],
  );

  useEffect(() => {
    void loadSummary(range);
  }, [range, loadSummary]);

  const roleLabel = user ? ROLE_LABELS[user.roleCode as RoleCode] ?? user.roleCode : 'Staff';
  const k = data?.kpis;
  const isDev = user?.roleCode === 'DEVELOPER' || user?.roleCode === 'DESIGNER';
  const unreadNotifs = notifs.filter((n) => !n.isRead).length;

  const initials = (user?.fullName ?? 'FB')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  // Follow-up list from live leads
  const todayStr = new Date().toISOString().slice(0, 10);
  const followUpLeads = leads
    .filter((l) => l.followUpDate && l.status !== 'Won' && l.status !== 'Lost')
    .sort((a, b) => (a.followUpDate ?? '').localeCompare(b.followUpDate ?? ''))
    .slice(0, 6);

  // Compact current-month calendar
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDayIdx = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const followUpDaySet = new Set<number>();
  for (const l of leads) {
    if (l.followUpDate && l.followUpDate.startsWith(monthPrefix)) {
      followUpDaySet.add(Number(l.followUpDate.slice(8, 10)));
    }
  }

  const quickNavItems = [
    { label: "Today's Tasks", to: '/portal/operations', icon: ClipboardList, show: true },
    { label: 'My Leads', to: '/portal/crm', icon: Users, show: !isDev },
    { label: 'My Customers', to: '/portal/crm', icon: UserCheck, show: !isDev },
    { label: 'Follow-ups', to: '/portal/crm', icon: Clock, show: !isDev },
    { label: 'My Sales', to: '/portal/finance', icon: TrendingUp, show: !isDev },
    { label: 'Commission', to: '/portal/finance', icon: IndianRupee, show: !isDev },
    { label: 'Training', to: '/staff/training', icon: BookOpen, show: true },
    { label: 'Support', to: '/staff/support', icon: Headphones, show: true },
  ].filter((i) => i.show);

  const metrics = isDev
    ? [
        { label: "Today's Tasks", value: k?.activeProjects ?? 0, sub: 'Assigned active projects', to: '/portal/operations' },
        { label: 'Completed Work', value: k?.completedProjects ?? 0, sub: 'Delivered or completed', to: '/portal/operations' },
        { label: 'Notifications', value: unreadNotifs, sub: `${notifs.length} total alerts`, to: '#notifications' },
        { label: 'Support Tickets', value: k?.openTickets ?? 0, sub: 'Open queue', to: '/staff/support' },
      ]
    : [
        { label: 'My Leads', value: k?.totalLeads ?? 0, sub: `${k?.newLeads ?? 0} new · ${k?.qualifiedLeads ?? 0} qualified`, to: '/portal/crm' },
        { label: 'My Customers', value: k?.totalCustomers ?? 0, sub: `${k?.convertedLeads ?? 0} won deals`, to: '/portal/crm' },
        { label: 'Follow-ups', value: k?.followUpsDue ?? 0, sub: 'Scheduled follow-ups', to: '/portal/crm' },
        { label: 'My Sales', value: formatINR(k?.totalRevenuePaise ?? 0), sub: `${k?.totalOrders ?? 0} verified orders`, to: '/portal/finance', mono: true },
        { label: 'My Earnings', value: formatINR(k?.commPaidPaise ?? 0), sub: 'Paid commission total', to: '/portal/finance', mono: true },
        { label: 'Commission', value: formatINR((k?.commPendingPaise ?? 0) + (k?.commApprovedPaise ?? 0)), sub: `${formatINR(k?.commPendingPaise ?? 0)} pending`, to: '/portal/finance', mono: true },
        { label: "Today's Tasks", value: k?.activeProjects ?? 0, sub: `${k?.completedProjects ?? 0} completed`, to: '/portal/operations' },
        { label: 'Notifications', value: unreadNotifs, sub: `${k?.openTickets ?? 0} open support`, to: '/staff/support' },
      ];

  return (
    <div className="space-y-5">
      {/* Staff Identity & Compact Quick-Access Work Nav (JobHai-inspired Employer Dashboard Header) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-13 h-13 rounded-full bg-blue-700 text-white font-bold text-base flex items-center justify-center shrink-0 select-none">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  {user?.fullName}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wide">
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                  {user?.status ?? 'ACTIVE'}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                  ID: {user?.staffCode ?? 'PENDING'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{roleLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{user?.workerType}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isDev && (
              <Link
                to="/portal/crm"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Lead
              </Link>
            )}
            <button
              type="button"
              onClick={() => loadSummary(range)}
              aria-label="Refresh workspace"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Compact Quick-Access Work Navigation Under Employee Name */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          {quickNavItems.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-600 hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap"
            >
              <item.icon className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              {item.label}
            </Link>
          ))}
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Daily Report Date Filter + Metric Cards */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <FileBarChart2 className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
          Daily Reports &amp; Summary
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {DATE_RANGES.map((dr) => (
            <button
              key={dr.id}
              type="button"
              onClick={() => setRange(dr.id)}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                range === dr.id
                  ? 'bg-white dark:bg-slate-950 text-blue-700 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {dr.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {metrics.map((m) => (
          <Link
            key={m.label}
            to={m.to.startsWith('#') ? '/portal/operations' : m.to}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-500 transition-colors"
          >
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{m.label}</p>
            <p
              className={`mt-1.5 text-xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums ${
                'mono' in m && m.mono ? 'font-mono' : ''
              }`}
            >
              {loading && !data ? '—' : m.value}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.sub}</p>
          </Link>
        ))}
      </div>

      {/* Main Practical Work Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Today's Tasks & Follow-ups + Notifications */}
        <div className="lg:col-span-8 space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                {isDev ? "Today's Tasks" : 'Follow-ups & Active Leads'}
              </h2>
              <Link to={isDev ? '/portal/operations' : '/portal/crm'} className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">
                View All
              </Link>
            </div>
            {followUpLeads.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <CheckCircle2 className="w-7 h-7 mx-auto mb-2 text-slate-300 dark:text-slate-700" />
                {isDev
                  ? 'No urgent escalations. Open Operations to track assigned project tasks.'
                  : 'No pending follow-ups scheduled. Add follow-up dates inside CRM to see them here.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {followUpLeads.map((lead) => {
                  const isDueToday = lead.followUpDate?.slice(0, 10) === todayStr;
                  return (
                    <div key={lead.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {lead.customerName}{' '}
                          <span className="font-mono font-normal text-slate-400">{lead.leadCode}</span>
                        </p>
                        <p className="text-slate-500 text-[11px]">{lead.phone} · {lead.status}</p>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold shrink-0 ${
                          isDueToday ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500'
                        }`}
                      >
                        {isDueToday ? 'TODAY' : lead.followUpDate?.slice(0, 10)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div id="notifications" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Bell className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Notifications &amp; Recent Activity
              </h2>
              <span className="text-[11px] font-semibold text-slate-500">{unreadNotifs} unread</span>
            </div>
            {notifs.length === 0 && (!data || data.recentActivity.length === 0) ? (
              <p className="text-xs text-slate-500 py-4 text-center">You are all caught up.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-60 overflow-y-auto">
                {notifs.slice(0, 5).map((n) => (
                  <div key={n.id} className="py-2.5 flex justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                      <p className="text-slate-500 text-[11px]">{n.message}</p>
                    </div>
                    {!n.isRead && <span className="text-[10px] font-bold text-blue-700 shrink-0">NEW</span>}
                  </div>
                ))}
                {(data?.recentActivity ?? []).slice(0, 5).map((item) => (
                  <div key={item.id} className="py-2.5 flex justify-between gap-3">
                    <span className="text-slate-700 dark:text-slate-300">
                      {item.action.replace(/_/g, ' ')} · <span className="text-slate-500">{item.entityType}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {new Date(item.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Quick Actions + Work Calendar + Support */}
        <div className="lg:col-span-4 space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-bold mb-3">Quick Actions</h2>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {!isDev && (
                <>
                  <Link to="/portal/crm" className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 font-semibold text-center hover:border-blue-600 hover:text-blue-700">
                    New Lead
                  </Link>
                  <Link to="/portal/finance" className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 font-semibold text-center hover:border-blue-600 hover:text-blue-700">
                    Request Quote
                  </Link>
                </>
              )}
              <Link to="/portal/operations" className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 font-semibold text-center hover:border-blue-600 hover:text-blue-700">
                My Tasks
              </Link>
              <Link to="/staff/support" className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 font-semibold text-center hover:border-blue-600 hover:text-blue-700">
                Get Support
              </Link>
              <Link to="/staff/training" className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 font-semibold text-center hover:border-blue-600 hover:text-blue-700">
                Training
              </Link>
              <Link to="/portal/hr-security" className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 font-semibold text-center hover:border-blue-600 hover:text-blue-700">
                Attendance
              </Link>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Work Calendar
              </h2>
              <span className="text-[11px] font-semibold text-slate-500">
                {now.toLocaleString('en-IN', { month: 'short', year: 'numeric' })}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400 mb-1">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
                <span key={`${d}-${idx}`}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
              {Array.from({ length: firstDayIdx }).map((_, i) => (
                <span key={`empty-${i}`} />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const day = idx + 1;
                const isToday = day === now.getDate();
                const hasFollowUp = followUpDaySet.has(day);
                return (
                  <span
                    key={day}
                    className={`h-7 flex items-center justify-center rounded-md tabular-nums ${
                      isToday
                        ? 'bg-blue-700 text-white font-bold'
                        : hasFollowUp
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800'
                          : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {day}
                  </span>
                );
              })}
            </div>
            <p className="mt-2.5 text-[10px] text-slate-500">
              Highlighted dates indicate scheduled lead follow-ups.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
