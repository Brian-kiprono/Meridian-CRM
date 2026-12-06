import { useMemo, useState } from 'react';
import { Megaphone, Plus } from 'lucide-react';
import type { Campaign, CampaignStatus, CampaignType } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { hasPermission } from '../../lib/security/rbac';
import { calculateMetrics } from '../../services/analytics/metricsEngine';
import { formatCurrency, formatDate } from '../../lib/utils/formatters';
import {
  Button,
  EmptyState,
  ModalDialog,
  Panel,
  StatusTag,
  inputClassName,
  labelClassName,
} from '../../components/ui/Primitives';

const STATUS_TONE: Record<CampaignStatus, 'neutral' | 'success' | 'warning' | 'info'> = {
  draft: 'neutral',
  active: 'success',
  paused: 'warning',
  completed: 'info',
};

export function CampaignsModule() {
  const { workspace, activeOrgId, currentMember, getRepository, refreshWorkspace, addToast } =
    useCrmStore();

  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<CampaignType>('email');
  const [status, setStatus] = useState<CampaignStatus>('active');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10)
  );
  const [targetAudience, setTargetAudience] = useState('');
  const [budget, setBudget] = useState(15000);
  const [expectedRevenue, setExpectedRevenue] = useState(90000);
  const [actualRevenue, setActualRevenue] = useState(0);
  const [saving, setSaving] = useState(false);

  const metrics = useMemo(() => (workspace ? calculateMetrics(workspace) : null), [workspace]);

  if (!workspace || !currentMember || !activeOrgId || !metrics) return null;

  const canWrite = hasPermission(currentMember.role, 'campaigns:write');
  const currency = workspace.organization.currency;
  const tz = workspace.organization.timezone;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setType('email');
    setStatus('active');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate(new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10));
    setTargetAudience('Enterprise Cloud Leaders');
    setBudget(15000);
    setExpectedRevenue(120000);
    setActualRevenue(0);
    setModalOpen(true);
  };

  const openEdit = (c: Campaign) => {
    setEditing(c);
    setName(c.name);
    setType(c.type);
    setStatus(c.status);
    setStartDate(c.startDate.slice(0, 10));
    setEndDate(c.endDate.slice(0, 10));
    setTargetAudience(c.targetAudience);
    setBudget(c.budget);
    setExpectedRevenue(c.expectedRevenue);
    setActualRevenue(c.actualRevenue);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await getRepository().upsertCampaign(
        activeOrgId,
        {
          id: editing?.id,
          name: name.trim(),
          type,
          status,
          startDate,
          endDate,
          targetAudience: targetAudience.trim(),
          budget: Number(budget),
          expectedRevenue: Number(expectedRevenue),
          actualRevenue: Number(actualRevenue),
          ownerId: editing?.ownerId ?? currentMember.userId,
        },
        currentMember
      );
      await refreshWorkspace();
      setModalOpen(false);
      addToast('success', editing ? 'Campaign updated.' : 'Campaign created.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to save campaign.');
    } finally {
      setSaving(false);
    }
  };

  const selectedEntry = metrics.campaignPerformance.find(
    (cp) => cp.campaign.id === selectedCampaignId
  );

  const attributedLeads = selectedEntry
    ? workspace.leads.filter((l) => l.campaignId === selectedEntry.campaign.id)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Sales & Marketing Campaigns
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {workspace.campaigns.length} campaigns · Track budget, lead attribution, and realized ROI
          </p>
        </div>

        {canWrite && (
          <Button size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" />
            New Campaign
          </Button>
        )}
      </div>

      {metrics.campaignPerformance.length === 0 ? (
        <EmptyState
          title="No campaigns launched yet"
          description="Create multi-channel campaigns and attribute incoming leads to measure real ROI."
          action={
            canWrite ? (
              <Button size="sm" onClick={openCreate}>
                <Megaphone className="w-3.5 h-3.5" />
                Create First Campaign
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            {metrics.campaignPerformance.map(
              ({ campaign: c, attributedLeads: count, qualifiedLeads, roiPercent }) => (
                <Panel
                  key={c.id}
                  className={`p-4 transition-colors ${
                    selectedCampaignId === c.id
                      ? 'ring-2 ring-blue-600/30 border-blue-500'
                      : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedCampaignId(c.id)}
                          className="text-sm font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                        >
                          {c.name}
                        </button>
                        <StatusTag label={c.status} tone={STATUS_TONE[c.status]} />
                        <StatusTag label={c.type} tone="neutral" />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Audience: {c.targetAudience} · {formatDate(c.startDate, tz)} to{' '}
                        {formatDate(c.endDate, tz)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelectedCampaignId(c.id)}
                      >
                        Attribution ({count})
                      </Button>
                      {canWrite && (
                        <Button size="sm" variant="secondary" onClick={() => openEdit(c)}>
                          Edit
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <div className="text-slate-500">Budget</div>
                      <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatCurrency(c.budget, currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Expected / Actual</div>
                      <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatCurrency(c.actualRevenue, currency)}{' '}
                        <span className="text-slate-400 font-normal">
                          / {formatCurrency(c.expectedRevenue, currency)}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Attributed Leads</div>
                      <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {count} ({qualifiedLeads} qualified)
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Realized ROI</div>
                      <div
                        className={`font-semibold tabular-nums mt-0.5 ${
                          roiPercent >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {roiPercent >= 0 ? `+${roiPercent}%` : `${roiPercent}%`}
                      </div>
                    </div>
                  </div>
                </Panel>
              )
            )}
          </div>

          <Panel className="p-4 h-fit">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide mb-3">
              {selectedEntry
                ? `Attributed Leads · ${selectedEntry.campaign.name}`
                : 'Lead Attribution Inspector'}
            </h3>
            {!selectedEntry ? (
              <p className="text-xs text-slate-500">
                Select any campaign to inspect leads attributed to it and track qualification yield.
              </p>
            ) : attributedLeads.length === 0 ? (
              <p className="text-xs text-slate-500">
                No leads are currently linked to this campaign. Link leads from the Leads workspace.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {attributedLeads.map((l) => (
                  <li key={l.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {l.name}
                      </span>
                      <StatusTag label={l.status} tone="info" />
                    </div>
                    <div className="text-slate-500 mt-0.5 tabular-nums">
                      {l.company} · Score {l.score} · {formatCurrency(l.estimatedValue, currency)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Campaign' : 'Create Campaign'}
        subtitle="Configure budget, target segment, and revenue targets."
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label className={labelClassName}>Campaign Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClassName}
              placeholder="e.g., Q1 Enterprise FinOps Summit"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Channel Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as CampaignType)}
                className={inputClassName}
              >
                <option value="email">Email</option>
                <option value="social">Social</option>
                <option value="advertising">Advertising</option>
                <option value="events">Events</option>
                <option value="referral">Referral</option>
                <option value="content">Content</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className={labelClassName}>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CampaignStatus)}
                className={inputClassName}
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>End Date</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={inputClassName}
              />
            </div>
          </div>
          <div>
            <label className={labelClassName}>Target Audience</label>
            <input
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClassName}>Budget ({currency})</label>
              <input
                type="number"
                min={0}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Expected Revenue</label>
              <input
                type="number"
                min={0}
                value={expectedRevenue}
                onChange={(e) => setExpectedRevenue(Number(e.target.value))}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Actual Revenue</label>
              <input
                type="number"
                min={0}
                value={actualRevenue}
                onChange={(e) => setActualRevenue(Number(e.target.value))}
                className={inputClassName}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Update Campaign' : 'Create Campaign'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
