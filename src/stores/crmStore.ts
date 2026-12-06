import { create } from 'zustand';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import type {
  DataMode,
  Organization,
  OrgMember,
  ThemePreference,
  UserProfile,
  WorkspaceDataset,
} from '../types/crm';
import { getAppRuntimeConfig } from '../lib/config/env';
import { getFirebaseServices, testFirestoreConnection } from '../lib/firebase/client';
import type { ICrmRepository } from '../services/repositories/crmRepository';
import { DemoIndexedDbRepository } from '../services/repositories/demoIndexedDbAdapter';
import { FirebaseCrmRepository } from '../services/repositories/firebaseAdapter';

export type NavSection =
  | 'dashboard'
  | 'customers'
  | 'contacts'
  | 'leads'
  | 'pipeline'
  | 'tasks'
  | 'calendar'
  | 'campaigns'
  | 'support'
  | 'reports'
  | 'automation'
  | 'team'
  | 'settings';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface CrmState {
  mode: DataMode;
  firebaseConfigured: boolean;
  configError: string | null;
  authReady: boolean;
  isAuthenticated: boolean;
  currentUser: UserProfile | null;
  organizations: Organization[];
  activeOrgId: string | null;
  workspace: WorkspaceDataset | null;
  currentMember: OrgMember | null;
  loadingWorkspace: boolean;
  workspaceError: string | null;

  activeSection: NavSection;
  selectedCustomerId: string | null;
  selectedOpportunityId: string | null;
  selectedTicketId: string | null;
  searchOpen: boolean;
  theme: ThemePreference;
  toasts: ToastItem[];

  initialize: () => Promise<void>;
  setTheme: (theme: ThemePreference) => void;
  setActiveSection: (section: NavSection) => void;
  openCustomerDetail: (customerId: string) => void;
  openOpportunityDetail: (oppId: string) => void;
  openTicketDetail: (ticketId: string) => void;
  setSearchOpen: (open: boolean) => void;
  addToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;

  switchMode: (mode: DataMode) => void;
  switchOrganization: (orgId: string) => Promise<void>;
  switchDemoPersona: (userId: string) => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  resetDemoWorkspace: () => Promise<void>;

  // Auth actions
  loginDemoAccount: (email: string) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (params: {
    fullName: string;
    email: string;
    password: string;
    organizationName: string;
  }) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  createWorkspaceOrganization: (params: {
    name: string;
    industry: string;
    timezone: string;
    currency: string;
  }) => Promise<void>;
  logout: () => Promise<void>;

  getRepository: () => ICrmRepository;
}

const demoRepo = new DemoIndexedDbRepository();
const firebaseRepo = new FirebaseCrmRepository();
let authUnsubscribe: (() => void) | null = null;

function applyThemeToDom(theme: ThemePreference) {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldBeDark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', shouldBeDark);
}

function getInitialTheme(): ThemePreference {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem('meridian_theme') as ThemePreference | null;
  if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  return 'system';
}

