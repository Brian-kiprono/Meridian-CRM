import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { ActivityType, Task, TaskPriority, TaskStatus } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { hasPermission } from '../../lib/security/rbac';
import { formatDate, formatDateTime, isOverdue } from '../../lib/utils/formatters';
import {
  Button,
  EmptyState,
  ModalDialog,
  Panel,
  StatusTag,
  inputClassName,
  labelClassName,
} from '../../components/ui/Primitives';

const PRIORITY_TONE: Record<TaskPriority, 'neutral' | 'info' | 'warning' | 'danger'> = {
  low: 'neutral',
  normal: 'info',
  high: 'warning',
  urgent: 'danger',
};

const STATUS_TONE: Record<TaskStatus, 'neutral' | 'info' | 'success' | 'danger'> = {
  not_started: 'neutral',
  in_progress: 'info',
  completed: 'success',
  cancelled: 'danger',
};

export function TasksActivityModule() {
  const {
    workspace,
    activeOrgId,
    currentMember,
    getRepository,
    refreshWorkspace,
    addToast,
    openCustomerDetail,
    openOpportunityDetail,
  } = useCrmStore();

  const [activeTab, setActiveTab] = useState<'tasks' | 'timeline'>('tasks');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('');
  const [search, setSearch] = useState('');

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [status, setStatus] = useState<TaskStatus>('not_started');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [assigneeId, setAssigneeId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [opportunityId, setOpportunityId] = useState('');
  const [saving, setSaving] = useState(false);

  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [actType, setActType] = useState<ActivityType>('call');
  const [actSubject, setActSubject] = useState('');
  const [actBody, setActBody] = useState('');
  const [actCustomerId, setActCustomerId] = useState('');
  const [actOpportunityId, setActOpportunityId] = useState('');

  const filteredTasks = useMemo(() => {
    if (!workspace) return [];
    const q = search.trim().toLowerCase();
    return workspace.tasks
      .filter((t) => {
        if (statusFilter === 'overdue') {
          if (!isOverdue(t.dueDate, t.status)) return false;
        } else if (statusFilter !== 'all' && t.status !== statusFilter) {
          return false;
        }
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (assigneeFilter && t.assigneeId !== assigneeFilter) return false;
        if (
          q &&
          !`${t.title} ${t.description}`.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [workspace, statusFilter, priorityFilter, assigneeFilter, search]);

  const overdueCount = useMemo(() => {
    if (!workspace) return 0;
    return workspace.tasks.filter((t) => isOverdue(t.dueDate, t.status)).length;
  }, [workspace]);

  const sortedActivities = useMemo(() => {
    if (!workspace) return [];
    const q = search.trim().toLowerCase();
    return [...workspace.activities]
      .filter((a) => !q || `${a.subject} ${a.body} ${a.type}`.toLowerCase().includes(q))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [workspace, search]);

  if (!workspace || !currentMember || !activeOrgId) return null;

  const canWrite = hasPermission(currentMember.role, 'tasks:write');
  const tz = workspace.organization.timezone;

  const getMemberName = (uid: string) =>
    workspace.members.find((m) => m.userId === uid)?.displayName ?? uid;

  const openCreateTask = () => {
    setEditingTask(null);
    setTitle('');
    setDescription('');
    setPriority('normal');
    setStatus('not_started');
    setDueDate(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
    setAssigneeId(currentMember.userId);
    setCustomerId('');
    setOpportunityId('');
    setTaskModalOpen(true);
  };

  const openEditTask = (t: Task) => {
    setEditingTask(t);
    setTitle(t.title);
    setDescription(t.description);
    setPriority(t.priority);
    setStatus(t.status);
    setDueDate(t.dueDate.slice(0, 10));
    setAssigneeId(t.assigneeId);
    setCustomerId(t.customerId || '');
    setOpportunityId(t.opportunityId || '');
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await getRepository().upsertTask(
        activeOrgId,
        {
          id: editingTask?.id,
          title: title.trim(),
          description: description.trim(),
          priority,
          status,
          dueDate,
          assigneeId: assigneeId || currentMember.userId,
          customerId: customerId || undefined,
          opportunityId: opportunityId || undefined,
          completedAt: status === 'completed' ? new Date().toISOString() : undefined,
        },
        currentMember
      );
      await refreshWorkspace();
      setTaskModalOpen(false);
      addToast('success', editingTask ? 'Task updated.' : 'Task created.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleComplete = async (t: Task) => {
    if (!canWrite) return;
    const nextStatus: TaskStatus = t.status === 'completed' ? 'in_progress' : 'completed';
    try {
      await getRepository().upsertTask(
        activeOrgId,
        {
          ...t,
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? new Date().toISOString() : undefined,
        },
        currentMember
      );
      await refreshWorkspace();
      addToast(
        'success',
        nextStatus === 'completed' ? `Completed "${t.title}".` : `Reopened "${t.title}".`
      );
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to update task.');
    }
  };

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actSubject.trim()) return;
    setSaving(true);
    try {
      await getRepository().logActivity(
        activeOrgId,
        {
          type: actType,
          subject: actSubject.trim(),
          body: actBody.trim(),
          customerId: actCustomerId || undefined,
          opportunityId: actOpportunityId || undefined,
          occurredAt: new Date().toISOString(),
        },
        currentMember
      );
      await refreshWorkspace();
      setActivityModalOpen(false);
      setActSubject('');
      setActBody('');
      addToast('success', 'Activity logged to timeline.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to log activity.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Tasks & Activity Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {workspace.tasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled').length}{' '}
            open tasks · {overdueCount} overdue · {workspace.activities.length} logged activities
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <Button variant="secondary" size="sm" onClick={() => setActivityModalOpen(true)}>
                <Clock className="w-3.5 h-3.5" />
                Log Activity
              </Button>
              <Button size="sm" onClick={openCreateTask}>
                <Plus className="w-3.5 h-3.5" />
                New Task
              </Button>
            </>
          )}
        </div>
      </div>

      {overdueCount > 0 && (
        <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{overdueCount}</strong> task{overdueCount > 1 ? 's are' : ' is'} past due date
              and requires attention.
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setActiveTab('tasks');
              setStatusFilter('overdue');
            }}
          >
            Review Overdue
          </Button>
        </div>
      )}

      {/* Tabs + Filters */}
      <Panel className="p-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-md p-0.5 w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('tasks')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                activeTab === 'tasks'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Tasks ({workspace.tasks.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('timeline')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                activeTab === 'timeline'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Activity Timeline ({workspace.activities.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks or activities..."
              className={`${inputClassName} w-52`}
            />
            {activeTab === 'tasks' && (
              <>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`${inputClassName} w-36`}
                  aria-label="Filter by task status"
                >
                  <option value="all">All Statuses</option>
                  <option value="overdue">Overdue Only</option>
                  <option value="not_started">Not Started</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className={`${inputClassName} w-36`}
                  aria-label="Filter by task priority"
                >
                  <option value="all">All Priorities</option>
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="normal">Normal</option>
                  <option value="low">Low</option>
                </select>
                <select
                  value={assigneeFilter}
                  onChange={(e) => setAssigneeFilter(e.target.value)}
                  className={`${inputClassName} w-44`}
                  aria-label="Filter by assignee"
                >
                  <option value="">All Assignees</option>
                  {workspace.members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
      </Panel>

      {activeTab === 'tasks' ? (
        filteredTasks.length === 0 ? (
          <EmptyState
            title="No tasks match these filters"
            description="Adjust your filters or create a new task to coordinate account follow-ups."
            action={
              canWrite ? (
                <Button size="sm" onClick={openCreateTask}>
                  <Plus className="w-3.5 h-3.5" />
                  Create Task
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Task</th>
                    <th className="py-2.5 px-4 font-medium">Priority</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Due Date</th>
                    <th className="py-2.5 px-4 font-medium">Assignee</th>
                    <th className="py-2.5 px-4 font-medium">Linked Record</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredTasks.map((t) => {
                    const overdue = isOverdue(t.dueDate, t.status);
                    const customer = t.customerId
                      ? workspace.customers.find((c) => c.id === t.customerId)
                      : undefined;
                    const opp = t.opportunityId
                      ? workspace.opportunities.find((o) => o.id === t.opportunityId)
                      : undefined;

                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 max-w-xs">
                          <div
                            className={`font-medium ${
                              t.status === 'completed'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {t.title}
                          </div>
                          {t.description && (
                            <div className="text-slate-500 truncate mt-0.5">{t.description}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusTag label={t.priority} tone={PRIORITY_TONE[t.priority]} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <StatusTag
                              label={t.status.replace('_', ' ')}
                              tone={STATUS_TONE[t.status]}
                            />
                            {overdue && <StatusTag label="overdue" tone="danger" />}
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 tabular-nums ${
                            overdue
                              ? 'text-red-600 dark:text-red-400 font-medium'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {formatDate(t.dueDate, tz)}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {getMemberName(t.assigneeId)}
                        </td>
                        <td className="py-3 px-4">
                          {opp ? (
                            <button
                              type="button"
                              onClick={() => openOpportunityDetail(opp.id)}
                              className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              Deal: {opp.name}
                            </button>
                          ) : customer ? (
                            <button
                              type="button"
                              onClick={() => openCustomerDetail(customer.id)}
                              className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              {customer.name}
                            </button>
                          ) : (
                            <span className="text-slate-400">General</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canWrite && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => void handleToggleComplete(t)}
                                  title={
                                    t.status === 'completed' ? 'Reopen task' : 'Mark complete'
                                  }
                                >
                                  {t.status === 'completed' ? (
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                  )}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openEditTask(t)}
                                >
                                  Edit
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      ) : sortedActivities.length === 0 ? (
        <EmptyState
          title="No logged activities"
          description="Log calls, emails, meetings, and account updates to maintain an auditable timeline."
        />
      ) : (
        <Panel className="divide-y divide-slate-200 dark:divide-slate-800">
          {sortedActivities.map((act) => {
            const customer = act.customerId
              ? workspace.customers.find((c) => c.id === act.customerId)
              : undefined;
            const opp = act.opportunityId
              ? workspace.opportunities.find((o) => o.id === act.opportunityId)
              : undefined;
            return (
              <div key={act.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusTag label={act.type.replace('_', ' ')} tone="info" />
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {act.subject}
                    </span>
                  </div>
                  {act.body && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">{act.body}</p>
                  )}
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 pt-0.5">
                    <span>Actor: {getMemberName(act.actorId)}</span>
                    {customer && (
                      <button
                        type="button"
                        onClick={() => openCustomerDetail(customer.id)}
                        className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        · Account: {customer.name}
                      </button>
                    )}
                    {opp && (
                      <button
                        type="button"
                        onClick={() => openOpportunityDetail(opp.id)}
                        className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        · Deal: {opp.name}
                      </button>
                    )}
                  </div>
                </div>
                <span className="text-xs text-slate-500 tabular-nums shrink-0">
                  {formatDateTime(act.occurredAt, tz)}
                </span>
              </div>
            );
          })}
        </Panel>
      )}

      {/* Task Modal */}
      <ModalDialog
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={editingTask ? 'Edit Task' : 'Create Task'}
        subtitle="Assign ownership, priority, due date, and linked CRM record."
      >
        <form onSubmit={(e) => void handleSaveTask(e)} className="space-y-4">
          <div>
            <label className={labelClassName}>Task Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClassName}
              placeholder="e.g., Send MSA redlines to legal"
            />
          </div>
          <div>
            <label className={labelClassName}>Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClassName}>Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={inputClassName}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className={labelClassName}>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className={inputClassName}
              >
                <option value="not_started">Not Started</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label className={labelClassName}>Due Date</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClassName}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClassName}>Assignee</label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className={inputClassName}
              >
                {workspace.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName}>Customer (Optional)</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className={inputClassName}
              >
                <option value="">None</option>
                {workspace.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName}>Opportunity (Optional)</label>
              <select
                value={opportunityId}
                onChange={(e) => setOpportunityId(e.target.value)}
                className={inputClassName}
              >
                <option value="">None</option>
                {workspace.opportunities.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTaskModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingTask ? 'Update Task' : 'Create Task'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Activity Modal */}
      <ModalDialog
        open={activityModalOpen}
        onClose={() => setActivityModalOpen(false)}
        title="Log CRM Activity"
        subtitle="Record calls, meetings, notes, or follow-ups into the permanent account timeline."
      >
        <form onSubmit={(e) => void handleLogActivity(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Activity Type</label>
              <select
                value={actType}
                onChange={(e) => setActType(e.target.value as ActivityType)}
                className={inputClassName}
              >
                <option value="call">Phone Call</option>
                <option value="meeting">Meeting</option>
                <option value="email">Email Log</option>
                <option value="note">Internal Note</option>
                <option value="follow_up">Follow-up</option>
              </select>
            </div>
            <div>
              <label className={labelClassName}>Customer Account</label>
              <select
                value={actCustomerId}
                onChange={(e) => setActCustomerId(e.target.value)}
                className={inputClassName}
              >
                <option value="">None</option>
                {workspace.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelClassName}>Opportunity (Optional)</label>
            <select
              value={actOpportunityId}
              onChange={(e) => setActOpportunityId(e.target.value)}
              className={inputClassName}
            >
              <option value="">None</option>
              {workspace.opportunities.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClassName}>Subject *</label>
            <input
              required
              value={actSubject}
              onChange={(e) => setActSubject(e.target.value)}
              className={inputClassName}
              placeholder="e.g., Executive alignment call with VP Engineering"
            />
          </div>
          <div>
            <label className={labelClassName}>Details / Outcome</label>
            <textarea
              rows={3}
              value={actBody}
              onChange={(e) => setActBody(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setActivityModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Logging...' : 'Log Activity'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
