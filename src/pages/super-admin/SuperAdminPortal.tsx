import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  Activity,
  BarChart3,
  Briefcase,
  Building2,
  CreditCard,
  Database,
  FileArchive,
  FileText,
  FolderKanban,
  Globe,
  Headphones,
  Inbox,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Tag,
  TrendingUp,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { BrandMark } from '../../components/BrandMark';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../lib/businessLogic';
import { CrmView } from '../portal/CrmView';
import { FinanceView } from '../portal/FinanceView';
import { OperationsView } from '../portal/OperationsView';
import { HrSecurityView } from '../portal/HrSecurityView';
import { DashboardView } from '../portal/DashboardView';
import { SuperAdminCatalogModules } from './SuperAdminCatalogModules';
import { SuperAdminCmsModules } from './SuperAdminCmsModules';
import { SuperAdminSystemModules } from './SuperAdminSystemModules';
import { SuperAdminPaymentSettings } from './SuperAdminPaymentSettings';
import { PaymentCenterView } from '../portal/PaymentCenterView';

type ModuleId =
  | 'overview'
  | 'company'
  | 'products'
  | 'services'
  | 'pricing'
  | 'staff'
  | 'rbac'
  | 'crm'
  | 'sales'
  | 'commissions'
  | 'finance'
  | 'payment_settings'
  | 'website_sync'
  | 'invoices'
  | 'projects'
  | 'website'
  | 'content'
  | 'careers'
  | 'enquiries'
  | 'marketing'
  | 'whatsapp'
  | 'email'
  | 'analytics'
  | 'support'
  | 'documents'
  | 'security'
  | 'backups'
  | 'settings';

