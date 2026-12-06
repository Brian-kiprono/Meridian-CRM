import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  Upload,
  Edit3,
} from 'lucide-react';
import type { ActivityType, Customer, CustomerStatus, CustomerType } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { customerInputSchema } from '../../schemas/crmSchemas';
import { hasPermission } from '../../lib/security/rbac';
import { formatCurrency, formatDate, formatDateTime } from '../../lib/utils/formatters';
import { buildCsvString, downloadCsv } from '../../lib/utils/csv';
import {
  Button,
  EmptyState,
  inputClassName,
  labelClassName,
  ModalDialog,
  Panel,
  StatusTag,
} from '../../components/ui/Primitives';
import { CsvImportModal } from '../../components/data-display/CsvImportModal';
import { FileAttachmentsPanel } from '../../components/data-display/FileAttachmentsPanel';

const STATUS_TONE: Record<CustomerStatus, 'success' | 'info' | 'warning' | 'danger' | 'neutral'> = {
  active: 'success',
  onboarding: 'info',
  at_risk: 'warning',
  churned: 'danger',
  archived: 'neutral',
};

export function CustomersModule() {
  const {
    workspace,
    activeOrgId,
    currentMember,
    selectedCustomerId,
    openCustomerDetail,
    openOpportunityDetail,
    setActiveSection,
    getRepository,
    refreshWorkspace,
    addToast,
  } = useCrmStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'name' | 'annualRevenue' | 'updatedAt'>('updatedAt');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Customer form state
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('United States');
  const [ownerId, setOwnerId] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('enterprise');
  const [status, setStatus] = useState<CustomerStatus>('active');
  const [source, setSource] = useState('Direct Sales');
  const [annualRevenue, setAnnualRevenue] = useState('0');
  const [notes, setNotes] = useState('');

  // Customer 360 Activity log composer
  const [detailTab, setDetailTab] = useState<'overview' | 'contacts' | 'opportunities' | 'timeline' | 'files'>('overview');
  const [actType, setActType] = useState<ActivityType>('call');
  const [actSubject, setActSubject] = useState('');
  const [actBody, setActBody] = useState('');

  const filtered = useMemo(() => {
    if (!workspace) return [];
    const q = search.trim().toLowerCase();
    return workspace.customers
      .filter((c) => {
        if (statusFilter === 'all' && c.status === 'archived') return false;
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (typeFilter !== 'all' && c.customerType !== typeFilter) return false;
        if (
          q &&
          !c.name.toLowerCase().includes(q) &&
          !c.industry.toLowerCase().includes(q) &&
          !c.email.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'annualRevenue') return b.annualRevenue - a.annualRevenue;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [workspace, search, statusFilter, typeFilter, sortBy]);

  if (!workspace || !currentMember || !activeOrgId) return null;

  const canWrite = hasPermission(currentMember.role, 'customers:write');
  const canDelete = hasPermission(currentMember.role, 'customers:delete');
  const canExport = hasPermission(currentMember.role, 'reports:export');
  const canImport = hasPermission(currentMember.role, 'import_export:execute');
  const currency = workspace.organization.currency;

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setIndustry('Enterprise Software');
    setEmail('');
    setPhone('');
    setWebsite('');
    setAddress('');
    setCountry('United States');
    setOwnerId(currentMember.userId);
    setCustomerType('enterprise');
    setStatus('active');
    setSource('Direct Sales');
    setAnnualRevenue('100000');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setIndustry(c.industry);
    setEmail(c.email);
    setPhone(c.phone);
    setWebsite(c.website);
    setAddress(c.address);
    setCountry(c.country);
    setOwnerId(c.ownerId);
    setCustomerType(c.customerType);
    setStatus(c.status);
    setSource(c.source);
    setAnnualRevenue(String(c.annualRevenue));
    setNotes(c.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = customerInputSchema.safeParse({
      name,
      industry,
      email,
      phone,
      website,
      address,
      country,
      ownerId: ownerId || currentMember.userId,
      customerType,
      status,
      source,
      annualRevenue,
      notes,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Invalid customer fields.');
      return;
    }
    setSaving(true);
    try {
      await getRepository().upsertCustomer(
        activeOrgId,
        { ...parsed.data, id: editing?.id },
        currentMember
      );
      await refreshWorkspace();
      setModalOpen(false);
      addToast('success', editing ? 'Customer updated.' : 'Customer account created.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    if (!window.confirm(`Permanently delete customer "${c.name}"?`)) return;
    try {
      await getRepository().deleteCustomer(activeOrgId, c.id, currentMember);
      await refreshWorkspace();
      if (selectedCustomerId === c.id) setActiveSection('customers');
      addToast('info', `Deleted ${c.name}.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to delete customer.');
    }
  };

  const handleExport = () => {
    const csv = buildCsvString(
      filtered.map((c) => ({
        name: c.name,
        industry: c.industry,
        type: c.customerType,
        status: c.status,
        email: c.email,
        phone: c.phone,
        country: c.country,
        annualRevenue: c.annualRevenue,
      })),
      [
        { key: 'name', header: 'Customer Name' },
        { key: 'industry', header: 'Industry' },
        { key: 'type', header: 'Segment' },
        { key: 'status', header: 'Status' },
        { key: 'email', header: 'Email' },
        { key: 'phone', header: 'Phone' },
        { key: 'country', header: 'Country' },
        { key: 'annualRevenue', header: `Annual Revenue (${currency})` },
      ]
    );
    downloadCsv(`${workspace.organization.id}_customers.csv`, csv);
    addToast('success', `Exported ${filtered.length} customer records.`);
  };

  const handleLogInteraction = async (customer: Customer, e: React.FormEvent) => {
    e.preventDefault();
    if (!actSubject.trim()) return;
    try {
      await getRepository().logActivity(
        activeOrgId,
        {
          type: actType,
          subject: actSubject.trim(),
          body: actBody.trim(),
          customerId: customer.id,
          occurredAt: new Date().toISOString(),
        },
        currentMember
      );
      setActSubject('');
      setActBody('');
      await refreshWorkspace();
      addToast('success', 'Interaction logged to customer timeline.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to log activity.');
    }
  };

  // CUSTOMER 360 DETAIL VIEW
  const detailCustomer = selectedCustomerId
    ? workspace.customers.find((c) => c.id === selectedCustomerId)
    : null;

  if (detailCustomer) {
    const owner = workspace.members.find((m) => m.userId === detailCustomer.ownerId);
    const relContacts = workspace.contacts.filter((c) => c.customerId === detailCustomer.id);
    const relOpps = workspace.opportunities.filter((o) => o.customerId === detailCustomer.id);
    const relTasks = workspace.tasks.filter((t) => t.customerId === detailCustomer.id);
    const relActivities = workspace.activities.filter((a) => a.customerId === detailCustomer.id);
    const relTickets = workspace.supportTickets.filter((t) => t.customerId === detailCustomer.id);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setActiveSection('customers')}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Customers
            </Button>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
                  {detailCustomer.name}
                </h1>
                <StatusTag
                  label={detailCustomer.status.replace('_', ' ')}
                  tone={STATUS_TONE[detailCustomer.status]}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {detailCustomer.industry} · Owner: {owner?.displayName || 'Unassigned'} · Annual
                Revenue: {formatCurrency(detailCustomer.annualRevenue, currency)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canWrite && (
              <Button size="sm" variant="secondary" onClick={() => openEditModal(detailCustomer)}>
                <Edit3 className="w-3.5 h-3.5" />
                Edit Account
              </Button>
            )}
            {canDelete && (
              <Button size="sm" variant="danger" onClick={() => void handleDelete(detailCustomer)}>
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </Button>
            )}
          </div>
        </div>

        {/* Customer 360 Sub-Navigation */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md w-fit overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'contacts', label: `Contacts (${relContacts.length})` },
              { id: 'opportunities', label: `Opportunities (${relOpps.length})` },
              { id: 'timeline', label: `Timeline & Tasks (${relActivities.length + relTasks.length})` },
              { id: 'files', label: 'Files' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                detailTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {detailTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Panel className="lg:col-span-5 p-5 space-y-3 text-xs">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Account Profile
              </h2>
              <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <dt className="text-slate-500">Segment</dt>
                <dd className="font-medium capitalize">{detailCustomer.customerType.replace('_', ' ')}</dd>
                <dt className="text-slate-500">Primary Email</dt>
                <dd className="font-medium truncate">{detailCustomer.email || '—'}</dd>
                <dt className="text-slate-500">Phone</dt>
                <dd className="font-medium font-mono">{detailCustomer.phone || '—'}</dd>
                <dt className="text-slate-500">Website</dt>
                <dd className="font-medium truncate">
                  {detailCustomer.website ? (
                    <a
                      href={detailCustomer.website}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 dark:text-blue-400 inline-flex items-center gap-1 hover:underline"
                    >
                      Visit <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    '—'
                  )}
                </dd>
                <dt className="text-slate-500">Location</dt>
                <dd className="font-medium">
                  {[detailCustomer.address, detailCustomer.country].filter(Boolean).join(', ') || '—'}
                </dd>
                <dt className="text-slate-500">Source</dt>
                <dd className="font-medium">{detailCustomer.source || '—'}</dd>
                <dt className="text-slate-500">Created</dt>
                <dd className="font-mono tabular-nums">{formatDate(detailCustomer.createdAt)}</dd>
              </dl>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-slate-500 mb-1">Account Notes</div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {detailCustomer.notes || 'No notes recorded.'}
                </p>
              </div>
            </Panel>

            <Panel className="lg:col-span-7 p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500">Open Pipeline</div>
                  <div className="text-lg font-semibold font-mono tabular-nums mt-0.5">
                    {formatCurrency(
                      relOpps
                        .filter((o) => o.stage !== 'closed_won' && o.stage !== 'closed_lost')
                        .reduce((s, o) => s + o.value, 0),
                      currency
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Closed Won</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatCurrency(
                      relOpps
                        .filter((o) => o.stage === 'closed_won')
                        .reduce((s, o) => s + o.value, 0),
                      currency
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Support Cases</div>
                  <div className="text-lg font-semibold font-mono tabular-nums mt-0.5">
                    {relTickets.length}
                  </div>
                </div>
              </div>

              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Recent Interactions & Tasks
              </h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {relActivities.length === 0 && relTasks.length === 0 ? (
                  <p className="text-xs text-slate-500">No interactions recorded yet.</p>
                ) : (
                  relActivities.slice(0, 5).map((act) => (
                    <div
                      key={act.id}
                      className="p-2.5 rounded border border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          [{act.type.toUpperCase()}] {act.subject}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {formatDateTime(act.occurredAt, workspace.organization.timezone)}
                        </span>
                      </div>
                      {act.body && (
                        <p className="text-slate-600 dark:text-slate-400 mt-1">{act.body}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </Panel>
          </div>
        )}

        {detailTab === 'contacts' && (
          <Panel className="p-5">
            {relContacts.length === 0 ? (
              <EmptyState
                title="No linked contacts"
                description="Associate contacts with this customer from the Contacts directory."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 text-left">Name</th>
                      <th className="py-2 text-left">Job Title</th>
                      <th className="py-2 text-left">Email</th>
                      <th className="py-2 text-left">Phone</th>
                      <th className="py-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {relContacts.map((ct) => (
                      <tr key={ct.id}>
                        <td className="py-2.5 font-medium">
                          {ct.firstName} {ct.lastName}
                        </td>
                        <td className="py-2.5 text-slate-600 dark:text-slate-400">{ct.jobTitle || '—'}</td>
                        <td className="py-2.5 font-mono">{ct.email}</td>
                        <td className="py-2.5 font-mono">{ct.phone || '—'}</td>
                        <td className="py-2.5">
                          <StatusTag label={ct.status} tone={ct.status === 'active' ? 'success' : 'neutral'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}

        {detailTab === 'opportunities' && (
          <Panel className="p-5">
            {relOpps.length === 0 ? (
              <EmptyState
                title="No linked opportunities"
                description="Create a deal for this customer in the Sales Pipeline."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {relOpps.map((o) => (
                  <div key={o.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <button
                        type="button"
                        onClick={() => openOpportunityDetail(o.id)}
                        className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {o.name}
                      </button>
                      <div className="text-slate-500 mt-0.5">
                        Stage: {o.stage.replace('_', ' ')} · Probability: {o.probability}% · Target:{' '}
                        {o.expectedCloseDate}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums font-semibold">
                      {formatCurrency(o.value, currency)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}

        {detailTab === 'timeline' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Panel className="lg:col-span-5 p-5">
              <h3 className="text-sm font-semibold mb-3">Log Customer Interaction</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Record manual call, meeting, email log, or account note. External emails are not
                transmitted without an Email Provider integration.
              </p>
              <form onSubmit={(e) => void handleLogInteraction(detailCustomer, e)} className="space-y-3">
                <div>
                  <label className={labelClassName}>Interaction Type</label>
                  <select
                    value={actType}
                    onChange={(e) => setActType(e.target.value as ActivityType)}
                    className={inputClassName}
                  >
                    <option value="call">Phone Call</option>
                    <option value="meeting">Executive Meeting</option>
                    <option value="email">Logged Email</option>
                    <option value="note">Internal Note</option>
                    <option value="follow_up">Follow-up</option>
                  </select>
                </div>
                <div>
                  <label className={labelClassName}>Subject</label>
                  <input
                    className={inputClassName}
                    required
                    value={actSubject}
                    onChange={(e) => setActSubject(e.target.value)}
                    placeholder="Quarterly roadmap sync"
                  />
                </div>
                <div>
                  <label className={labelClassName}>Summary / Notes</label>
                  <textarea
                    rows={3}
                    className={inputClassName}
                    value={actBody}
                    onChange={(e) => setActBody(e.target.value)}
                    placeholder="Key takeaways and next steps..."
                  />
                </div>
                <Button type="submit" size="sm">
                  Log Interaction
                </Button>
              </form>
            </Panel>

            <Panel className="lg:col-span-7 p-5 space-y-3">
              <h3 className="text-sm font-semibold">Unified Customer Timeline</h3>
              <div className="space-y-2.5 max-h-96 overflow-y-auto">
                {relActivities.map((act) => (
                  <div
                    key={act.id}
                    className="p-3 rounded border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {act.type.toUpperCase()} · {act.subject}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {formatDateTime(act.occurredAt, workspace.organization.timezone)}
                      </span>
                    </div>
                    {act.body && (
                      <p className="text-slate-600 dark:text-slate-400 mt-1">{act.body}</p>
                    )}
                  </div>
                ))}
                {relTasks.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                  >
                    <div>
                      <span className="font-semibold">TASK · {t.title}</span>
                      <div className="text-slate-500 mt-0.5">
                        Due {t.dueDate} · Priority {t.priority}
                      </div>
                    </div>
                    <StatusTag
                      label={t.status.replace('_', ' ')}
                      tone={t.status === 'completed' ? 'success' : 'info'}
                    />
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        )}

        {detailTab === 'files' && (
          <Panel className="p-5">
            <FileAttachmentsPanel
              entityType="customer"
              entityId={detailCustomer.id}
              files={workspace.files}
            />
          </Panel>
        )}
      </div>
    );
  }

  // DIRECTORY VIEW
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            Customer Accounts
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {filtered.length} active records · Click any customer for full Customer 360 history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canImport && (
            <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </Button>
          )}
          {canExport && (
            <Button size="sm" variant="secondary" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          )}
          {canWrite && (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="w-3.5 h-3.5" />
              New Customer
            </Button>
          )}
        </div>
      </div>

      <Panel className="p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by company, industry, or email..."
            className={`${inputClassName} pl-8 !py-1.5 !text-xs`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className={`${inputClassName} !w-auto !py-1.5 !text-xs`}
        >
          <option value="all">All Active Statuses</option>
          <option value="active">Active</option>
          <option value="onboarding">Onboarding</option>
          <option value="at_risk">At Risk</option>
          <option value="churned">Churned</option>
          <option value="archived">Archived</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className={`${inputClassName} !w-auto !py-1.5 !text-xs`}
        >
          <option value="all">All Segments</option>
          <option value="enterprise">Enterprise</option>
          <option value="mid_market">Mid-Market</option>
          <option value="smb">SMB</option>
          <option value="partner">Partner</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className={`${inputClassName} !w-auto !py-1.5 !text-xs`}
        >
          <option value="updatedAt">Sort: Recently Updated</option>
          <option value="name">Sort: Name (A-Z)</option>
          <option value="annualRevenue">Sort: Annual Revenue</option>
        </select>
      </Panel>

      {paginated.length === 0 ? (
        <EmptyState
          title="No matching customer accounts"
          description="Adjust your search filters or create a new enterprise customer account."
          action={
            canWrite ? (
              <Button size="sm" onClick={openCreateModal}>
                Create First Customer
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                  <th className="px-4 py-2.5 text-left font-medium">Segment</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  <th className="px-4 py-2.5 text-left font-medium">Account Owner</th>
                  <th className="px-4 py-2.5 text-right font-medium">Annual Revenue</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginated.map((c) => {
                  const owner = workspace.members.find((m) => m.userId === c.ownerId);
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openCustomerDetail(c.id)}
                          className="font-semibold text-blue-600 dark:text-blue-400 hover:underline text-left cursor-pointer"
                        >
                          {c.name}
                        </button>
                        <div className="text-[11px] text-slate-500">{c.industry}</div>
                      </td>
                      <td className="px-4 py-3 capitalize">{c.customerType.replace('_', ' ')}</td>
                      <td className="px-4 py-3">
                        <StatusTag
                          label={c.status.replace('_', ' ')}
                          tone={STATUS_TONE[c.status]}
                        />
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {owner?.displayName || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(c.annualRevenue, currency)}
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        <Button size="sm" variant="ghost" onClick={() => openCustomerDetail(c.id)}>
                          360°
                        </Button>
                        {canWrite && (
                          <Button size="sm" variant="ghost" onClick={() => openEditModal(c)}>
                            Edit
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {page} of {totalPages} ({filtered.length} records)
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {/* Create / Edit Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'New Customer Account'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && (
            <div className="p-2.5 rounded bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelClassName}>Organization / Customer Name *</label>
              <input
                className={inputClassName}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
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
            <div>
              <label className={labelClassName}>Segment</label>
              <select
                className={inputClassName}
                value={customerType}
                onChange={(e) => setCustomerType(e.target.value as CustomerType)}
              >
                <option value="enterprise">Enterprise</option>
                <option value="mid_market">Mid-Market</option>
                <option value="smb">SMB</option>
                <option value="partner">Partner</option>
              </select>
            </div>
            <div>
              <label className={labelClassName}>Status</label>
              <select
                className={inputClassName}
                value={status}
                onChange={(e) => setStatus(e.target.value as CustomerStatus)}
              >
                <option value="active">Active</option>
                <option value="onboarding">Onboarding</option>
                <option value="at_risk">At Risk</option>
                <option value="churned">Churned</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div>
              <label className={labelClassName}>Account Owner</label>
              <select
                className={inputClassName}
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
              >
                {workspace.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName}>Primary Email</label>
              <input
                type="email"
                className={inputClassName}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Phone</label>
              <input
                className={inputClassName}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Website</label>
              <input
                className={inputClassName}
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://company.com"
              />
            </div>
            <div>
              <label className={labelClassName}>Annual Revenue ({currency})</label>
              <input
                type="number"
                min="0"
                className={inputClassName}
                value={annualRevenue}
                onChange={(e) => setAnnualRevenue(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Country</label>
              <input
                className={inputClassName}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Source</label>
              <input
                className={inputClassName}
                value={source}
                onChange={(e) => setSource(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClassName}>Notes</label>
              <textarea
                rows={3}
                className={inputClassName}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Customer'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <CsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        entityLabel="Customers"
        fields={[
          { key: 'name', label: 'Customer Name', required: true },
          { key: 'industry', label: 'Industry' },
          { key: 'email', label: 'Email' },
          { key: 'phone', label: 'Phone' },
          { key: 'country', label: 'Country' },
          { key: 'annualRevenue', label: 'Annual Revenue' },
        ]}
        existingEmails={workspace.customers.map((c) => c.email).filter(Boolean)}
        onImportRows={async (rows) => {
          let imported = 0;
          const errors: string[] = [];
          for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            const parsed = customerInputSchema.safeParse({
              name: r.name,
              industry: r.industry || 'Enterprise',
              email: r.email || '',
              phone: r.phone || '',
              country: r.country || 'United States',
              annualRevenue: Number(r.annualRevenue || 0) || 0,
              ownerId: currentMember.userId,
            });
            if (!parsed.success) {
              errors.push(`Row ${i + 1}: ${parsed.error.issues[0]?.message}`);
              continue;
            }
            await getRepository().upsertCustomer(activeOrgId, parsed.data, currentMember);
            imported++;
          }
          await refreshWorkspace();
          return { imported, errors };
        }}
      />
    </div>
  );
}
