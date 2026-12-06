import { useState } from 'react';
import { Plus, Power, Trash2, Workflow } from 'lucide-react';
import type {
  AutomationActionType,
  AutomationRule,
  AutomationTrigger,
} from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { hasPermission } from '../../lib/security/rbac';
import { formatDateTime } from '../../lib/utils/formatters';
import {
  Button,
  EmptyState,
  ModalDialog,
  Panel,
  StatusTag,
  inputClassName,
  labelClassName,
} from '../../components/ui/Primitives';

const TRIGGER_LABELS: Record<AutomationTrigger, string> = {
  lead_created: 'When Lead Created',
  lead_qualified: 'When Lead Qualified',
  opportunity_stage_changed: 'When Opportunity Stage Changes',
  opportunity_won: 'When Opportunity Won',
  task_overdue: 'When Task Overdue',
  ticket_created: 'When Support Case Created',
};

const ACTION_LABELS: Record<AutomationActionType, string> = {
  assign_owner: 'Assign Record Owner',
  create_opportunity: 'Create Follow-Up Opportunity',
  create_task: 'Create Follow-Up Task',
  send_notification: 'Dispatch In-App Notification',
};

export function AutomationModule() {
  const { workspace, activeOrgId, currentMember, getRepository, refreshWorkspace, addToast } =
    useCrmStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<AutomationTrigger>('lead_created');
  const [conditionField, setConditionField] = useState('estimatedValue');
  const [conditionOperator, setConditionOperator] = useState<'equals' | 'contains' | 'gt'>('gt');
  const [conditionValue, setConditionValue] = useState('50000');
  const [actionType, setActionType] = useState<AutomationActionType>('create_task');
  const [actionConfig, setActionConfig] = useState('Schedule executive discovery briefing');
  const [saving, setSaving] = useState(false);

  if (!workspace || !currentMember || !activeOrgId) return null;

  const canManage = hasPermission(currentMember.role, 'automation:manage');
  const tz = workspace.organization.timezone;

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await getRepository().upsertAutomationRule(
        activeOrgId,
        {
          name: name.trim(),
          trigger,
          conditionField: conditionField.trim() || undefined,
          conditionOperator: conditionField.trim() ? conditionOperator : undefined,
          conditionValue: conditionField.trim() ? conditionValue.trim() : undefined,
          actionType,
          actionConfig: actionConfig.trim(),
          enabled: true,
        },
        currentMember
      );
      await refreshWorkspace();
      setModalOpen(false);
      setName('');
      addToast('success', 'Automation workflow rule activated.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to save rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (rule: AutomationRule) => {
    if (!canManage) return;
    try {
      await getRepository().upsertAutomationRule(
        activeOrgId,
        {
          ...rule,
          enabled: !rule.enabled,
        },
        currentMember
      );
      await refreshWorkspace();
      addToast('info', `Rule "${rule.name}" ${rule.enabled ? 'paused' : 'enabled'}.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to toggle rule.');
    }
  };

  const handleDeleteRule = async (rule: AutomationRule) => {
    if (!canManage) return;
    try {
      await getRepository().deleteAutomationRule(activeOrgId, rule.id, currentMember);
      await refreshWorkspace();
      addToast('info', `Deleted rule "${rule.name}".`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to delete rule.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Workflow Automation Engine
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {workspace.automationRules.filter((r) => r.enabled).length} active rules ·{' '}
            {workspace.automationExecutions.length} recorded idempotent executions
          </p>
        </div>

        {canManage && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Workflow Rule
          </Button>
        )}
      </div>

      {/* Rules list */}
      {workspace.automationRules.length === 0 ? (
        <EmptyState
          title="No automation rules configured"
          description="Define event triggers, field conditions, and idempotent actions such as follow-up task creation and notifications."
          action={
            canManage ? (
              <Button size="sm" onClick={() => setModalOpen(true)}>
                <Workflow className="w-3.5 h-3.5" />
                Create First Rule
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {workspace.automationRules.map((rule) => (
            <Panel key={rule.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {rule.name}
                  </span>
                  <StatusTag
                    label={rule.enabled ? 'Enabled' : 'Paused'}
                    tone={rule.enabled ? 'success' : 'neutral'}
                  />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  <strong>Trigger:</strong> {TRIGGER_LABELS[rule.trigger]}
                  {rule.conditionField && (
                    <>
                      {' · '}
                      <strong>If</strong> <code>{rule.conditionField}</code>{' '}
                      {rule.conditionOperator} <code>{rule.conditionValue}</code>
                    </>
                  )}
                  {' · '}
                  <strong>Then:</strong> {ACTION_LABELS[rule.actionType]} ({rule.actionConfig})
                </div>
              </div>

              {canManage && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleToggleRule(rule)}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {rule.enabled ? 'Pause' : 'Enable'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleDeleteRule(rule)}
                    title="Delete rule"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-500" />
                  </Button>
                </div>
              )}
            </Panel>
          ))}
        </div>
      )}

      {/* Execution History */}
      <Panel className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Execution History & Idempotency Log
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {workspace.automationExecutions.length} runs
          </span>
        </div>
        {workspace.automationExecutions.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 text-center">
            No executions logged yet. Create a lead or win an opportunity to trigger active workflows.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Executed At</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Idempotency Key</th>
                  <th className="py-2.5 px-4 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {[...workspace.automationExecutions]
                  .sort((a, b) => b.executedAt.localeCompare(a.executedAt))
                  .map((ex) => (
                    <tr key={ex.id}>
                      <td className="py-2.5 px-4 tabular-nums text-slate-500">
                        {formatDateTime(ex.executedAt, tz)}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusTag
                          label={ex.status}
                          tone={
                            ex.status === 'success'
                              ? 'success'
                              : ex.status === 'error'
                                ? 'danger'
                                : 'neutral'
                          }
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                        {ex.idempotencyKey}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                        {ex.summary}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Workflow Automation Rule"
        subtitle="Executes automatically when matching CRM events occur, guarded by idempotency keys."
      >
        <form onSubmit={(e) => void handleCreateRule(e)} className="space-y-4">
          <div>
            <label className={labelClassName}>Rule Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClassName}
              placeholder="e.g., High-Value Lead Follow-Up"
            />
          </div>
          <div>
            <label className={labelClassName}>Event Trigger</label>
            <select
              value={trigger}
              onChange={(e) => setTrigger(e.target.value as AutomationTrigger)}
              className={inputClassName}
            >
              {Object.entries(TRIGGER_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClassName}>Condition Field</label>
              <input
                value={conditionField}
                onChange={(e) => setConditionField(e.target.value)}
                className={inputClassName}
                placeholder="estimatedValue, score, priority"
              />
            </div>
            <div>
              <label className={labelClassName}>Operator</label>
              <select
                value={conditionOperator}
                onChange={(e) =>
                  setConditionOperator(e.target.value as 'equals' | 'contains' | 'gt')
                }
                className={inputClassName}
              >
                <option value="gt">Greater than</option>
                <option value="equals">Equals</option>
                <option value="contains">Contains</option>
              </select>
            </div>
            <div>
              <label className={labelClassName}>Value</label>
              <input
                value={conditionValue}
                onChange={(e) => setConditionValue(e.target.value)}
                className={inputClassName}
                placeholder="50000"
              />
            </div>
          </div>
          <div>
            <label className={labelClassName}>Action Type</label>
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value as AutomationActionType)}
              className={inputClassName}
            >
              {Object.entries(ACTION_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClassName}>
              {actionType === 'create_task'
                ? 'Task Title Template'
                : 'Target User ID (e.g., usr_elena)'}
            </label>
            <input
              required
              value={actionConfig}
              onChange={(e) => setActionConfig(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Activate Rule'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