interface NavGroup {
  label: string;
  items: Array<{ id: ModuleId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Command',
    items: [
      { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
      { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
    ],
  },
  {
    label: 'Commercial & Catalogue',
    items: [
      { id: 'company', label: 'Company Management', icon: Building2 },
      { id: 'products', label: 'Product Management', icon: Package },
      { id: 'services', label: 'Service Management', icon: Layers },
      { id: 'pricing', label: 'Custom Pricing', icon: Tag },
      { id: 'marketing', label: 'Marketing & Offers', icon: Megaphone },
    ],
  },
  {
    label: 'Revenue & Delivery',
    items: [
      { id: 'crm', label: 'CRM & Leads', icon: Users },
      { id: 'sales', label: 'Sales Management', icon: TrendingUp },
      { id: 'commissions', label: 'Commission Management', icon: IndianRupee },
      { id: 'finance', label: 'Payment Center', icon: CreditCard },
      { id: 'invoices', label: 'Invoice Management', icon: Receipt },
      { id: 'projects', label: 'Project Management', icon: FolderKanban },
      { id: 'support', label: 'Customer Support', icon: Headphones },
    ],
  },
  {
    label: 'People & Website',
    items: [
      { id: 'staff', label: 'Staff Management', icon: UserCog },
      { id: 'careers', label: 'Career & Recruitment', icon: Briefcase },
      { id: 'website', label: 'Website Management', icon: Globe },
      { id: 'website_sync', label: 'Website Integration', icon: Globe },
      { id: 'content', label: 'Content Management', icon: FileText },
      { id: 'enquiries', label: 'Customer Enquiries', icon: Inbox },
    ],
  },
  {
    label: 'Comms & Governance',
    items: [
      { id: 'whatsapp', label: 'WhatsApp (Payment Only)', icon: MessageSquare },
      { id: 'email', label: 'Email Management', icon: Mail },
      { id: 'documents', label: 'Documents & Agreements', icon: FileArchive },
      { id: 'rbac', label: 'Roles & Permissions', icon: Lock },
      { id: 'payment_settings', label: 'Payment Settings', icon: Settings },
      { id: 'security', label: 'Security Center', icon: ShieldCheck },
      { id: 'backups', label: 'Backup & Restore', icon: Database },
      { id: 'settings', label: 'Settings & Integrations', icon: Settings },
    ],
  },
];

interface OverviewData {
  authority: {
    emailHint: string;
    googleIdentityBound: boolean;
    requireGoogleOAuth: boolean;
    requireMfa: boolean;
    googleUidBoundAt: string | null;
  } | null;
  metrics: {
    totalRevenuePaise: number;
    pendingPaymentsPaise: number;
    totalExpensesPaise: number;
    netOperatingPaise: number;
    totalLeads: number;
    convertedLeads: number;
    totalStaff: number;
    activeStaff: number;
    pendingApplications: number;
    totalProducts: number;
    activeServices: number;
    totalOrders: number;
    activeProjects: number;
    commPendingPaise: number;
    commPayablePaise: number;
    commPaidPaise: number;
    websiteVisitors: number;
    openEnquiries: number;
    openTickets: number;
    activeSessions: number;
    lastBackupAt: string | null;
  };
  visitorSources: Array<{ source: string; total: number }>;
  leadSources: Array<{ source: string; total: number }>;
  securityAlerts: Array<{ id: string; eventType: string; severity: string; description: string; createdAt: string }>;
}

export const SuperAdminPortal: React.FC = () => {
  const { user, logout, theme, toggleTheme, apiFetch } = useAuth();
  const navigate = useNavigate();
  const [active, setActive] = useState<ModuleId>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await apiFetch('/api/super-admin/overview');
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'Unable to load executive overview.');
        return;
      }
      setOverview(d);
    } catch {
      setErr('Network error while loading Control Center metrics.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (active === 'overview') void loadOverview();
  }, [active, loadOverview]);

  const activeTitle =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === active)?.label ?? 'Executive Overview';

  const handleLogout = async () => {
    await logout();
    navigate('/super-admin/login');
  };

  const renderSidebarContent = () => (
    <>
      <div className="p-4 border-b border-slate-800/80">
        <Link to="/super-admin/dashboard" className="block">
          <BrandMark darkText={false} />
        </Link>
        <p className="mt-2 text-[10px] font-semibold uppercase tracking-widest text-blue-400">
          Super Admin Control Center
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActive(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors text-left ${
                      isActive
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <item.icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-800/80 space-y-2.5">
        <div className="text-xs">
          <p className="font-semibold text-white truncate">{user?.fullName}</p>
          <p className="text-[11px] text-emerald-400 truncate">Verified Founder · MFA Active</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-700 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>
    </>
  );

  const renderModule = () => {
    switch (active) {
      case 'overview':
        return (
          <div className="space-y-6">
            {err && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-700 dark:text-red-300">
                {err}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold tracking-tight">Enterprise Snapshot</h2>
                <p className="text-xs text-slate-500">
                  Live database metrics across all 25 FIXBYTE INDIA modules.
                </p>
              </div>
              <button
                type="button"
                onClick={loadOverview}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>

            {overview && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { label: 'Total Verified Revenue', value: formatINR(overview.metrics.totalRevenuePaise), sub: `${overview.metrics.totalOrders} orders` },
                    { label: 'Pending Payments', value: formatINR(overview.metrics.pendingPaymentsPaise), sub: 'Awaiting Finance check' },
                    { label: 'Net Operating Position', value: formatINR(overview.metrics.netOperatingPaise), sub: `Expenses ${formatINR(overview.metrics.totalExpensesPaise)}` },
                    { label: 'Commission Payable', value: formatINR(overview.metrics.commPayablePaise), sub: `Pending ${formatINR(overview.metrics.commPendingPaise)}` },
                    { label: 'Leads & Conversions', value: `${overview.metrics.totalLeads} / ${overview.metrics.convertedLeads}`, sub: `${overview.metrics.openEnquiries} open web enquiries` },
                    { label: 'Active Staff & Apps', value: `${overview.metrics.activeStaff} / ${overview.metrics.pendingApplications}`, sub: `${overview.metrics.totalStaff} total records` },
                    { label: 'Catalogue & Projects', value: `${overview.metrics.totalProducts}P · ${overview.metrics.activeServices}S`, sub: `${overview.metrics.activeProjects} active projects` },
                    { label: 'Visitors & Support', value: `${overview.metrics.websiteVisitors}`, sub: `${overview.metrics.openTickets} open tickets · ${overview.metrics.activeSessions} sessions` },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
                    >
                      <p className="text-[11px] font-medium text-slate-500">{card.label}</p>
                      <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {card.value}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">{card.sub}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                    <h3 className="text-sm font-semibold mb-3">Lead Sources</h3>
                    {overview.leadSources.length === 0 ? (
                      <p className="text-xs text-slate-500 py-12 text-center">No leads recorded yet.</p>
                    ) : (
                      <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={overview.leadSources}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="source" tick={{ fontSize: 11 }} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Bar dataKey="total" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                    <h3 className="text-sm font-semibold mb-3">Website Traffic Sources</h3>
                    {overview.visitorSources.length === 0 ? (
                      <p className="text-xs text-slate-500 py-12 text-center">No visitor tracking events recorded yet.</p>
                    ) : (
                      <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={overview.visitorSources}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="source" tick={{ fontSize: 11 }} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Bar dataKey="total" fill="#0f172a" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                    <div className="flex items-center gap-2 mb-3">
                      <ShieldAlert className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                      <h3 className="text-sm font-semibold">Recent Security Events</h3>
                    </div>
                    {overview.securityAlerts.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">No security alerts logged.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-64 overflow-y-auto">
                        {overview.securityAlerts.map((ev) => (
                          <div key={ev.id} className="py-2.5 flex justify-between gap-4">
                            <div>
                              <span className={`font-mono text-[10px] font-bold mr-2 ${ev.severity === 'CRITICAL' ? 'text-red-600' : ev.severity === 'WARNING' ? 'text-amber-600' : 'text-blue-700'}`}>
                                {ev.severity}
                              </span>
                              <span className="font-semibold">{ev.eventType}</span>
                              <p className="text-slate-500 mt-0.5">{ev.description}</p>
                            </div>
                            <span className="text-[11px] text-slate-400 shrink-0">
                              {new Date(ev.createdAt).toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B192C] text-white p-5 space-y-3 text-xs">
                    <div className="flex items-center gap-2 text-blue-300 font-semibold">
                      <Activity className="w-4 h-4" />
                      Founder Authority Lock
                    </div>
                    <div className="space-y-2 text-slate-300">
                      <p>Authorized Account: <strong className="text-white">{overview.authority?.emailHint}</strong></p>
                      <p>Google UID Binding: <strong className="text-emerald-400">{overview.authority?.googleIdentityBound ? 'Locked' : 'Pending first bind'}</strong></p>
                      <p>Mandatory MFA: <strong className="text-emerald-400">{overview.authority?.requireMfa ? 'Enforced' : 'Optional'}</strong></p>
                      <p>Last Backup: <strong className="text-white">{overview.metrics.lastBackupAt ? new Date(overview.metrics.lastBackupAt).toLocaleDateString('en-IN') : 'None yet'}</strong></p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActive('backups')}
                      className="w-full rounded-lg bg-blue-700 py-2 font-semibold text-white hover:bg-blue-600"
                    >
                      Open Backup & Restore
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        );
      case 'analytics':
        return <DashboardView />;
      case 'products':
        return <SuperAdminCatalogModules key="products" mode="products" />;
      case 'services':
        return <SuperAdminCatalogModules key="services" mode="services" />;
      case 'pricing':
        return <SuperAdminCatalogModules key="pricing" mode="pricing" />;
      case 'crm':
        return <CrmView />;
      case 'sales':
        return <FinanceView key="sales" defaultTab="quotations" />;
      case 'commissions':
        return <FinanceView key="commissions" defaultTab="commissions" />;
      case 'finance':
        return <PaymentCenterView />;
      case 'payment_settings':
        return <SuperAdminPaymentSettings key="payment_settings" mode="payment_settings" />;
      case 'website_sync':
        return <SuperAdminPaymentSettings key="website_sync" mode="website_sync" />;
      case 'invoices':
        return <FinanceView key="invoices" defaultTab="orders" />;
      case 'projects':
        return <OperationsView key="projects" defaultTab="projects" />;
      case 'support':
        return <OperationsView key="support" defaultTab="support" />;
      case 'staff':
        return <HrSecurityView key="staff" defaultTab="staff" />;
      case 'security':
        return <HrSecurityView key="security" defaultTab="security" />;
      case 'website':
        return <SuperAdminCmsModules key="website" mode="website" />;
      case 'content':
        return <SuperAdminCmsModules key="content" mode="content" />;
      case 'careers':
        return <SuperAdminCmsModules key="careers" mode="careers" />;
      case 'enquiries':
        return <SuperAdminCmsModules key="enquiries" mode="enquiries" />;
      case 'marketing':
        return <SuperAdminCmsModules key="marketing" mode="marketing" />;
      case 'company':
        return <SuperAdminSystemModules key="company" mode="company" />;
      case 'rbac':
        return <SuperAdminSystemModules key="rbac" mode="rbac" />;
      case 'whatsapp':
        return <SuperAdminSystemModules key="whatsapp" mode="whatsapp" />;
      case 'email':
        return <SuperAdminSystemModules key="email" mode="email" />;
      case 'documents':
        return <SuperAdminSystemModules key="documents" mode="documents" />;
      case 'backups':
        return <SuperAdminSystemModules key="backups" mode="backups" />;
      case 'settings':
        return <SuperAdminSystemModules key="settings" mode="settings" />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#07111E] text-slate-200 border-r border-slate-800 h-screen sticky top-0">
        {renderSidebarContent()}
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 w-72 bg-[#07111E] text-slate-200 flex flex-col h-full">
            <button
              type="button"
              aria-label="Close sidebar"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-3 top-4 text-slate-300"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open sidebar"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-sm font-bold tracking-tight truncate">{activeTitle}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/staff/login"
              className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              Staff Login
            </Link>
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1480px] w-full mx-auto">
          {renderModule()}
        </main>
      </div>
    </div>
  );
};
