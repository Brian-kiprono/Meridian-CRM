import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import type { CalendarEvent } from '../../types/crm';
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

type CalendarViewMode = 'month' | 'week' | 'day';

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'UTC',
];

export function CalendarModule() {
  const {
    workspace,
    activeOrgId,
    currentMember,
    getRepository,
    refreshWorkspace,
    addToast,
    setActiveSection,
  } = useCrmStore();

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [anchorDate, setAnchorDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [displayTz, setDisplayTz] = useState(
    () => workspace?.organization.timezone || 'America/New_York'
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(anchorDate);
  const [startTime, setStartTime] = useState('10:00');
  const [durationMins, setDurationMins] = useState(45);
  const [location, setLocation] = useState('Video Conference');
  const [reminderMinutes, setReminderMinutes] = useState(15);
  const [assigneeId, setAssigneeId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [opportunityId, setOpportunityId] = useState('');
  const [saving, setSaving] = useState(false);

  const anchorObj = useMemo(() => new Date(`${anchorDate}T12:00:00Z`), [anchorDate]);

  const monthGridDays = useMemo(() => {
    const year = anchorObj.getUTCFullYear();
    const month = anchorObj.getUTCMonth();
    const first = new Date(Date.UTC(year, month, 1));
    const startOffset = first.getUTCDay();
    const startDay = new Date(Date.UTC(year, month, 1 - startOffset));
    const days: string[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(startDay.getTime() + i * 86400000);
      days.push(d.toISOString().slice(0, 10));
    }
    return days;
  }, [anchorObj]);

  const weekDays = useMemo(() => {
    const dayOfWeek = anchorObj.getUTCDay();
    const sunday = new Date(anchorObj.getTime() - dayOfWeek * 86400000);
    return Array.from({ length: 7 }, (_, i) =>
      new Date(sunday.getTime() + i * 86400000).toISOString().slice(0, 10)
    );
  }, [anchorObj]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    if (!workspace) return map;
    for (const ev of workspace.calendarEvents) {
      const key = ev.startAt.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.startAt.localeCompare(b.startAt));
    }
    return map;
  }, [workspace]);

  if (!workspace || !currentMember || !activeOrgId) return null;

  const canWrite = hasPermission(currentMember.role, 'calendar:write');

  const stepPeriod = (delta: number) => {
    const d = new Date(`${anchorDate}T12:00:00Z`);
    if (viewMode === 'month') {
      d.setUTCMonth(d.getUTCMonth() + delta);
    } else if (viewMode === 'week') {
      d.setUTCDate(d.getUTCDate() + delta * 7);
    } else {
      d.setUTCDate(d.getUTCDate() + delta);
    }
    setAnchorDate(d.toISOString().slice(0, 10));
  };

  const openCreate = (dayIso?: string) => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setStartDate(dayIso || anchorDate);
    setStartTime('10:00');
    setDurationMins(45);
    setLocation('Video Conference');
    setReminderMinutes(15);
    setAssigneeId(currentMember.userId);
    setCustomerId('');
    setOpportunityId('');
    setModalOpen(true);
  };

  const openEdit = (ev: CalendarEvent) => {
    setEditing(ev);
    setTitle(ev.title);
    setDescription(ev.description);
    setStartDate(ev.startAt.slice(0, 10));
    setStartTime(ev.startAt.slice(11, 16) || '10:00');
    const mins = Math.max(
      15,
      Math.round((new Date(ev.endAt).getTime() - new Date(ev.startAt).getTime()) / 60000)
    );
    setDurationMins(Number.isFinite(mins) ? mins : 45);
    setLocation(ev.location);
    setReminderMinutes(ev.reminderMinutes);
    setAssigneeId(ev.assigneeId);
    setCustomerId(ev.customerId || '');
    setOpportunityId(ev.opportunityId || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const startIso = new Date(`${startDate}T${startTime}:00Z`).toISOString();
      const endIso = new Date(
        new Date(startIso).getTime() + durationMins * 60000
      ).toISOString();

      await getRepository().upsertCalendarEvent(
        activeOrgId,
        {
          id: editing?.id,
          title: title.trim(),
          description: description.trim(),
          startAt: startIso,
          endAt: endIso,
          timezone: displayTz,
          assigneeId: assigneeId || currentMember.userId,
          customerId: customerId || undefined,
          opportunityId: opportunityId || undefined,
          reminderMinutes,
          location: location.trim() || 'Remote',
        },
        currentMember
      );
      await refreshWorkspace();
      setModalOpen(false);
      addToast('success', editing ? 'Calendar event updated.' : 'Calendar event scheduled.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to save calendar event.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await getRepository().deleteCalendarEvent(activeOrgId, id, currentMember);
      await refreshWorkspace();
      setModalOpen(false);
      addToast('info', 'Calendar event removed.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to delete event.');
    }
  };

  const monthHeading = anchorObj.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const dayEvents = eventsByDay.get(anchorDate) ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Calendar & Scheduling
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Customer meetings, deal reviews, and reminders · Displayed in {displayTz}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Globe className="w-3.5 h-3.5" />
            <select
              value={displayTz}
              onChange={(e) => setDisplayTz(e.target.value)}
              className={`${inputClassName} w-44 py-1.5 text-xs`}
              aria-label="Calendar timezone"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          {canWrite && (
            <Button size="sm" onClick={() => openCreate(anchorDate)}>
              <Plus className="w-3.5 h-3.5" />
              Schedule Event
            </Button>
          )}
        </div>
      </div>

      {/* Honest external sync notice */}
      <Panel className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/60">
        <div className="text-xs text-slate-600 dark:text-slate-400">
          External two-way sync (Google Calendar & Microsoft Outlook) requires OAuth client
          credentials. Events created here persist in your organization CRM calendar.
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setActiveSection('settings')}
        >
          Integration Status
        </Button>
      </Panel>

      {/* Toolbar */}
      <Panel className="p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => stepPeriod(-1)} aria-label="Previous">
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setAnchorDate(new Date().toISOString().slice(0, 10))}
          >
            Today
          </Button>
          <Button size="sm" variant="secondary" onClick={() => stepPeriod(1)} aria-label="Next">
            <ChevronRight className="w-4 h-4" />
          </Button>
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 ml-2">
            {viewMode === 'day' ? anchorDate : monthHeading}
          </span>
        </div>

        <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-md p-0.5">
          {(['month', 'week', 'day'] as CalendarViewMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`px-3 py-1 text-xs font-medium rounded capitalize cursor-pointer ${
                viewMode === m
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </Panel>

      {viewMode === 'month' && (
        <Panel className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="px-3 py-2 text-center">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
            {monthGridDays.map((day) => {
              const isCurrentMonth = day.slice(0, 7) === anchorDate.slice(0, 7);
              const isSelected = day === anchorDate;
              const items = eventsByDay.get(day) ?? [];
              return (
                <div
                  key={day}
                  className={`min-h-24 p-2 text-xs ${
                    isCurrentMonth
                      ? 'bg-white dark:bg-slate-900'
                      : 'bg-slate-50/70 dark:bg-slate-950/40 text-slate-400'
                  } ${isSelected ? 'ring-1 ring-inset ring-blue-500' : ''}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAnchorDate(day);
                        setViewMode('day');
                      }}
                      className="font-medium tabular-nums hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                    >
                      {Number(day.slice(8, 10))}
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => openCreate(day)}
                        className="text-slate-400 hover:text-blue-600 text-[11px] cursor-pointer"
                        title={`Add event on ${day}`}
                      >
                        +
                      </button>
                    )}
                  </div>
                  <div className="space-y-1">
                    {items.slice(0, 3).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => openEdit(ev)}
                        className="w-full text-left px-1.5 py-1 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 truncate text-[11px] font-medium hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                      >
                        {ev.startAt.slice(11, 16)} {ev.title}
                      </button>
                    ))}
                    {items.length > 3 && (
                      <div className="text-[10px] text-slate-500 pl-1">
                        +{items.length - 3} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const items = eventsByDay.get(day) ?? [];
            return (
              <Panel key={day} className="p-3 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {day}
                  </span>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => openCreate(day)}
                      className="text-xs text-blue-600 hover:underline cursor-pointer"
                    >
                      + Add
                    </button>
                  )}
                </div>
                {items.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-4 text-center">No events</p>
                ) : (
                  items.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => openEdit(ev)}
                      className="w-full text-left p-2 rounded border border-slate-200 dark:border-slate-800 hover:border-blue-400 text-xs space-y-1 cursor-pointer"
                    >
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {ev.title}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(ev.startAt, displayTz)}
                      </div>
                    </button>
                  ))
                )}
              </Panel>
            );
          })}
        </div>
      )}

      {viewMode === 'day' && (
        <Panel className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Schedule for {anchorDate}
            </h2>
            {canWrite && (
              <Button size="sm" onClick={() => openCreate(anchorDate)}>
                <Plus className="w-3.5 h-3.5" />
                Add Meeting
              </Button>
            )}
          </div>
          {dayEvents.length === 0 ? (
            <EmptyState
              title="No meetings scheduled for this day"
              description="Schedule a customer review, discovery call, or internal deal sync."
            />
          ) : (
            <div className="space-y-2.5">
              {dayEvents.map((ev) => {
                const customer = ev.customerId
                  ? workspace.customers.find((c) => c.id === ev.customerId)
                  : undefined;
                const owner = workspace.members.find((m) => m.userId === ev.assigneeId);
                return (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {ev.title}
                        </span>
                        <StatusTag label={`${ev.reminderMinutes}m reminder`} tone="info" />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{ev.description}</p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                        <span>{formatDateTime(ev.startAt, displayTz)}</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {ev.location}
                        </span>
                        {owner && <span>Host: {owner.displayName}</span>}
                        {customer && <span>Account: {customer.name}</span>}
                      </div>
                    </div>
                    {canWrite && (
                      <Button size="sm" variant="secondary" onClick={() => openEdit(ev)}>
                        Edit
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}

      {/* Upcoming list */}
      <Panel className="p-4">
        <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide mb-3">
          All Scheduled Organization Events ({workspace.calendarEvents.length})
        </h3>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {[...workspace.calendarEvents]
            .sort((a, b) => a.startAt.localeCompare(b.startAt))
            .map((ev) => (
              <div
                key={ev.id}
                className="py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {ev.title}
                  </div>
                  <div className="text-slate-500 tabular-nums">
                    {formatDateTime(ev.startAt, displayTz)} · {ev.location}
                  </div>
                </div>
                {canWrite && (
                  <Button size="sm" variant="ghost" onClick={() => openEdit(ev)}>
                    Manage
                  </Button>
                )}
              </div>
            ))}
        </div>
      </Panel>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Calendar Event' : 'Schedule Calendar Event'}
        subtitle={`Times are normalized in UTC and displayed in ${displayTz}.`}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label className={labelClassName}>Event Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClassName}
              placeholder="e.g., Q4 Executive Business Review"
            />
          </div>
          <div>
            <label className={labelClassName}>Agenda / Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClassName}>Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Start Time (UTC)</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Duration (mins)</label>
              <input
                type="number"
                min={15}
                max={480}
                value={durationMins}
                onChange={(e) => setDurationMins(Number(e.target.value))}
                className={inputClassName}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Location / Meeting Link</label>
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Reminder</label>
              <select
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(Number(e.target.value))}
                className={inputClassName}
              >
                <option value={5}>5 minutes before</option>
                <option value={15}>15 minutes before</option>
                <option value={30}>30 minutes before</option>
                <option value={60}>1 hour before</option>
              </select>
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
              <label className={labelClassName}>Customer</label>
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
              <label className={labelClassName}>Opportunity</label>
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
          <div className="flex items-center justify-between pt-2">
            <div>
              {editing && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => void handleDelete(editing.id)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Schedule Event'}
              </Button>
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
