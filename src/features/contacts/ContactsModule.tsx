import { useMemo, useState } from 'react';
import { AlertTriangle, Download, GitMerge, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { Contact, ContactStatus } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { contactInputSchema } from '../../schemas/crmSchemas';
import { hasPermission } from '../../lib/security/rbac';
import { findDuplicateContacts } from '../../services/repositories/crmRepository';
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

export function ContactsModule() {
  const { workspace, activeOrgId, currentMember, getRepository, refreshWorkspace, addToast, openCustomerDetail } =
    useCrmStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [mergeGroup, setMergeGroup] = useState<{ email: string; items: Contact[] } | null>(null);
  const [primaryMergeId, setPrimaryMergeId] = useState('');

  const [editing, setEditing] = useState<Contact | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<ContactStatus>('active');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const duplicates = useMemo(
    () => (workspace ? findDuplicateContacts(workspace.contacts) : []),
    [workspace]
  );

  const filtered = useMemo(() => {
    if (!workspace) return [];
    const q = search.trim().toLowerCase();
    return workspace.contacts.filter((c) => {
      if (statusFilter === 'all' && c.status === 'archived') return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (
        q &&
        !`${c.firstName} ${c.lastName}`.toLowerCase().includes(q) &&
        !c.email.toLowerCase().includes(q) &&
        !c.jobTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace, search, statusFilter]);

  if (!workspace || !currentMember || !activeOrgId) return null;

  const canWrite = hasPermission(currentMember.role, 'contacts:write');
  const canDelete = hasPermission(currentMember.role, 'contacts:delete');
  const canExport = hasPermission(currentMember.role, 'reports:export');
  const canImport = hasPermission(currentMember.role, 'import_export:execute');

  const openNew = () => {
    setEditing(null);
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    setJobTitle('');
    setDepartment('');
    setCustomerId(workspace.customers[0]?.id || '');
    setOwnerId(currentMember.userId);
    setLocation('');
    setStatus('active');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (c: Contact) => {
    setEditing(c);
    setFirstName(c.firstName);
    setLastName(c.lastName);
    setEmail(c.email);
    setPhone(c.phone);
    setJobTitle(c.jobTitle);
    setDepartment(c.department);
    setCustomerId(c.customerId || '');
    setOwnerId(c.ownerId);
    setLocation(c.location);
    setStatus(c.status);
    setNotes(c.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = contactInputSchema.safeParse({
      customerId: customerId || undefined,
      firstName,
      lastName,
      email,
      phone,
      jobTitle,
      department,
      ownerId: ownerId || currentMember.userId,
      leadSource: 'Manual',
      status,
      location,
      notes,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Validation failed.');
      return;
    }
    try {
      await getRepository().upsertContact(
        activeOrgId,
        { ...parsed.data, id: editing?.id },
        currentMember
      );
      await refreshWorkspace();
      setModalOpen(false);
      addToast('success', editing ? 'Contact updated.' : 'Contact created.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save contact.');
    }
  };

  const handleMergeConfirm = async () => {
    if (!mergeGroup || !primaryMergeId) return;
    const secondary = mergeGroup.items.find((i) => i.id !== primaryMergeId);
    if (!secondary) return;
    try {
      await getRepository().mergeContacts(
        activeOrgId,
        primaryMergeId,
        secondary.id,
        currentMember
      );
      await refreshWorkspace();
      setMergeGroup(null);
      addToast('success', `Merged duplicate records for ${mergeGroup.email}.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Merge failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Contacts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Stakeholder directory with normalized-email duplicate detection & safe merging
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
                  filtered.map((c) => ({
                    firstName: c.firstName,
                    lastName: c.lastName,
                    email: c.email,
                    phone: c.phone,
                    jobTitle: c.jobTitle,
                    status: c.status,
                  })),
                  [
                    { key: 'firstName', header: 'First Name' },
                    { key: 'lastName', header: 'Last Name' },
                    { key: 'email', header: 'Email' },
                    { key: 'phone', header: 'Phone' },
                    { key: 'jobTitle', header: 'Job Title' },
                    { key: 'status', header: 'Status' },
                  ]
                );
                downloadCsv(`${workspace.organization.id}_contacts.csv`, csv);
              }}
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          )}
          {canWrite && (
            <Button size="sm" onClick={openNew}>
              <Plus className="w-3.5 h-3.5" />
              New Contact
            </Button>
          )}
        </div>
      </div>

      {/* Duplicate Detection Banner */}
      {duplicates.length > 0 && canWrite && (
        <Panel className="p-3.5 bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>{duplicates.length} duplicate email group(s)</strong> detected:{' '}
              {duplicates.map((d) => d.email).join(', ')}
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setMergeGroup(duplicates[0]);
              setPrimaryMergeId(duplicates[0].items[0].id);
            }}
          >
            <GitMerge className="w-3.5 h-3.5" />
            Review & Merge
          </Button>
        </Panel>
      )}

      <Panel className="p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contacts by name, email, or title..."
            className={`${inputClassName} pl-8 !py-1.5 !text-xs`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClassName} !w-auto !py-1.5 !text-xs`}
        >
          <option value="all">Active & Inactive</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="archived">Archived</option>
        </select>
      </Panel>

      {filtered.length === 0 ? (
        <EmptyState
          title="No contacts found"
          description="Create a contact or import a CSV list to populate stakeholder relationships."
        />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Name</th>
                  <th className="px-4 py-2.5 text-left font-medium">Customer Account</th>
                  <th className="px-4 py-2.5 text-left font-medium">Email</th>
                  <th className="px-4 py-2.5 text-left font-medium">Role / Title</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((c) => {
                  const cust = workspace.customers.find((cu) => cu.id === c.customerId);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                        {c.firstName} {c.lastName}
                      </td>
                      <td className="px-4 py-3">
                        {cust ? (
                          <button
                            type="button"
                            onClick={() => openCustomerDetail(cust.id)}
                            className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            {cust.name}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono">{c.email}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {c.jobTitle || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusTag
                          label={c.status}
                          tone={c.status === 'active' ? 'success' : 'neutral'}
                        />
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        {canWrite && (
                          <Button size="sm" variant="ghost" onClick={() => openEdit(c)}>
                            Edit
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              if (!window.confirm(`Delete contact ${c.firstName} ${c.lastName}?`))
                                return;
                              await getRepository().deleteContact(activeOrgId, c.id, currentMember);
                              await refreshWorkspace();
                              addToast('info', 'Contact deleted.');
                            }}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-500" />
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

      {/* Contact Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Contact' : 'Create Contact'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && (
            <div className="p-2.5 rounded bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>First Name *</label>
              <input
                className={inputClassName}
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Last Name *</label>
              <input
                className={inputClassName}
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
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
              <label className={labelClassName}>Associated Customer</label>
              <select
                className={inputClassName}
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">None</option>
                {workspace.customers.map((cu) => (
                  <option key={cu.id} value={cu.id}>
                    {cu.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName}>Job Title</label>
              <input
                className={inputClassName}
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClassName}>Department</label>
              <input
                className={inputClassName}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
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
            <Button type="submit">{editing ? 'Save Changes' : 'Create Contact'}</Button>
          </div>
        </form>
      </ModalDialog>

      {/* Safe Merge Duplicate Dialog */}
      <ModalDialog
        open={Boolean(mergeGroup)}
        onClose={() => setMergeGroup(null)}
        title="Merge Duplicate Contacts"
        subtitle={
          mergeGroup
            ? `Select the surviving primary contact for ${mergeGroup.email}. Linked opportunities, tasks, and activities will be re-attributed safely.`
            : ''
        }
      >
        {mergeGroup && (
          <div className="space-y-3">
            {mergeGroup.items.map((item) => (
              <label
                key={item.id}
                className={`block p-3 rounded-md border cursor-pointer text-xs ${
                  primaryMergeId === item.id
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  <input
                    type="radio"
                    name="primary_contact"
                    checked={primaryMergeId === item.id}
                    onChange={() => setPrimaryMergeId(item.id)}
                  />
                  {item.firstName} {item.lastName} ({item.jobTitle || 'No Title'})
                </div>
                <div className="text-slate-500 mt-1 pl-5">
                  Source: {item.leadSource} · Phone: {item.phone || '—'} · Notes: {item.notes || '—'}
                </div>
              </label>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setMergeGroup(null)}>
                Cancel
              </Button>
              <Button onClick={() => void handleMergeConfirm()}>
                <GitMerge className="w-3.5 h-3.5" />
                Confirm Safe Merge
              </Button>
            </div>
          </div>
        )}
      </ModalDialog>

      <CsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        entityLabel="Contacts"
        fields={[
          { key: 'firstName', label: 'First Name', required: true },
          { key: 'lastName', label: 'Last Name', required: true },
          { key: 'email', label: 'Email', required: true },
          { key: 'phone', label: 'Phone' },
          { key: 'jobTitle', label: 'Job Title' },
        ]}
        existingEmails={workspace.contacts.map((c) => c.email)}
        onImportRows={async (rows) => {
          let imported = 0;
          const errors: string[] = [];
          for (let i = 0; i < rows.length; i++) {
            const parsed = contactInputSchema.safeParse({
              ...rows[i],
              ownerId: currentMember.userId,
            });
            if (!parsed.success) {
              errors.push(`Row ${i + 1}: ${parsed.error.issues[0]?.message}`);
              continue;
            }
            await getRepository().upsertContact(activeOrgId, parsed.data, currentMember);
            imported++;
          }
          await refreshWorkspace();
          return { imported, errors };
        }}
      />
    </div>
  );
}
