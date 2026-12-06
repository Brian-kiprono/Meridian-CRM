import { useMemo, useState } from 'react';
import { ArrowRightCircle, CheckCircle2, Download, Plus, Search, Upload, XCircle } from 'lucide-react';
import type { Lead, LeadStatus } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { leadInputSchema } from '../../schemas/crmSchemas';
import { hasPermission } from '../../lib/security/rbac';
import { formatCurrency } from '../../lib/utils/formatters';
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

const LEAD_TONE: Record<LeadStatus, 'info' | 'warning' | 'success' | 'danger' | 'neutral'> = {
  new: 'info',
  contacted: 'neutral',
  engaged: 'info',
  qualified: 'success',
  unqualified: 'danger',
  converted: 'success',
  archived: 'neutral',
};

export function LeadsModule() {
  const { workspace, activeOrgId, currentMember, getRepository, refreshWorkspace, addToast, openOpportunityDetail } =
    useCrmStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [convertingLead, setConvertingLead] = useState<Lead | null>(null);
  const [convertOppName, setConvertOppName] = useState('');
  const [convertOppValue, setConvertOppValue] = useState('0');
  const [convertPipelineId, setConvertPipelineId] = useState('');

  const [editing, setEditing] = useState<Lead | null>(null);
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [source, setSource] = useState('Inbound Web');
  const [status, setStatus] = useState<LeadStatus>('new');
  const [score, setScore] = useState('65');
  const [estimatedValue, setEstimatedValue] = useState('50000');
  const [ownerId, setOwnerId] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [industry, setIndustry] = useState('Technology');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!workspace) return [];
    const q = search.trim().toLowerCase();
    return workspace.leads.filter((l) => {
      if (statusFilter === 'all' && l.status === 'archived') return false;
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (
        q &&
        !l.name.toLowerCase().includes(q) &&
        !l.company.toLowerCase().includes(q) &&
        !l.email.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace, search, statusFilter]);

  if (!workspace || !currentMember || !activeOrgId) return null;

  const canWrite = hasPermission(currentMember.role, 'leads:write');
  const canConvert = hasPermission(currentMember.role, 'leads:convert');
  const canExport = hasPermission(currentMember.role, 'reports:export');
  const canImport = hasPermission(currentMember.role, 'import_export:execute');
  const currency = workspace.organization.currency;

  const openNew = () => {
    setEditing(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setJobTitle('');
    setSource('Inbound Web');
    setStatus('new');
    setScore('65');
    setEstimatedValue('50000');
    setOwnerId(currentMember.userId);
    setCampaignId('');
    setIndustry('Technology');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (l: Lead) => {
    setEditing(l);
    setName(l.name);
    setCompany(l.company);
    setEmail(l.email);
    setPhone(l.phone);
    setJobTitle(l.jobTitle);
    setSource(l.source);
    setStatus(l.status);
    setScore(String(l.score));
    setEstimatedValue(String(l.estimatedValue));
    setOwnerId(l.ownerId);
    setCampaignId(l.campaignId || '');
    setIndustry(l.industry);
    setNotes(l.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = leadInputSchema.safeParse({
      name,
      company,
      email,
      phone,
      jobTitle,
      source,
      status,
      score,
      ownerId: ownerId || currentMember.userId,
      campaignId: campaignId || undefined,
      estimatedValue,
      industry,
      notes,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Invalid lead values.');
      return;
    }
    try {
      await getRepository().upsertLead(
        activeOrgId,
        { ...parsed.data, id: editing?.id },
        currentMember
      );
      await refreshWorkspace();
      setModalOpen(false);
      addToast('success', editing ? 'Lead updated.' : 'Lead created (automation rules evaluated).');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save lead.');
    }
  };

  const quickStatusChange = async (lead: Lead, nextStatus: LeadStatus) => {
    try {
      await getRepository().upsertLead(
        activeOrgId,
        { ...lead, status: nextStatus },
        currentMember
      );
      await refreshWorkspace();
      addToast('success', `${lead.name} marked as ${nextStatus}.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Status update denied.');
    }
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingLead) return;
    try {
      const res = await getRepository().convertLead(
        activeOrgId,
        convertingLead.id,
        {
          opportunityName: convertOppName.trim() || `${convertingLead.company} Deal`,
          opportunityValue: Number(convertOppValue) || convertingLead.estimatedValue,
          pipelineId: convertPipelineId || workspace.pipelines[0]?.id || '',
        },
        currentMember
      );
      await refreshWorkspace();
      setConvertingLead(null);
      addToast('success', `Lead converted into ${res.customer.name} & ${res.opportunity.name}.`);
      openOpportunityDetail(res.opportunity.id);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Conversion failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Lead Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Qualify inbound prospects and convert cleanly into Customers, Contacts, and Deals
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
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const csv = buildCsvString(
                  filtered.map((l) => ({
                    name: l.name,
                    company: l.company,
                    email: l.email,
                    status: l.status,
                    score: l.score,
                    estimatedValue: l.estimatedValue,
                    source: l.source,
                  })),
                  [
                    { key: 'name', header: 'Lead Name' },
                    { key: 'company', header: 'Company' },
                    { key: 'email', header: 'Email' },
                    { key: 'status', header: 'Status' },
                    { key: 'score', header: 'Score' },
                    { key: 'estimatedValue', header: `Estimated Value (${currency})` },
                    { key: 'source', header: 'Source' },
                  ]
                );
                downloadCsv(`${workspace.organization.id}_leads.csv`, csv);
              }}
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          )}
          {canWrite && (
            <Button size="sm" onClick={openNew}>
              <Plus className="w-3.5 h-3.5" />
              New Lead
            </Button>
          )}
        </div>
      </div>

      <Panel className="p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search leads by name, company, or email..."
            className={`${inputClassName} pl-8 !py-1.5 !text-xs`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClassName} !w-auto !py-1.5 !text-xs`}
        >
          <option value="all">All Active Statuses</option>
          <option value="new">New</option>
          <option value="contacted">Contacted</option>
          <option value="engaged">Engaged</option>
          <option value="qualified">Qualified</option>
          <option value="unqualified">Unqualified</option>
          <option value="converted">Converted</option>
        </select>
      </Panel>

      {filtered.length === 0 ? (
        <EmptyState
          title="No leads match your filters"
          description="Add a new prospect lead or import leads from a campaign CSV."
        />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Lead & Company</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Score</th>
                  <th className="px-4 py-2.5 text-right font-medium">Est. Value</th>
                  <th className="px-4 py-2.5 text-left font-medium">Owner</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((lead) => {
                  const owner = workspace.members.find((m) => m.userId === lead.ownerId);
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {lead.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {lead.company} · {lead.email}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusTag label={lead.status} tone={LEAD_TONE[lead.status]} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{lead.score}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatCurrency(lead.estimatedValue, currency)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {owner?.displayName || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        {canWrite && lead.status !== 'qualified' && lead.status !== 'converted' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Qualify Lead"
                            onClick={() => void quickStatusChange(lead, 'qualified')}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          </Button>
                        )}
                        {canWrite && lead.status !== 'unqualified' && lead.status !== 'converted' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Disqualify Lead"
                            onClick={() => void quickStatusChange(lead, 'unqualified')}
                          >
                            <XCircle className="w-3.5 h-3.5 text-slate-400" />
                          </Button>
                        )}
                        {canConvert && lead.status !== 'converted' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setConvertingLead(lead);
                              setConvertOppName(`${lead.company} — Enterprise Rollout`);
                              setConvertOppValue(String(lead.estimatedValue));
                              setConvertPipelineId(workspace.pipelines[0]?.id || '');
                            }}
                          >
                            <ArrowRightCircle className="w-3.5 h-3.5 text-blue-600" />
                            Convert
                          </Button>
                        )}
                        {canWrite && (
                          <Button size="sm" variant="ghost" onClick={() => openEdit(lead)}>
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
        </Panel>
      )}

      {/* Lead Create/Edit Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Lead: ${editing.name}` : 'Create Lead'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && (
            <div className="p-2.5 rounded bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Full Name *</label>
              <input
                className={inputClassName}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Company *</label>
              <input
                className={inputClassName}
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Email *</label>
              <input
                type="email"
                className={inputClassName}
                required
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
              <label className={labelClassName}>Status</label>
              <select
                className={inputClassName}
                value={status}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
              >
                <option value="new">New</option>
                <option value="contacted">Contacted</option>
                <option value="engaged">Engaged</option>
                <option value="qualified">Qualified</option>
                <option value="unqualified">Unqualified</option>
              </select>
            </div>
            <div>
              <label className={labelClassName}>Lead Score (0-100)</label>
              <input
                type="number"
                min="0"
                max="100"
                className={inputClassName}
                value={score}
                onChange={(e) => setScore(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Estimated Deal Value ({currency})</label>
              <input
                type="number"
                min="0"
                className={inputClassName}
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Assigned Representative</label>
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
              <label className={labelClassName}>Source</label>
              <input
                className={inputClassName}
                value={source}
                onChange={(e) => setSource(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Attributed Campaign</label>
              <select
                className={inputClassName}
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
              >
                <option value="">None</option>
                {workspace.campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClassName}>Notes</label>
              <textarea
                rows={2}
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
            <Button type="submit">{editing ? 'Save Lead' : 'Create Lead'}</Button>
          </div>
        </form>
      </ModalDialog>

      {/* Auditable Lead Conversion Dialog */}
      <ModalDialog
        open={Boolean(convertingLead)}
        onClose={() => setConvertingLead(null)}
        title="Convert Lead to Account & Opportunity"
        subtitle={
          convertingLead
            ? `Creates or links Customer "${convertingLead.company}", Contact "${convertingLead.email}", and an active Opportunity without duplicates.`
            : ''
        }
      >
        {convertingLead && (
          <form onSubmit={handleConvertSubmit} className="space-y-3">
            <div>
              <label className={labelClassName}>Opportunity Title</label>
              <input
                className={inputClassName}
                required
                value={convertOppName}
                onChange={(e) => setConvertOppName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClassName}>Deal Value ({currency})</label>
                <input
                  type="number"
                  min="0"
                  className={inputClassName}
                  value={convertOppValue}
                  onChange={(e) => setConvertOppValue(e.target.value)}
                />
              </div>
              <div>
                <label className={labelClassName}>Target Pipeline</label>
                <select
                  className={inputClassName}
                  value={convertPipelineId}
                  onChange={(e) => setConvertPipelineId(e.target.value)}
                >
                  {workspace.pipelines.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setConvertingLead(null)}>
                Cancel
              </Button>
              <Button type="submit">Convert & Open Opportunity</Button>
            </div>
          </form>
        )}
      </ModalDialog>

      <CsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        entityLabel="Leads"
        fields={[
          { key: 'name', label: 'Lead Name', required: true },
          { key: 'company', label: 'Company', required: true },
          { key: 'email', label: 'Email', required: true },
          { key: 'source', label: 'Source' },
          { key: 'estimatedValue', label: 'Estimated Value' },
        ]}
        existingEmails={workspace.leads.map((l) => l.email)}
        onImportRows={async (rows) => {
          let imported = 0;
          const errors: string[] = [];
          for (let i = 0; i < rows.length; i++) {
            const parsed = leadInputSchema.safeParse({
              ...rows[i],
              estimatedValue: Number(rows[i].estimatedValue || 0) || 0,
              ownerId: currentMember.userId,
            });
            if (!parsed.success) {
              errors.push(`Row ${i + 1}: ${parsed.error.issues[0]?.message}`);
              continue;
            }
            await getRepository().upsertLead(activeOrgId, parsed.data, currentMember);
            imported++;
          }
          await refreshWorkspace();
          return { imported, errors };
        }}
      />
    </div>
  );
}
