import { useEffect } from 'react';
import { useCrmStore } from './stores/crmStore';
import { ErrorBoundary } from './components/feedback/ErrorBoundary';
import { ToastContainer } from './components/feedback/ToastContainer';
import { AppShell } from './components/layout/AppShell';
import { GlobalSearchModal } from './components/layout/GlobalSearchModal';
import { AuthScreen } from './features/auth/AuthScreen';
import { ExecutiveDashboard } from './features/dashboard/ExecutiveDashboard';
import { CustomersModule } from './features/customers/CustomersModule';
import { ContactsModule } from './features/contacts/ContactsModule';
import { LeadsModule } from './features/leads/LeadsModule';
import { SalesPipelineModule } from './features/opportunities/SalesPipelineModule';
import { TasksActivityModule } from './features/tasks/TasksActivityModule';
import { CalendarModule } from './features/calendar/CalendarModule';
import { CampaignsModule } from './features/campaigns/CampaignsModule';
import { SupportModule } from './features/support/SupportModule';
import { ReportsModule } from './features/reports/ReportsModule';
import { AutomationModule } from './features/automation/AutomationModule';
import { TeamModule } from './features/team/TeamModule';
import { SettingsModule } from './features/settings/SettingsModule';

function ActiveSectionContent() {
  const activeSection = useCrmStore((s) => s.activeSection);

  switch (activeSection) {
    case 'dashboard':
      return <ExecutiveDashboard />;
    case 'customers':
      return <CustomersModule />;
    case 'contacts':
      return <ContactsModule />;
    case 'leads':
      return <LeadsModule />;
    case 'pipeline':
      return <SalesPipelineModule />;
    case 'tasks':
      return <TasksActivityModule />;
    case 'calendar':
      return <CalendarModule />;
    case 'campaigns':
      return <CampaignsModule />;
    case 'support':
      return <SupportModule />;
    case 'reports':
      return <ReportsModule />;
    case 'automation':
      return <AutomationModule />;
    case 'team':
      return <TeamModule />;
    case 'settings':
      return <SettingsModule />;
    default:
      return <ExecutiveDashboard />;
  }
}

function MeridianWorkspaceRouter() {
  const {
    mode,
    configError,
    authReady,
    isAuthenticated,
    currentUser,
    workspace,
    currentMember,
    loadingWorkspace,
    workspaceError,
    initialize,
    refreshWorkspace,
  } = useCrmStore();

  useEffect(() => {
    void initialize();
  }, [initialize]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <div className="h-5 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-3 w-full bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-28 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg" />
        </div>
      </div>
    );
  }

  const requiresEmailVerification =
    mode === 'firebase' && isAuthenticated && currentUser && !currentUser.emailVerified;

  if (
    configError ||
    !isAuthenticated ||
    requiresEmailVerification ||
    !workspace ||
    !currentMember
  ) {
    if (isAuthenticated && !requiresEmailVerification && loadingWorkspace) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="text-sm text-slate-600 dark:text-slate-300">
            Loading organization workspace...
          </div>
        </div>
      );
    }

    if (isAuthenticated && !requiresEmailVerification && workspaceError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
            <h2 className="text-base font-semibold text-red-600 dark:text-red-400">
              Workspace Access Error
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">{workspaceError}</p>
            <button
              type="button"
              onClick={() => void refreshWorkspace()}
              className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700"
            >
              Retry Workspace Load
            </button>
          </div>
        </div>
      );
    }

    return <AuthScreen />;
  }

  return (
    <AppShell>
      <ActiveSectionContent />
      <GlobalSearchModal />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MeridianWorkspaceRouter />
      <ToastContainer />
    </ErrorBoundary>
  );
}