export const useCrmStore = create<CrmState>((set, get) => ({
  mode: getAppRuntimeConfig().dataMode,
  firebaseConfigured: getAppRuntimeConfig().firebaseConfigured,
  configError: getAppRuntimeConfig().firebaseError ?? null,
  authReady: false,
  isAuthenticated: false,
  currentUser: null,
  organizations: [],
  activeOrgId: null,
  workspace: null,
  currentMember: null,
  loadingWorkspace: false,
  workspaceError: null,

  activeSection: 'dashboard',
  selectedCustomerId: null,
  selectedOpportunityId: null,
  selectedTicketId: null,
  searchOpen: false,
  theme: getInitialTheme(),
  toasts: [],

  getRepository: () => (get().mode === 'firebase' ? firebaseRepo : demoRepo),

  setTheme: (theme) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('meridian_theme', theme);
    }
    applyThemeToDom(theme);
    set({ theme });
  },

  setActiveSection: (section) =>
    set({
      activeSection: section,
      selectedCustomerId: null,
      selectedOpportunityId: null,
      selectedTicketId: null,
    }),

  openCustomerDetail: (customerId) =>
    set({ activeSection: 'customers', selectedCustomerId: customerId }),

  openOpportunityDetail: (oppId) =>
    set({ activeSection: 'pipeline', selectedOpportunityId: oppId }),

  openTicketDetail: (ticketId) =>
    set({ activeSection: 'support', selectedTicketId: ticketId }),

  setSearchOpen: (open) => set({ searchOpen: open }),

  addToast: (type, message) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, type, message }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  initialize: async () => {
    applyThemeToDom(get().theme);
    const runtime = getAppRuntimeConfig();
    set({
      mode: runtime.dataMode,
      firebaseConfigured: runtime.firebaseConfigured,
      configError: runtime.firebaseError ?? null,
    });

    if (runtime.firebaseError) {
      set({ authReady: true });
      return;
    }

    if (runtime.dataMode === 'demo') {
      const savedDemoUserId =
        typeof window !== 'undefined'
          ? window.sessionStorage.getItem('meridian_demo_user_id') || 'usr_elena'
          : 'usr_elena';
      const loggedOut =
        typeof window !== 'undefined' &&
        window.sessionStorage.getItem('meridian_demo_logged_out') === '1';

      if (loggedOut) {
        set({ authReady: true, isAuthenticated: false });
        return;
      }

      const orgs = await demoRepo.listUserOrganizations(savedDemoUserId);
      const savedOrgId =
        typeof window !== 'undefined'
          ? window.sessionStorage.getItem('meridian_demo_org_id')
          : null;
      const targetOrgId =
        orgs.find((o) => o.id === savedOrgId)?.id ?? orgs[0]?.id ?? 'org_northstar';

      const ws = await demoRepo.loadWorkspace(targetOrgId, savedDemoUserId);
      const member = ws.members.find((m) => m.userId === savedDemoUserId) ?? ws.members[0];

      set({
        authReady: true,
        isAuthenticated: true,
        currentUser: {
          uid: member.userId,
          email: member.email,
          displayName: member.displayName,
          timezone: ws.organization.timezone,
          theme: get().theme,
          activeOrgId: ws.organization.id,
          emailVerified: true,
          createdAt: member.joinedAt,
          updatedAt: member.updatedAt,
        },
        organizations: orgs,
        activeOrgId: ws.organization.id,
        workspace: ws,
        currentMember: member,
      });
      return;
    }

    // Firebase Production Mode
    await testFirestoreConnection();
    const { auth } = getFirebaseServices();
    if (authUnsubscribe) authUnsubscribe();

    authUnsubscribe = onAuthStateChanged(auth, async (fbUser: FirebaseUser | null) => {
      if (!fbUser) {
        set({
          authReady: true,
          isAuthenticated: false,
          currentUser: null,
          organizations: [],
          activeOrgId: null,
          workspace: null,
          currentMember: null,
        });
        return;
      }

      const userProfile: UserProfile = {
        uid: fbUser.uid,
        email: fbUser.email ?? '',
        displayName: fbUser.displayName ?? fbUser.email ?? 'Enterprise User',
        avatarUrl: fbUser.photoURL ?? undefined,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        theme: get().theme,
        emailVerified: fbUser.emailVerified,
        createdAt: fbUser.metadata.creationTime ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      try {
        const orgs = await firebaseRepo.listUserOrganizations(fbUser.uid);
        if (orgs.length === 0) {
          set({
            authReady: true,
            isAuthenticated: true,
            currentUser: userProfile,
            organizations: [],
            activeOrgId: null,
            workspace: null,
            currentMember: null,
          });
          return;
        }
        const orgId = orgs[0].id;
        const ws = await firebaseRepo.loadWorkspace(orgId, fbUser.uid);
        const member = ws.members.find((m) => m.userId === fbUser.uid) ?? null;
        set({
          authReady: true,
          isAuthenticated: true,
          currentUser: { ...userProfile, activeOrgId: orgId },
          organizations: orgs,
          activeOrgId: orgId,
          workspace: ws,
          currentMember: member,
        });
      } catch (err) {
        set({
          authReady: true,
          isAuthenticated: true,
          currentUser: userProfile,
          workspaceError: err instanceof Error ? err.message : 'Failed to load workspace.',
        });
      }
    });
  },

  switchMode: (mode) => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('meridian_mode_override', mode);
      window.sessionStorage.removeItem('meridian_demo_logged_out');
    }
    set({
      mode,
      authReady: false,
      workspace: null,
      currentMember: null,
      workspaceError: null,
    });
    void get().initialize();
  },

  switchOrganization: async (orgId) => {
    const user = get().currentUser;
    if (!user) return;
    set({ loadingWorkspace: true, workspaceError: null });
    try {
      const ws = await get().getRepository().loadWorkspace(orgId, user.uid);
      const member = ws.members.find((m) => m.userId === user.uid) ?? null;
      if (typeof window !== 'undefined' && get().mode === 'demo') {
        window.sessionStorage.setItem('meridian_demo_org_id', orgId);
      }
      set({
        activeOrgId: orgId,
        workspace: ws,
        currentMember: member,
        loadingWorkspace: false,
        selectedCustomerId: null,
        selectedOpportunityId: null,
        selectedTicketId: null,
      });
      get().addToast('info', `Switched workspace to ${ws.organization.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to switch organization.';
      set({ loadingWorkspace: false, workspaceError: msg });
      get().addToast('error', msg);
    }
  },

  switchDemoPersona: async (userId) => {
    if (get().mode !== 'demo') return;
    const orgId = get().activeOrgId || 'org_northstar';
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('meridian_demo_user_id', userId);
    }
    try {
      const orgs = await demoRepo.listUserOrganizations(userId);
      const targetOrgId = orgs.some((o) => o.id === orgId) ? orgId : orgs[0]?.id;
      if (!targetOrgId) throw new Error('Demo persona has no active organizations.');
      const ws = await demoRepo.loadWorkspace(targetOrgId, userId);
      const member = ws.members.find((m) => m.userId === userId)!;
      set({
        organizations: orgs,
        activeOrgId: targetOrgId,
        workspace: ws,
        currentMember: member,
        currentUser: {
          uid: member.userId,
          email: member.email,
          displayName: member.displayName,
          timezone: ws.organization.timezone,
          theme: get().theme,
          activeOrgId: targetOrgId,
          emailVerified: true,
          createdAt: member.joinedAt,
          updatedAt: member.updatedAt,
        },
      });
      get().addToast('info', `Active Demo Persona: ${member.displayName} (${member.role})`);
    } catch (err) {
      get().addToast('error', err instanceof Error ? err.message : 'Failed to switch persona');
    }
  },

  refreshWorkspace: async () => {
    const { activeOrgId, currentUser } = get();
    if (!activeOrgId || !currentUser) return;
    try {
      const ws = await get().getRepository().loadWorkspace(activeOrgId, currentUser.uid);
      const member = ws.members.find((m) => m.userId === currentUser.uid) ?? null;
      set({ workspace: ws, currentMember: member, workspaceError: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to refresh workspace.';
      set({ workspaceError: msg });
    }
  },

  resetDemoWorkspace: async () => {
    if (get().mode !== 'demo') return;
    await demoRepo.resetDemoData();
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('meridian_demo_user_id', 'usr_elena');
      window.sessionStorage.setItem('meridian_demo_org_id', 'org_northstar');
    }
    await get().initialize();
    get().addToast('success', 'Demo dataset restored to initial baseline.');
  },

  loginDemoAccount: async (email) => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('meridian_demo_logged_out');
    }
    const ws = await demoRepo.loadWorkspace('org_northstar', 'usr_elena');
    const found =
      ws.members.find((m) => m.email.toLowerCase() === email.trim().toLowerCase()) ??
      ws.members[0];
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('meridian_demo_user_id', found.userId);
      window.sessionStorage.setItem('meridian_demo_org_id', 'org_northstar');
    }
    await get().initialize();
  },

  loginWithEmail: async (email, password) => {
    const { auth } = getFirebaseServices();
    await setPersistence(auth, browserLocalPersistence);
    await signInWithEmailAndPassword(auth, email, password);
  },

  registerWithEmail: async ({ fullName, email, password, organizationName }) => {
    const { auth } = getFirebaseServices();
    await setPersistence(auth, browserLocalPersistence);
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: fullName });
    await sendEmailVerification(cred.user);
    await firebaseRepo.createOrganization(
      {
        name: organizationName,
        industry: 'Enterprise',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        currency: 'USD',
      },
      { uid: cred.user.uid, email, displayName: fullName }
    );
  },

  loginWithGoogle: async () => {
    const { auth, googleProvider } = getFirebaseServices();
    await setPersistence(auth, browserLocalPersistence);
    await signInWithPopup(auth, googleProvider);
  },

  sendResetEmail: async (email) => {
    const { auth } = getFirebaseServices();
    await sendPasswordResetEmail(auth, email);
  },

  resendVerificationEmail: async () => {
    const { auth } = getFirebaseServices();
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
      get().addToast('success', 'Verification email sent. Please check your inbox.');
    }
  },

  createWorkspaceOrganization: async ({ name, industry, timezone, currency }) => {
    const user = get().currentUser;
    if (!user) throw new Error('Must be signed in to create an organization.');
    const org = await get()
      .getRepository()
      .createOrganization(
        { name, industry, timezone, currency },
        { uid: user.uid, email: user.email, displayName: user.displayName }
      );
    const orgs = await get().getRepository().listUserOrganizations(user.uid, user.email);
    set({ organizations: orgs });
    await get().switchOrganization(org.id);
  },

  logout: async () => {
    if (get().mode === 'firebase') {
      const { auth } = getFirebaseServices();
      await signOut(auth);
    } else if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('meridian_demo_logged_out', '1');
    }
    set({
      isAuthenticated: false,
      currentUser: null,
      workspace: null,
      currentMember: null,
      activeOrgId: null,
    });
  },
}));
