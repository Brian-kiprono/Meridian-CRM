import { useMemo, useState } from 'react';
import { ArrowLeft, Lock, MessageSquare, Plus } from 'lucide-react';
import type { SupportTicket, TicketPriority, TicketStatus } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { hasPermission } from '../../lib/security/rbac';
import { formatDateTime } from '../../lib/utils/formatters';
import { FileAttachmentsPanel } from '../../components/data-display/FileAttachmentsPanel';
import {
  Button,
  EmptyState,
  ModalDialog,
  Panel,
  StatusTag,
  inputClassName,
  labelClassName,
} from '../../components/ui/Primitives';

const PRIORITY_TONE: Record<TicketPriority, 'neutral' | 'info' | 'warning' | 'danger'> = {
  low: 'neutral',
  normal: 'info',
  high: 'warning',
  critical: 'danger',
};

const STATUS_TONE: Record<TicketStatus, 'info' | 'warning' | 'success' | 'neutral'> = {
  new: 'info',
  open: 'info',
  pending: 'warning',
  resolved: 'success',
  closed: 'neutral',
};

export function SupportModule() {
  const {
    workspace,
    activeOrgId,
    currentMember,
    selectedTicketId,
    openTicketDetail,
    getRepository,
    refreshWorkspace,
    addToast,
  } = useCrmStore();

  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Technical Integration');
  const [priority, setPriority] = useState<TicketPriority>('normal');
  const [customerId, setCustomerId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');

  const [commentBody, setCommentBody] = useState('');
  const [commentInternal, setCommentInternal] = useState(false);
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const filteredTickets = useMemo(() => {
    if (!workspace) return [];
    const q = search.trim().toLowerCase();
    return workspace.supportTickets
      .filter((t) => {
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (
          q &&
          !`${t.ticketNumber} ${t.subject} ${t.category}`.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [workspace, statusFilter, priorityFilter, search]);

  if (!workspace || !currentMember || !activeOrgId) return null;

  const canWrite = hasPermission(currentMember.role, 'support:write');
  const tz = workspace.organization.timezone;

  const selectedTicket = selectedTicketId
    ? workspace.supportTickets.find((t) => t.id === selectedTicketId) ?? null
    : null;

  const getMemberName = (uid?: string) =>
    workspace.members.find((m) => m.userId === uid)?.displayName ?? 'Unassigned';

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    setSaving(true);
    try {
      const created = await getRepository().upsertSupportTicket(
        activeOrgId,
        {
          subject: subject.trim(),
          description: description.trim(),
          category: category.trim(),
          priority,
          status: 'new',
          customerId: customerId || undefined,
          assigneeId: assigneeId || currentMember.userId,
        },
        currentMember
      );
      await refreshWorkspace();
      setCreateOpen(false);
      setSubject('');
      setDescription('');
      openTicketDetail(created.id);
      addToast('success', `Ticket ${created.ticketNumber} created.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to create ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateTicket = async (
    ticket: SupportTicket,
    patch: Partial<Pick<SupportTicket, 'status' | 'priority' | 'assigneeId' | 'resolution'>>
  ) => {
    setSaving(true);
    try {
      await getRepository().upsertSupportTicket(
        activeOrgId,
        {
          ...ticket,
          ...patch,
        },
        currentMember
      );
      await refreshWorkspace();
      addToast('success', `Updated ticket ${ticket.ticketNumber}.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to update ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !commentBody.trim()) return;
    setSaving(true);
    try {
      await getRepository().addTicketComment(
        activeOrgId,
        selectedTicket.id,
        commentBody.trim(),
        commentInternal,
        currentMember
      );
      await refreshWorkspace();
      setCommentBody('');
      addToast(
        'success',
        commentInternal ? 'Internal agent note added.' : 'Public reply posted.'
      );
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setSaving(false);
    }
  };

  if (selectedTicket) {
    const comments = workspace.supportComments
      .filter((c) => c.ticketId === selectedTicket.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const customer = selectedTicket.customerId
      ? workspace.customers.find((c) => c.id === selectedTicket.customerId)
      : undefined;

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openTicketDetail('')}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All Tickets
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-slate-500">
                  {selectedTicket.ticketNumber}
                </span>
                <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {selectedTicket.subject}
                </h1>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {customer ? `Account: ${customer.name} · ` : ''}
                Category: {selectedTicket.category} · Updated{' '}
                {formatDateTime(selectedTicket.updatedAt, tz)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <StatusTag
              label={selectedTicket.priority}
              tone={PRIORITY_TONE[selectedTicket.priority]}
            />
            <StatusTag
              label={selectedTicket.status}
              tone={STATUS_TONE[selectedTicket.status]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <Panel className="p-4 space-y-3">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                Case Description
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                {selectedTicket.description || 'No additional description provided.'}
              </p>
            </Panel>

            <Panel className="p-4 space-y-4">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                Case Discussion & Internal Notes ({comments.length})
              </h2>

              {comments.length === 0 ? (
                <p className="text-xs text-slate-500">No comments on this case yet.</p>
              ) : (
                <div className="space-y-3">
                  {comments.map((c) => (
                    <div
                      key={c.id}
                      className={`p-3 rounded-md border text-xs ${
                        c.isInternal
                          ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/50'
                          : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {getMemberName(c.authorId)}
                          </span>
                          {c.isInternal ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                              <Lock className="w-3 h-3" />
                              Internal Agent Note
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500">Public Reply</span>
                          )}
                        </div>
                        <span className="text-slate-400 tabular-nums">
                          {formatDateTime(c.createdAt, tz)}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                        {c.body}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {canWrite && (
                <form onSubmit={(e) => void handleAddComment(e)} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <label className={labelClassName}>Add Comment</label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={commentInternal}
                        onChange={(e) => setCommentInternal(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Internal note only (hidden from customer view)
                    </label>
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    className={inputClassName}
                    placeholder={
                      commentInternal
                        ? 'Write an internal troubleshooting note...'
                        : 'Write a customer-facing response...'
                    }
                  />
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={saving}>
                      <MessageSquare className="w-3.5 h-3.5" />
                      {commentInternal ? 'Post Internal Note' : 'Post Public Reply'}
                    </Button>
                  </div>
                </form>
              )}
            </Panel>

            <Panel className="p-4">
              <FileAttachmentsPanel
                entityType="ticket"
                entityId={selectedTicket.id}
                files={workspace.files}
              />
            </Panel>
          </div>

          <div className="space-y-4">
            <Panel className="p-4 space-y-4">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                Case Controls
              </h3>
              <div>
                <label className={labelClassName}>Status</label>
                <select
                  disabled={!canWrite || saving}
                  value={selectedTicket.status}
                  onChange={(e) =>
                    void handleUpdateTicket(selectedTicket, {
                      status: e.target.value as TicketStatus,
                    })
                  }
                  className={inputClassName}
                >
                  <option value="new">New</option>
                  <option value="open">Open</option>
                  <option value="pending">Pending</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label className={labelClassName}>Priority</label>
                <select
                  disabled={!canWrite || saving}
                  value={selectedTicket.priority}
                  onChange={(e) =>
                    void handleUpdateTicket(selectedTicket, {
                      priority: e.target.value as TicketPriority,
                    })
                  }
                  className={inputClassName}
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label className={labelClassName}>Assigned Agent</label>
                <select
                  disabled={!canWrite || saving}
                  value={selectedTicket.assigneeId || ''}
                  onChange={(e) =>
                    void handleUpdateTicket(selectedTicket, {
                      assigneeId: e.target.value || undefined,
                    })
                  }
                  className={inputClassName}
                >
                  <option value="">Unassigned</option>
                  {workspace.members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClassName}>Resolution Summary</label>
                <textarea
                  rows={3}
                  disabled={!canWrite}
                  value={resolutionDraft || selectedTicket.resolution || ''}
                  onChange={(e) => setResolutionDraft(e.target.value)}
                  className={inputClassName}
                  placeholder="Document root cause and fix..."
                />
                {canWrite && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-2 w-full"
                    disabled={saving}
                    onClick={() =>
                      void handleUpdateTicket(selectedTicket, {
                        resolution: resolutionDraft || selectedTicket.resolution || '',
                        status: 'resolved',
                      })
                    }
                  >
                    Save Resolution & Mark Resolved
                  </Button>
                )}
              </div>
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Customer Support & Cases
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {workspace.supportTickets.filter((t) => t.status !== 'closed' && t.status !== 'resolved').length}{' '}
            active tickets · {workspace.supportTickets.filter((t) => t.priority === 'critical').length}{' '}
            critical SLA cases
          </p>
        </div>

        {canWrite && (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Support Case
          </Button>
        )}
      </div>

      <Panel className="p-3.5 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search ticket number, subject, category..."
          className={`${inputClassName} w-64`}
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClassName} w-36`}
          aria-label="Filter by ticket status"
        >
          <option value="all">All Statuses</option>
          <option value="new">New</option>
          <option value="open">Open</option>
          <option value="pending">Pending</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className={`${inputClassName} w-36`}
          aria-label="Filter by ticket priority"
        >
          <option value="all">All Priorities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="normal">Normal</option>
          <option value="low">Low</option>
        </select>
      </Panel>

      {filteredTickets.length === 0 ? (
        <EmptyState
          title="No support cases found"
          description="Create a case or relax your filters to inspect historical support tickets."
        />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Case #</th>
                  <th className="py-2.5 px-4 font-medium">Subject</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Priority</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Assignee</th>
                  <th className="py-2.5 px-4 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredTickets.map((t) => {
                  const customer = t.customerId
                    ? workspace.customers.find((c) => c.id === t.customerId)
                    : undefined;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => openTicketDetail(t.id)}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-slate-500">{t.ticketNumber}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {t.subject}
                        </div>
                        <div className="text-slate-500">{t.category}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {customer?.name ?? 'Internal / Unlinked'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag label={t.priority} tone={PRIORITY_TONE[t.priority]} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag label={t.status} tone={STATUS_TONE[t.status]} />
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {getMemberName(t.assigneeId)}
                      </td>
                      <td className="py-3 px-4 text-slate-500 tabular-nums">
                        {formatDateTime(t.updatedAt, tz)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Open Support Case"
        subtitle="Track customer issues with priority routing and internal/public notes."
      >
        <form onSubmit={(e) => void handleCreateTicket(e)} className="space-y-4">
          <div>
            <label className={labelClassName}>Subject *</label>
            <input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className={inputClassName}
              placeholder="e.g., SAML metadata certificate rotation error"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Category</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className={inputClassName}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Customer Account</label>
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
              <label className={labelClassName}>Assign Agent</label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className={inputClassName}
              >
                <option value="">Default ({currentMember.displayName})</option>
                {workspace.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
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
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating...' : 'Create Case'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
