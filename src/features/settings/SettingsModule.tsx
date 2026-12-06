import { useEffect, useState } from 'react';
import {
  Building2,
  Database,
  FileCode2,
  Globe,
  Plug,
  Plus,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import type { ThemePreference } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { hasPermission } from '../../lib/security/rbac';
import { INTEGRATION_CATALOG } from '../../services/integrations/adapters';
import { formatCurrency, formatDateTime } from '../../lib/utils/formatters';
import {
  Button,
  Panel,
  StatusTag,
  inputClassName,
  labelClassName,
} from '../../components/ui/Primitives';

export function SettingsModule() {
  const {
    mode,
    firebaseConfigured,
    workspace,
    activeOrgId,
    currentUser,
    currentMember,
    theme,
    setTheme,
    switchMode,
    resetDemoWorkspace,
    createWorkspaceOrganization,
    getRepository,
    refreshWorkspace,
    addToast,
  } = useCrmStore();

  const [tab, setTab] = useState<'personal' | 'organization' | 'crm' | 'integrations' | 'audit'>(
    'organization'
  );

  // Org fields
  const [orgName, setOrgName] = useState('');
  const [orgIndustry, setOrgIndustry] = useState('');
  const [orgWebsite, setOrgWebsite] = useState('');
  const [orgAddress, setOrgAddress] = useState('');
  const [orgCurrency, setOrgCurrency] = useState('USD');
  const [orgTimezone, setOrgTimezone] = useState('America/New_York');

  // New Product
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCategory, setProdCategory] = useState('Core Platform');
  const [prodPrice, setProdPrice] = useState(12000);

  // New Custom Field
  const [cfEntity, setCfEntity] = useState<'customer' | 'lead' | 'opportunity'>('customer');
  const [cfLabel, setCfLabel] = useState('');
  const [cfKey, setCfKey] = useState('');
  const [cfType, setCfType] = useState<'text' | 'number' | 'select'>('text');

  // New Workspace Org
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgIndustry, setNewOrgIndustry] = useState('SaaS');

  const [serverIntegrations, setServerIntegrations] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (workspace) {
      setOrgName(workspace.organization.name);
      setOrgIndustry(workspace.organization.industry);
      setOrgWebsite(workspace.organization.website);
      setOrgAddress(workspace.organization.address);
      setOrgCurrency(workspace.organization.currency);
      setOrgTimezone(workspace.organization.timezone);
    }
  }, [workspace]);

  useEffect(() => {
    fetch('/api/integrations/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Record<string, boolean> | null) => {
        if (data && typeof data === 'object') {
          setServerIntegrations(data);
        }
      })
      .catch(() => {
        // Offline or static preview
      });
  }, []);

  if (!workspace || !currentMember || !activeOrgId || !currentUser) return null;

  const canManageSettings = hasPermission(currentMember.role, 'settings:manage');
  const canReadAudit = hasPermission(currentMember.role, 'audit:read');
  const tz = workspace.organization.timezone;

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) return;
    setSaving(true);
    try {
      await getRepository().updateOrganization(
        activeOrgId,
        {
          name: orgName.trim(),
          industry: orgIndustry.trim(),
          website: orgWebsite.trim(),
          address: orgAddress.trim(),
          currency: orgCurrency,
          timezone: orgTimezone,
        },
        currentMember
      );
      await refreshWorkspace();
      addToast('success', 'Organization profile saved.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to save organization.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim() || !prodSku.trim()) return;
    setSaving(true);
    try {
      await getRepository().upsertProduct(
        activeOrgId,
        {
          name: prodName.trim(),
          sku: prodSku.trim(),
          category: prodCategory.trim(),
          unitPrice: Number(prodPrice),
          billingCycle: 'annual',
          active: true,
        },
        currentMember
      );
      await refreshWorkspace();
      setProdName('');
      setProdSku('');
      addToast('success', 'Product catalog item added.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to add product.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustomField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfLabel.trim() || !cfKey.trim()) return;
    setSaving(true);
    try {
      await getRepository().upsertCustomField(
        activeOrgId,
        {
          entityType: cfEntity,
          label: cfLabel.trim(),
          key: cfKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
          fieldType: cfType,
          required: false,
        },
        currentMember
      );
      await refreshWorkspace();
      setCfLabel('');
      setCfKey('');
      addToast('success', 'Custom field definition created.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to add custom field.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    setSaving(true);
    try {
      await createWorkspaceOrganization({
        name: newOrgName.trim(),
        industry: newOrgIndustry.trim() || 'Enterprise',
        timezone: orgTimezone,
        currency: orgCurrency,
      });
      setNewOrgName('');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to create organization.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
          Workspace Settings & Architecture Controls
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Configure appearance, multi-tenant organization profile, product catalog, custom fields,
          mode, and audit logs
        </p>
      </div>

      {/* Sub-navigation */}
      <Panel className="p-2 flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'organization', label: 'Organization' },
            { id: 'personal', label: 'Personal & Theme' },
            { id: 'crm', label: 'Products & Custom Fields' },
            { id: 'integrations', label: 'Mode & Integrations' },
            ...(canReadAudit ? [{ id: 'audit', label: 'Security Audit Log' }] : []),
          ] as { id: typeof tab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </Panel>

      {tab === 'personal' && (
        <Panel className="p-5 space-y-5 max-w-2xl">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Personal Profile & Theme Preference
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Signed in as {currentUser.displayName} ({currentUser.email})
            </p>
          </div>
          <div>
            <label className={labelClassName}>Appearance Theme</label>
            <div className="grid grid-cols-3 gap-2">
              {(['light', 'dark', 'system'] as ThemePreference[]).map((pref) => (
                <button
                  key={pref}
                  type="button"
                  onClick={() => setTheme(pref)}
                  className={`py-2 px-3 rounded-md border text-xs font-medium capitalize cursor-pointer ${
                    theme === pref
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {pref}
                </button>
              ))}
            </div>
          </div>
        </Panel>
      )}

      {tab === 'organization' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Panel className="p-5 lg:col-span-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
              Organization Profile ({workspace.organization.id})
            </h2>
            <form onSubmit={(e) => void handleSaveOrg(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClassName}>Organization Name</label>
                  <input
                    disabled={!canManageSettings}
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className={inputClassName}
                  />
                </div>
                <div>
                  <label className={labelClassName}>Industry</label>
                  <input
                    disabled={!canManageSettings}
                    value={orgIndustry}
                    onChange={(e) => setOrgIndustry(e.target.value)}
                    className={inputClassName}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClassName}>Website</label>
                  <input
                    disabled={!canManageSettings}
                    value={orgWebsite}
                    onChange={(e) => setOrgWebsite(e.target.value)}
                    className={inputClassName}
                  />
                </div>
                <div>
                  <label className={labelClassName}>Headquarters Address</label>
                  <input
                    disabled={!canManageSettings}
                    value={orgAddress}
                    onChange={(e) => setOrgAddress(e.target.value)}
                    className={inputClassName}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClassName}>Reporting Currency</label>
                  <select
                    disabled={!canManageSettings}
                    value={orgCurrency}
                    onChange={(e) => setOrgCurrency(e.target.value)}
                    className={inputClassName}
                  >
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
                <div>
                  <label className={labelClassName}>Default Timezone</label>
                  <select
                    disabled={!canManageSettings}
                    value={orgTimezone}
                    onChange={(e) => setOrgTimezone(e.target.value)}
                    className={inputClassName}
                  >
                    <option value="America/New_York">America/New_York</option>
                    <option value="America/Los_Angeles">America/Los_Angeles</option>
                    <option value="Europe/London">Europe/London</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>
              </div>
              {canManageSettings && (
                <div className="flex justify-end">
                  <Button type="submit" disabled={saving}>
                    {saving ? 'Saving...' : 'Save Organization Settings'}
                  </Button>
                </div>
              )}
            </form>
          </Panel>

          <Panel className="p-5 space-y-4 h-fit">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Create Additional Tenant
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Provision a brand-new isolated organization workspace under your user account.
            </p>
            <form onSubmit={(e) => void handleCreateOrg(e)} className="space-y-3">
              <div>
                <label className={labelClassName}>New Organization Name</label>
                <input
                  required
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  className={inputClassName}
                  placeholder="e.g., Meridian Europe GmbH"
                />
              </div>
              <div>
                <label className={labelClassName}>Industry</label>
                <input
                  value={newOrgIndustry}
                  onChange={(e) => setNewOrgIndustry(e.target.value)}
                  className={inputClassName}
                />
              </div>
              <Button type="submit" variant="secondary" className="w-full" disabled={saving}>
                <Plus className="w-3.5 h-3.5" />
                Provision Organization
              </Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === 'crm' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel className="p-4 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Product Catalog ({workspace.products.length})
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {workspace.products.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                    <div className="text-slate-500">
                      SKU: {p.sku} · {p.category} · {p.billingCycle}
                    </div>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(p.unitPrice, workspace.organization.currency)}
                  </span>
                </div>
              ))}
            </div>

            {canManageSettings && (
              <form
                onSubmit={(e) => void handleAddProduct(e)}
                className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Add Product
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Product name"
                    className={inputClassName}
                  />
                  <input
                    required
                    value={prodSku}
                    onChange={(e) => setProdSku(e.target.value)}
                    placeholder="SKU (e.g., MRD-ENT)"
                    className={inputClassName}
                  />
                  <input
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    placeholder="Category"
                    className={inputClassName}
                  />
                  <input
                    type="number"
                    min={0}
                    value={prodPrice}
                    onChange={(e) => setProdPrice(Number(e.target.value))}
                    placeholder="Annual unit price"
                    className={inputClassName}
                  />
                </div>
                <Button size="sm" type="submit" disabled={saving}>
                  Add Product
                </Button>
              </form>
            )}
          </Panel>

          <Panel className="p-4 space-y-4">
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Custom Field Definitions ({workspace.customFields.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {workspace.customFields.map((cf) => (
                <div key={cf.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{cf.label}</div>
                    <div className="text-slate-500 font-mono text-[11px]">
                      {cf.entityType}.{cf.key} ({cf.fieldType})
                    </div>
                  </div>
                  <StatusTag label={cf.entityType} tone="neutral" />
                </div>
              ))}
            </div>

            {canManageSettings && (
              <form
                onSubmit={(e) => void handleAddCustomField(e)}
                className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Add Custom Field
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={cfEntity}
                    onChange={(e) =>
                      setCfEntity(e.target.value as 'customer' | 'lead' | 'opportunity')
                    }
                    className={inputClassName}
                  >
                    <option value="customer">Customer</option>
                    <option value="lead">Lead</option>
                    <option value="opportunity">Opportunity</option>
                  </select>
                  <select
                    value={cfType}
                    onChange={(e) => setCfType(e.target.value as 'text' | 'number' | 'select')}
                    className={inputClassName}
                  >
                    <option value="text">Text</option>
                    <option value="number">Number</option>
                    <option value="select">Select</option>
                  </select>
                  <input
                    required
                    value={cfLabel}
                    onChange={(e) => setCfLabel(e.target.value)}
                    placeholder="Display label"
                    className={inputClassName}
                  />
                  <input
                    required
                    value={cfKey}
                    onChange={(e) => setCfKey(e.target.value)}
                    placeholder="Field key (e.g., region_tier)"
                    className={inputClassName}
                  />
                </div>
                <Button size="sm" type="submit" disabled={saving}>
                  Add Custom Field
                </Button>
              </form>
            )}
          </Panel>
        </div>
      )}

      {tab === 'integrations' && (
        <div className="space-y-4">
          <Panel className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Runtime Data Mode: {mode === 'demo' ? 'Mode A — Local Demo (IndexedDB)' : 'Mode B — Production Firebase'}
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                {firebaseConfigured
                  ? 'Firebase configuration detected (/firebase-applet-config.json). You can switch to Production Firebase Auth + Firestore anytime.'
                  : 'Firebase configuration missing. Running in explicit Local Demo Mode.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {mode === 'demo' ? (
                <>
                  <Button size="sm" variant="secondary" onClick={() => void resetDemoWorkspace()}>
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Demo Data
                  </Button>
                  {firebaseConfigured && (
                    <Button size="sm" onClick={() => switchMode('firebase')}>
                      <Globe className="w-3.5 h-3.5" />
                      Switch to Firebase Mode
                    </Button>
                  )}
                </>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => switchMode('demo')}>
                  Switch to Local Demo Mode
                </Button>
              )}
            </div>
          </Panel>

          <Panel className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Plug className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                External Integrations Status (Unconfigured adapters never simulate delivery)
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {INTEGRATION_CATALOG.map((item) => {
                const configured =
                  item.id in serverIntegrations
                    ? Boolean(serverIntegrations[item.id])
                    : item.configured;
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.name}
                      </span>
                      <StatusTag
                        label={configured ? 'Connected' : 'Credentials Required'}
                        tone={configured ? 'success' : 'warning'}
                      />
                    </div>
                    <p className="text-slate-500">{item.description}</p>
                    <div className="text-[11px] text-slate-500 font-mono">
                      Required env: {item.requiredEnvVars.join(', ')}
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'audit' && canReadAudit && (
        <Panel className="overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Immutable Security & Compliance Audit Log ({workspace.auditLogs.length})
              </h2>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Actor</th>
                  <th className="py-2.5 px-4 font-medium">Action</th>
                  <th className="py-2.5 px-4 font-medium">Resource</th>
                  <th className="py-2.5 px-4 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {[...workspace.auditLogs]
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 tabular-nums text-slate-500">
                        {formatDateTime(log.createdAt, tz)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                        {log.actorEmail}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px]">{log.action}</td>
                      <td className="py-2.5 px-4 text-slate-500">
                        {log.resourceType}:{log.resourceId}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">
                        {log.summary}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
