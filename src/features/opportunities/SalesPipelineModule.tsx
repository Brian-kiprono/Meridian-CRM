import { useMemo, useState } from 'react';
import { ArrowLeft, Plus, Settings2, Trash2 } from 'lucide-react';
import type { Opportunity, OpportunityStage } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { DEFAULT_PIPELINE_STAGES } from '../../data/seed/demoSeed';
import { opportunityInputSchema } from '../../schemas/crmSchemas';
import { hasPermission } from '../../lib/security/rbac';
import { formatCurrency, formatDateTime } from '../../lib/utils/formatters';
import {
  Button,
  inputClassName,
  labelClassName,
  ModalDialog,
  Panel,
  StatusTag,
} from '../../components/ui/Primitives';
import { FileAttachmentsPanel } from '../../components/data-display/FileAttachmentsPanel';

export function SalesPipelineModule() {
  const {
    workspace,
    activeOrgId,
    currentMember,
    selectedOpportunityId,
    openOpportunityDetail,
    openCustomerDetail,
    setActiveSection,
    getRepository,
    refreshWorkspace,
    addToast,
  } = useCrmStore();

  const [selectedPipelineId, setSelectedPipelineId] = useState<string>('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [minValueFilter, setMinValueFilter] = useState('');
  const [draggedOppId, setDraggedOppId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<OpportunityStage | null>(null);

  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Opportunity | null>(null);
  const [name, setName] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [contactId, setContactId] = useState('');
  const [stage, setStage] = useState<OpportunityStage>('prospecting');
  const [value, setValue] = useState('50000');
  const [probability, setProbability] = useState('15');
  const [expectedCloseDate, setExpectedCloseDate] = useState('2027-01-31');
  const [ownerId, setOwnerId] = useState('');
  const [productCategory, setProductCategory] = useState('Meridian Core Enterprise');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
  const [newPipelineName, setNewPipelineName] = useState('');

  const activePipeline = useMemo(() => {
    if (!workspace) return null;
    return (
      workspace.pipelines.find((p) => p.id === selectedPipelineId) ??
      workspace.pipelines.find((p) => p.isDefault) ??
      workspace.pipelines[0] ??
      null
    );
  }, [workspace, selectedPipelineId]);

  const filteredOpps = useMemo(() => {
    if (!workspace || !activePipeline) return [];
    const minVal = Number(minValueFilter) || 0;
    return workspace.opportunities.filter((o) => {
      if (o.pipelineId !== activePipeline.id) return false;
      if (ownerFilter && o.ownerId !== ownerFilter) return false;
      if (minVal > 0 && o.value < minVal) return false;
      return true;
    });
  }, [workspace, activePipeline, ownerFilter, minValueFilter]);

  if (!workspace || !currentMember || !activeOrgId || !activePipeline) return null;

  const canWrite = hasPermission(currentMember.role, 'opportunities:write');
  const canDelete = hasPermission(currentMember.role, 'opportunities:delete');
  const canManagePipelines = hasPermission(currentMember.role, 'opportunities:manage_pipelines');
  const currency = workspace.organization.currency;

  const totalOpenValue = filteredOpps
    .filter((o) => o.stage !== 'closed_won' && o.stage !== 'closed_lost')
    .reduce((s, o) => s + o.value, 0);
  const weightedValue = filteredOpps
    .filter((o) => o.stage !== 'closed_won' && o.stage !== 'closed_lost')
    .reduce((s, o) => s + o.value * (o.probability / 100), 0);

  const openCreateDeal = (presetStage: OpportunityStage = 'prospecting') => {
    setEditingDeal(null);
    setName('');
    setCustomerId(workspace.customers[0]?.id || '');
    setContactId('');
    setStage(presetStage);
    setValue('75000');
    setProbability(
      String(DEFAULT_PIPELINE_STAGES.find((s) => s.id === presetStage)?.defaultProbability ?? 15)
    );
    setExpectedCloseDate(new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10));
    setOwnerId(currentMember.userId);
    setProductCategory(workspace.products[0]?.name || 'Meridian Core Enterprise');
    setNotes('');
    setFormError(null);
    setDealModalOpen(true);
  };

  const openEditDeal = (o: Opportunity) => {
    setEditingDeal(o);
    setName(o.name);
    setCustomerId(o.customerId);
    setContactId(o.contactId || '');
    setStage(o.stage);
    setValue(String(o.value));
    setProbability(String(o.probability));
    setExpectedCloseDate(o.expectedCloseDate);
    setOwnerId(o.ownerId);
    setProductCategory(o.productCategory || '');
    setNotes(o.notes);
    setFormError(null);
    setDealModalOpen(true);
  };

  const handleSaveDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = opportunityInputSchema.safeParse({
      pipelineId: activePipeline.id,
      customerId,
      contactId: contactId || undefined,
      name,
      stage,
      value,
      probability,
      expectedCloseDate,
      ownerId: ownerId || currentMember.userId,
      productCategory,
      notes,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Validation failed.');
      return;
    }
    try {
      await getRepository().upsertOpportunity(
        activeOrgId,
        { ...parsed.data, id: editingDeal?.id },
        currentMember
      );
      await refreshWorkspace();
      setDealModalOpen(false);
      addToast('success', editingDeal ? 'Opportunity updated.' : 'Opportunity created.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save deal.');
    }
  };

  const handleMoveStage = async (oppId: string, nextStage: OpportunityStage) => {
    try {
      await getRepository().moveOpportunityStage(activeOrgId, oppId, nextStage, currentMember);
      await refreshWorkspace();
      addToast('success', `Opportunity moved to ${nextStage.replace('_', ' ')}.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Stage transition blocked.');
    }
  };

  // OPPORTUNITY DETAIL VIEW
  const detailOpp = selectedOpportunityId
    ? workspace.opportunities.find((o) => o.id === selectedOpportunityId)
    : null;

  if (detailOpp) {
    const customer = workspace.customers.find((c) => c.id === detailOpp.customerId);
    const owner = workspace.members.find((m) => m.userId === detailOpp.ownerId);
    const oppActivities = workspace.activities.filter((a) => a.opportunityId === detailOpp.id);
    const oppContacts = workspace.contacts.filter((c) => c.customerId === detailOpp.customerId);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button size="sm" variant="secondary" onClick={() => setActiveSection('pipeline')}>
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Pipeline
            </Button>
            <div>
              <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
                {detailOpp.name}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {customer?.name} · {formatCurrency(detailOpp.value, currency)} ·{' '}
                {detailOpp.probability}% probability · Target {detailOpp.expectedCloseDate}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canWrite && (
              <Button size="sm" variant="secondary" onClick={() => openEditDeal(detailOpp)}>
                Edit Deal
              </Button>
            )}
            {canDelete && (
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  if (!window.confirm(`Delete opportunity "${detailOpp.name}"?`)) return;
                  await getRepository().deleteOpportunity(activeOrgId, detailOpp.id, currentMember);
                  await refreshWorkspace();
                  setActiveSection('pipeline');
                  addToast('info', 'Opportunity deleted.');
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </Button>
            )}
          </div>
        </div>

        {/* Stage Stepper */}
        <Panel className="p-4">
          <div className="text-xs font-medium text-slate-500 mb-2">Stage Progression</div>
          <div className="flex flex-wrap gap-1.5">
            {DEFAULT_PIPELINE_STAGES.map((st) => {
              const active = detailOpp.stage === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  disabled={!canWrite}
                  onClick={() => void handleMoveStage(detailOpp.id, st.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-blue-400'
                  }`}
                >
                  {st.label} ({st.defaultProbability}%)
                </button>
              );
            })}
          </div>
        </Panel>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Panel className="lg:col-span-5 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Deal Summary</h2>
            <dl className="grid grid-cols-2 gap-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <dt className="text-slate-500">Customer Account</dt>
              <dd>
                {customer ? (
                  <button
                    type="button"
                    onClick={() => openCustomerDetail(customer.id)}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    {customer.name}
                  </button>
                ) : (
                  '—'
                )}
              </dd>
              <dt className="text-slate-500">Deal Owner</dt>
              <dd className="font-medium">{owner?.displayName || 'Unassigned'}</dd>
              <dt className="text-slate-500">Weighted Forecast</dt>
              <dd className="font-mono tabular-nums font-semibold">
                {formatCurrency(detailOpp.value * (detailOpp.probability / 100), currency)}
              </dd>
              <dt className="text-slate-500">Product Category</dt>
              <dd>{detailOpp.productCategory || '—'}</dd>
            </dl>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="text-slate-500 mb-1">Deal Notes</div>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {detailOpp.notes || 'No deal notes recorded.'}
              </p>
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="text-slate-500 mb-1.5">Account Stakeholders</div>
              {oppContacts.map((ct) => (
                <div key={ct.id} className="py-1 flex items-center justify-between">
                  <span className="font-medium">
                    {ct.firstName} {ct.lastName}
                  </span>
                  <span className="text-slate-500 font-mono">{ct.email}</span>
                </div>
              ))}
            </div>
          </Panel>

          <div className="lg:col-span-7 space-y-4">
            <Panel className="p-5 space-y-3">
              <h2 className="text-sm font-semibold">Deal Activity & Stage Audit</h2>
              {oppActivities.length === 0 ? (
                <p className="text-xs text-slate-500">No deal activity recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {oppActivities.map((a) => (
                    <div
                      key={a.id}
                      className="p-2.5 rounded border border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="flex justify-between font-medium">
                        <span>{a.subject}</span>
                        <span className="text-slate-400 tabular-nums">
                          {formatDateTime(a.occurredAt, workspace.organization.timezone)}
                        </span>
                      </div>
                      {a.body && <p className="text-slate-500 mt-1">{a.body}</p>}
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel className="p-5">
              <FileAttachmentsPanel
                entityType="opportunity"
                entityId={detailOpp.id}
                files={workspace.files}
              />
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            Sales Pipeline & Forecasting
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Open Pipeline: <strong>{formatCurrency(totalOpenValue, currency)}</strong> · Weighted
            Forecast: <strong>{formatCurrency(weightedValue, currency)}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManagePipelines && (
            <Button size="sm" variant="secondary" onClick={() => setPipelineModalOpen(true)}>
              <Settings2 className="w-3.5 h-3.5" />
              New Pipeline
            </Button>
          )}
          {canWrite && (
            <Button size="sm" onClick={() => openCreateDeal('prospecting')}>
              <Plus className="w-3.5 h-3.5" />
              New Opportunity
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Panel className="p-3 flex flex-wrap items-center gap-2.5">
        <select
          value={activePipeline.id}
          onChange={(e) => setSelectedPipelineId(e.target.value)}
          aria-label="Select pipeline"
          className={`${inputClassName} !w-auto !py-1.5 !text-xs font-medium`}
        >
          {workspace.pipelines.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={ownerFilter}
          onChange={(e) => setOwnerFilter(e.target.value)}
          className={`${inputClassName} !w-auto !py-1.5 !text-xs`}
        >
          <option value="">All Owners</option>
          {workspace.members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.displayName}
            </option>
          ))}
        </select>

        <input
          type="number"
          min="0"
          placeholder="Min deal value..."
          value={minValueFilter}
          onChange={(e) => setMinValueFilter(e.target.value)}
          className={`${inputClassName} !w-40 !py-1.5 !text-xs`}
        />
      </Panel>

      {/* Interactive Drag & Drop Kanban Board */}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {activePipeline.stageIds.map((stageId) => {
          const stageMeta = DEFAULT_PIPELINE_STAGES.find((s) => s.id === stageId) ?? {
            id: stageId,
            label: stageId,
            defaultProbability: 50,
            order: 1,
          };
          const stageOpps = filteredOpps.filter((o) => o.stage === stageId);
          const stageGross = stageOpps.reduce((s, o) => s + o.value, 0);
          const isDropTarget = dragOverStage === stageId;

          return (
            <div
              key={stageId}
              onDragOver={(e) => {
                if (!canWrite) return;
                e.preventDefault();
                setDragOverStage(stageId);
              }}
              onDragLeave={() => setDragOverStage(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverStage(null);
                if (draggedOppId && canWrite) {
                  void handleMoveStage(draggedOppId, stageId);
                  setDraggedOppId(null);
                }
              }}
              className={`w-72 shrink-0 rounded-lg border p-2.5 flex flex-col max-h-[72vh] transition-colors ${
                isDropTarget
                  ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60'
              }`}
            >
              <div className="px-1.5 pb-2.5 border-b border-slate-200 dark:border-slate-800 mb-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <span>{stageMeta.label}</span>
                  <span className="font-mono tabular-nums text-slate-500">{stageOpps.length}</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                  {formatCurrency(stageGross, currency)} · {stageMeta.defaultProbability}%
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
                {stageOpps.map((opp) => {
                  const cust = workspace.customers.find((c) => c.id === opp.customerId);
                  const owner = workspace.members.find((m) => m.userId === opp.ownerId);
                  return (
                    <div
                      key={opp.id}
                      draggable={canWrite}
                      onDragStart={() => setDraggedOppId(opp.id)}
                      onDragEnd={() => {
                        setDraggedOppId(null);
                        setDragOverStage(null);
                      }}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3 space-y-2 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openOpportunityDetail(opp.id)}
                          className="text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left cursor-pointer"
                        >
                          {opp.name}
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {cust?.name || 'Customer'}
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatCurrency(opp.value, currency)}
                        </span>
                        <StatusTag
                          label={`${opp.probability}%`}
                          tone={
                            opp.stage === 'closed_won'
                              ? 'success'
                              : opp.stage === 'closed_lost'
                              ? 'danger'
                              : 'info'
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                        <span className="truncate">{owner?.displayName || 'Unassigned'}</span>
                        <span className="font-mono tabular-nums">{opp.expectedCloseDate}</span>
                      </div>

                      {/* Accessible non-drag stage move control */}
                      {canWrite && (
                        <select
                          aria-label={`Change stage for ${opp.name}`}
                          value={opp.stage}
                          onChange={(e) =>
                            void handleMoveStage(opp.id, e.target.value as OpportunityStage)
                          }
                          className="w-full mt-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                        >
                          {activePipeline.stageIds.map((st) => (
                            <option key={st} value={st}>
                              Move: {DEFAULT_PIPELINE_STAGES.find((d) => d.id === st)?.label ?? st}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create/Edit Deal Modal */}
      <ModalDialog
        open={dealModalOpen}
        onClose={() => setDealModalOpen(false)}
        title={editingDeal ? `Edit Opportunity` : 'New Opportunity'}
      >
        <form onSubmit={handleSaveDeal} className="space-y-3">
          {formError && (
            <div className="p-2.5 rounded bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelClassName}>Opportunity Name *</label>
              <input
                className={inputClassName}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Customer Account *</label>
              <select
                className={inputClassName}
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                {workspace.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName}>Stage</label>
              <select
                className={inputClassName}
                value={stage}
                onChange={(e) => {
                  const st = e.target.value as OpportunityStage;
                  setStage(st);
                  const defProb = DEFAULT_PIPELINE_STAGES.find((d) => d.id === st)?.defaultProbability;
                  if (defProb !== undefined) setProbability(String(defProb));
                }}
              >
                {activePipeline.stageIds.map((st) => (
                  <option key={st} value={st}>
                    {DEFAULT_PIPELINE_STAGES.find((d) => d.id === st)?.label ?? st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName}>Value ({currency})</label>
              <input
                type="number"
                min="0"
                className={inputClassName}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Probability (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                className={inputClassName}
                value={probability}
                onChange={(e) => setProbability(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Expected Close Date</label>
              <input
                type="date"
                className={inputClassName}
                value={expectedCloseDate}
                onChange={(e) => setExpectedCloseDate(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Owner</label>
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
            <div className="sm:col-span-2">
              <label className={labelClassName}>Product / Category</label>
              <input
                className={inputClassName}
                value={productCategory}
                onChange={(e) => setProductCategory(e.target.value)}
              />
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
            <Button type="button" variant="secondary" onClick={() => setDealModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingDeal ? 'Save Deal' : 'Create Deal'}</Button>
          </div>
        </form>
      </ModalDialog>

      {/* New Pipeline Modal */}
      <ModalDialog
        open={pipelineModalOpen}
        onClose={() => setPipelineModalOpen(false)}
        title="Create Sales Pipeline"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newPipelineName.trim()) return;
            const p = await getRepository().upsertPipeline(
              activeOrgId,
              {
                name: newPipelineName.trim(),
                isDefault: false,
                stageIds: [
                  'prospecting',
                  'qualification',
                  'needs_analysis',
                  'proposal',
                  'negotiation',
                  'closed_won',
                  'closed_lost',
                ],
              },
              currentMember
            );
            await refreshWorkspace();
            setSelectedPipelineId(p.id);
            setNewPipelineName('');
            setPipelineModalOpen(false);
            addToast('success', `Created pipeline "${p.name}".`);
          }}
          className="space-y-3"
        >
          <div>
            <label className={labelClassName}>Pipeline Name</label>
            <input
              className={inputClassName}
              required
              value={newPipelineName}
              onChange={(e) => setNewPipelineName(e.target.value)}
              placeholder="EMEA Strategic Accounts"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPipelineModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Pipeline</Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
