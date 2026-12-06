import { useMemo, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Monitor,
  Target,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { useCrmStore, type NavSection } from '../../stores/crmStore';
import { hasPermission, ROLE_LABELS, type Permission } from '../../lib/security/rbac';
import { formatDateTime } from '../../lib/utils/formatters';

interface NavItem {
  id: NavSection;
  label: string;
  icon: ReactNode;
  permission: Permission;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Executive Overview', icon: <LayoutDashboard className="w-4 h-4" />, permission: 'dashboard:view' },
  { id: 'customers', label: 'Customers', icon: <Building2 className="w-4 h-4" />, permission: 'customers:read' },
  { id: 'contacts', label: 'Contacts', icon: <Users className="w-4 h-4" />, permission: 'contacts:read' },
  { id: 'leads', label: 'Leads', icon: <Target className="w-4 h-4" />, permission: 'leads:read' },
  { id: 'pipeline', label: 'Sales Pipeline', icon: <Briefcase className="w-4 h-4" />, permission: 'opportunities:read' },
  { id: 'tasks', label: 'Tasks & Activity', icon: <CheckSquare className="w-4 h-4" />, permission: 'tasks:read' },
  { id: 'calendar', label: 'Calendar', icon: <CalendarDays className="w-4 h-4" />, permission: 'calendar:read' },
  { id: 'campaigns', label: 'Campaigns', icon: <Megaphone className="w-4 h-4" />, permission: 'campaigns:read' },
  { id: 'support', label: 'Support Cases', icon: <LifeBuoy className="w-4 h-4" />, permission: 'support:read' },
  { id: 'reports', label: 'Reports & BI', icon: <BarChart3 className="w-4 h-4" />, permission: 'reports:view' },
  { id: 'automation', label: 'Automation', icon: <Workflow className="w-4 h-4" />, permission: 'automation:read' },
  { id: 'team', label: 'Team & Roles', icon: <ShieldCheck className="w-4 h-4" />, permission: 'team:read' },
  { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" />, permission: 'dashboard:view' },
];

export function AppShell({ children }: { children: ReactNode }) {
  const {
    mode,
    workspace,
    organizations,
    activeOrgId,
    currentMember,
    activeSection,
    theme,
    setTheme,
    setActiveSection,
    setSearchOpen,
    switchOrganization,
    switchDemoPersona,
    resetDemoWorkspace,
    logout,
    getRepository,
    refreshWorkspace,
  } = useCrmStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => hasPermission(currentMember?.role, item.permission)),
    [currentMember?.role]
  );

  const myNotifications = useMemo(() => {
    if (!workspace || !currentMember) return [];
    return workspace.notifications.filter((n) => n.recipientId === currentMember.userId);
  }, [workspace, currentMember]);

  const unreadCount = myNotifications.filter((n) => !n.read).length;

  const activeNavLabel =
    NAV_ITEMS.find((n) => n.id === activeSection)?.label ?? 'Workspace';

  const handleMarkAllRead = async () => {
    if (!activeOrgId || !currentMember) return;
    await getRepository().markAllNotificationsRead(activeOrgId, currentMember);
    await refreshWorkspace();
  };

  const handleMarkOneRead = async (id: string) => {
    if (!activeOrgId || !currentMember) return;
    await getRepository().markNotificationRead(activeOrgId, id, currentMember);
    await refreshWorkspace();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand Wordmark */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveSection('dashboard')}
          className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Meridian CRM
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Multi-Tenant Organization Switcher */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 relative">
        <button
          type="button"
          onClick={() => setOrgMenuOpen(!orgMenuOpen)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {workspace?.organization.name || 'Select Workspace'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {workspace?.organization.currency} · {workspace?.organization.timezone}
            </div>
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        {orgMenuOpen && (
          <div className="absolute left-3 right-3 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg py-1">
            {organizations.map((org) => (
              <button
                key={org.id}
                type="button"
                onClick={() => {
                  setOrgMenuOpen(false);
                  if (org.id !== activeOrgId) void switchOrganization(org.id);
                }}
                className={`w-full px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between ${
                  org.id === activeOrgId
                    ? 'font-semibold text-blue-600 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="truncate">{org.name}</span>
                <span className="text-slate-400 shrink-0">{org.currency}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5" aria-label="Primary">
        {visibleNav.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Current User / RBAC Persona Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        {mode === 'demo' && workspace && (
          <div>
            <label
              htmlFor="demo-persona-select"
              className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
            >
              Demo Role Switcher
            </label>
            <select
              id="demo-persona-select"
              value={currentMember?.userId || ''}
              onChange={(e) => void switchDemoPersona(e.target.value)}
              className="w-full px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-800 dark:text-slate-200"
            >
              {workspace.members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.displayName} ({ROLE_LABELS[m.role]})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {currentMember?.displayName || 'User'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {currentMember ? ROLE_LABELS[currentMember.role] : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Transparent Demo Mode Identification Banner */}
        {mode === 'demo' && (
          <div className="no-print bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span>
              Local Demo Mode — Data persists in browser IndexedDB (not cloud production storage).
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void resetDemoWorkspace()}
                className="inline-flex items-center gap-1 font-medium underline hover:no-underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Demo Data
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('settings')}
                className="font-medium underline hover:no-underline cursor-pointer"
              >
                Switch to Firebase Mode
              </button>
            </div>
          </div>
        )}

        {/* Top Bar Contract: Breadcrumb — Search — Actions */}
        <header className="no-print h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline truncate">
                {workspace?.organization.name}
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search CRM</span>
              <kbd className="hidden md:inline font-mono text-[11px] text-slate-400">Ctrl+K</kbd>
            </button>

            {/* Theme Cycle Button */}
            <button
              type="button"
              onClick={() =>
                setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light')
              }
              title={`Theme: ${theme}`}
              aria-label={`Current theme ${theme}, click to switch`}
              className="p-2 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'light' && <Sun className="w-4 h-4" />}
              {theme === 'dark' && <Moon className="w-4 h-4" />}
              {theme === 'system' && <Monitor className="w-4 h-4" />}
            </button>

            {/* Notifications Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label="Notifications"
                className="relative p-2 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold">Notifications ({unreadCount} unread)</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllRead()}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {myNotifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No notifications for your account.
                      </div>
                    ) : (
                      myNotifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void handleMarkOneRead(n.id)}
                          className={`w-full text-left p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                            !n.read ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {n.title}
                            </span>
                            {!n.read && (
                              <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                                Unread
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                            {n.message}
                          </p>
                          <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                            {formatDateTime(n.createdAt, workspace?.organization.timezone)}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
