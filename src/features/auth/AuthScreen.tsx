import { useState } from 'react';
import { AlertTriangle, Building2, Lock, Mail, Shield, ArrowRight } from 'lucide-react';
import { useCrmStore } from '../../stores/crmStore';
import { Button, inputClassName, labelClassName, Panel } from '../../components/ui/Primitives';

type AuthView = 'login' | 'register' | 'forgot';

export function AuthScreen() {
  const {
    mode,
    configError,
    firebaseConfigured,
    isAuthenticated,
    currentUser,
    workspace,
    switchMode,
    loginDemoAccount,
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    sendResetEmail,
    resendVerificationEmail,
    createWorkspaceOrganization,
    logout,
    addToast,
  } = useCrmStore();

  const [view, setView] = useState<AuthView>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [industry, setIndustry] = useState('Software & Cloud');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Configuration Error Guard (no silent fallback)
  if (configError) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <Panel className="max-w-lg w-full p-6">
          <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400 mb-3">
            <AlertTriangle className="w-5 h-5" />
            <h1 className="text-base font-semibold">Firebase Configuration Error</h1>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
            {configError}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => switchMode('demo')} variant="primary">
              Switch to Local Demo Mode
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  // Authenticated in Firebase Mode but unverified email or missing organization
  if (mode === 'firebase' && isAuthenticated && currentUser) {
    if (!currentUser.emailVerified) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
          <Panel className="max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <Mail className="w-5 h-5" />
              <h1 className="text-base font-semibold">Verify Your Work Email</h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Firestore Security Rules require a verified email address before accessing organization
              data. Check <strong>{currentUser.email}</strong> for a verification link.
            </p>
            <div className="flex items-center gap-2">
              <Button onClick={() => void resendVerificationEmail()}>Resend Verification Email</Button>
              <Button variant="secondary" onClick={() => window.location.reload()}>
                I Verified My Email
              </Button>
              <Button variant="ghost" onClick={() => void logout()}>
                Sign Out
              </Button>
            </div>
          </Panel>
        </div>
      );
    }

    if (!workspace) {
      const handleCreateOrg = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!orgName.trim()) return;
        setBusy(true);
        setErrorMsg(null);
        try {
          await createWorkspaceOrganization({
            name: orgName.trim(),
            industry,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            currency: 'USD',
          });
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to create organization.');
        } finally {
          setBusy(false);
        }
      };

      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
          <Panel className="max-w-md w-full p-6">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 mb-2">
              <Building2 className="w-5 h-5" />
              <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Create Your Organization Workspace
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Signed in as {currentUser.email}. Provision an isolated tenant workspace in Cloud
              Firestore.
            </p>
            {errorMsg && (
              <div className="mb-3 p-3 rounded bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleCreateOrg} className="space-y-3">
              <div>
                <label className={labelClassName}>Organization Name</label>
                <input
                  className={inputClassName}
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Acme Enterprise Corp"
                />
              </div>
              <div>
                <label className={labelClassName}>Industry</label>
                <input
                  className={inputClassName}
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-between pt-2">
                <Button type="button" variant="ghost" onClick={() => void logout()}>
                  Sign Out
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? 'Creating...' : 'Create Workspace'}
                </Button>
              </div>
            </form>
          </Panel>
        </div>
      );
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (mode === 'demo') {
        await loginDemoAccount(email || 'elena.vance@northstarcloud.io');
        return;
      }

      if (view === 'login') {
        await loginWithEmail(email, password);
      } else if (view === 'register') {
        if (password.length < 8) {
          throw new Error('Password must be at least 8 characters long.');
        }
        await registerWithEmail({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          organizationName: orgName.trim() || `${fullName.trim()} Workspace`,
        });
        addToast('success', 'Account created. Verification email dispatched.');
      } else {
        await sendResetEmail(email.trim());
        setInfoMsg('Password reset instructions sent if an account exists for that address.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center p-6">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Meridian CRM
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Multi-Tenant Enterprise Revenue & Customer Operations
          </p>
        </div>

        <Panel className="p-6 space-y-5">
          {/* Operating Mode Toggle */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => switchMode('demo')}
              className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                mode === 'demo'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Local Demo Mode
            </button>
            <button
              type="button"
              disabled={!firebaseConfigured}
              onClick={() => switchMode('firebase')}
              className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer disabled:opacity-40 ${
                mode === 'firebase'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Firebase Production
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
              {infoMsg}
            </div>
          )}

          {mode === 'demo' ? (
            <div className="space-y-4">
              <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Demo Mode uses persistent local IndexedDB storage with two pre-seeded tenant
                workspaces (Northstar Cloud Systems & Helios Biotech Group) and all 6 RBAC roles.
              </div>
              <Button
                className="w-full"
                onClick={() => void loginDemoAccount('elena.vance@northstarcloud.io')}
              >
                Enter Demo Workspace as Organization Admin
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {view === 'register' && (
                <>
                  <div>
                    <label className={labelClassName}>Full Name</label>
                    <input
                      className={inputClassName}
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Elena Vance"
                    />
                  </div>
                  <div>
                    <label className={labelClassName}>Organization Name</label>
                    <input
                      className={inputClassName}
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Northstar Cloud Systems"
                    />
                  </div>
                </>
              )}

              <div>
                <label className={labelClassName}>Work Email</label>
                <input
                  type="email"
                  className={inputClassName}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                />
              </div>

              {view !== 'forgot' && (
                <div>
                  <label className={labelClassName}>Password</label>
                  <input
                    type="password"
                    className={inputClassName}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                  />
                </div>
              )}

              <Button type="submit" className="w-full" disabled={busy}>
                <Lock className="w-3.5 h-3.5" />
                {busy
                  ? 'Please wait...'
                  : view === 'login'
                  ? 'Sign In'
                  : view === 'register'
                  ? 'Create Enterprise Account'
                  : 'Send Password Reset Link'}
              </Button>

              {view === 'login' && (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    setErrorMsg(null);
                    void loginWithGoogle().catch((err) =>
                      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.')
                    );
                  }}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Continue with Google
                </Button>
              )}

              <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
                {view === 'login' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setView('register')}
                      className="hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
                    >
                      Register workspace
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('forgot')}
                      className="hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setView('login')}
                    className="hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </form>
          )}
        </Panel>
      </div>
    </div>
  );
}
