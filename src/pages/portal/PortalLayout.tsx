import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  IndianRupee,
  FolderKanban,
  ShieldCheck,
  Menu,
  X,
  Sun,
  Moon,
  Bell,
  LogOut,
  BookOpen,
} from 'lucide-react';
import { BrandMark } from '../../components/BrandMark';
import { PWAInstallButton } from '../../components/PWAInstallButton';
import { useAuth } from '../../context/AuthContext';
import { getDashboardRouteForRole, ROLE_LABELS, type RoleCode } from '../../lib/businessLogic';

export const PortalLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout, theme, toggleTheme, apiFetch } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<Array<{ id: string; title: string; message: string; isRead: boolean }>>([]);

  useEffect(() => {
    apiFetch('/api/notifications')
      .then((r) => (r.ok ? r.json() : { notifications: [] }))
      .then((d) => setNotifs(d.notifications ?? []))
      .catch(() => {});
  }, [apiFetch, location.pathname]);

  const unreadCount = notifs.filter((n) => !n.isRead).length;
  const homeRoute = user ? getDashboardRouteForRole(user.roleCode) : '/admin/dashboard';

  const navItems = [
    { label: 'Dashboard', to: homeRoute, icon: LayoutDashboard, show: true },
    { label: 'CRM & Customers', to: '/portal/crm', icon: Users, show: user?.roleCode !== 'DEVELOPER' },
    { label: 'Sales & Finance', to: '/portal/finance', icon: IndianRupee, show: user?.roleCode !== 'DEVELOPER' },
    { label: 'Operations', to: '/portal/operations', icon: FolderKanban, show: true },
    { label: 'Training Center', to: '/staff/training', icon: BookOpen, show: true },
    { label: 'HR & Security', to: '/portal/hr-security', icon: ShieldCheck, show: true },
  ].filter((n) => n.show);

  const handleLogout = async () => {
    const dest = user?.roleCode === 'SUPER_ADMIN' ? '/super-admin/login' : user?.roleCode === 'ADMIN' ? '/admin/login' : '/staff/login';
    await logout();
    navigate(dest);
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Dark Navy Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0B192C] text-slate-200 border-r border-slate-800">
        <div className="p-5 border-b border-slate-800/80">
          <Link to={homeRoute}>
            <BrandMark darkText={false} />
          </Link>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active =
              location.pathname === item.to ||
              (item.label === 'Dashboard' && location.pathname.endsWith('/dashboard'));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{user?.fullName}</p>
            <p className="text-slate-400 truncate">
              {user ? ROLE_LABELS[user.roleCode as RoleCode] ?? user.roleCode : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-700 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 w-64 bg-[#0B192C] text-slate-200 flex flex-col p-4">
            <div className="flex items-center justify-between mb-6">
              <BrandMark darkText={false} compact />
              <button type="button" aria-label="Close navigation" onClick={() => setDrawerOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setDrawerOpen(false)}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    location.pathname === item.to ? 'bg-blue-700 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </Link>
              ))}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-slate-700 py-2 text-xs text-slate-200"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              FIXBYTE INDIA · Enterprise Portal
            </span>
          </div>

          <div className="flex items-center gap-2 relative">
            <PWAInstallButton />
            <button
              type="button"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="ml-1 font-mono text-[10px] font-bold text-blue-700 dark:text-blue-400">
                  {unreadCount}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 top-12 w-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-3 z-50">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-semibold">Notifications</span>
                  <button type="button" onClick={markAllRead} className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline">
                    Mark all read
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto text-xs">
                  {notifs.length === 0 ? (
                    <p className="py-4 text-center text-slate-500">All caught up.</p>
                  ) : (
                    notifs.map((n) => (
                      <div key={n.id} className="py-2">
                        <p className="font-medium text-slate-900 dark:text-white">{n.title}</p>
                        <p className="text-slate-500 text-[11px]">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto pb-20 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-around no-print">
        {navItems.slice(0, 4).map((item) => {
          const active = location.pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center gap-0.5 text-[10px] font-medium px-2 py-1 ${
                active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500'
              }`}
            >
              <item.icon className="w-4 h-4" />
              <span>{item.label.split(' ')[0]}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
