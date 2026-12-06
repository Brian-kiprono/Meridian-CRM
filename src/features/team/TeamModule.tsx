import { useMemo, useState } from 'react';
import { Copy, Shield, UserPlus, UserX } from 'lucide-react';
import type { Role } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import {
  canAssignRole,
  hasPermission,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
} from '../../lib/security/rbac';
import { calculateMetrics } from '../../services/analytics/metricsEngine';
import { formatCurrency, formatDate } from '../../lib/utils/formatters';
import {
  Button,
  ModalDialog,
  Panel,
  StatusTag,
  inputClassName,
  labelClassName,
} from '../../components/ui/Primitives';

export function TeamModule() {
  const { workspace, activeOrgId, currentMember, getRepository, refreshWorkspace, addToast } =
    useCrmStore();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<Role, 'super_admin'>>('sales_rep');
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const metrics = useMemo(() => (workspace ? calculateMetrics(workspace) : null), [workspace]);

  if (!workspace || !currentMember || !activeOrgId || !metrics) return null;

  const canManageTeam = hasPermission(currentMember.role, 'team:manage');
  const tz = workspace.organization.timezone;
  const currency = workspace.organization.currency;

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setSaving(true);
    try {
      const res = await getRepository().inviteMember(
        activeOrgId,
        { email: inviteEmail.trim(), role: inviteRole },
        currentMember
      );
      await refreshWorkspace();
      setGeneratedToken(res.rawToken);
      setInviteEmail('');
      addToast('success', 'Invitation generated and stored as SHA-256 hash.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to create invitation.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (userId: string, role: Role) => {
    try {
      await getRepository().updateMemberRole(activeOrgId, userId, role, currentMember);
      await refreshWorkspace();
      addToast('success', 'Member role updated.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const handleToggleStatus = async (userId: string, currentStatus: 'active' | 'suspended') => {
    const next = currentStatus === 'active' ? 'suspended' : 'active';
    try {
      await getRepository().toggleMemberStatus(activeOrgId, userId, next, currentMember);
      await refreshWorkspace();
      addToast('info', `Member status set to ${next}.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleRemove = async (userId: string, name: string) => {
    try {
      await getRepository().removeMember(activeOrgId, userId, currentMember);
      await refreshWorkspace();
      addToast('info', `Removed ${name} from organization.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to remove member.');
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await getRepository().revokeInvitation(activeOrgId, inviteId, currentMember);
      await refreshWorkspace();
      addToast('info', 'Invitation revoked.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to revoke invitation.');
    }
  };

  const assignableRoles: Role[] = (
    ['org_admin', 'sales_manager', 'sales_rep', 'marketing_manager', 'support_agent'] as Role[]
  ).filter((r) => canAssignRole(currentMember.role, r));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Team, Invitations & Role Governance
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {workspace.members.length} members · {workspace.invitations.filter((i) => i.status === 'pending').length}{' '}
            pending invitations · Server-enforced RBAC
          </p>
        </div>

        {canManageTeam && (
          <Button
            size="sm"
            onClick={() => {
              setGeneratedToken(null);
              setInviteOpen(true);
            }}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Invite Member
          </Button>
        )}
      </div>

      {/* Directory */}
      <Panel className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Organization Directory
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2.5 px-4 font-medium">Member</th>
                <th className="py-2.5 px-4 font-medium">Role</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Won Revenue</th>
                <th className="py-2.5 px-4 font-medium text-right">Win Rate</th>
                <th className="py-2.5 px-4 font-medium">Joined</th>
                {canManageTeam && <th className="py-2.5 px-4 font-medium text-right">Controls</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {workspace.members.map((m) => {
                const perf = metrics.repPerformance.find((p) => p.userId === m.userId);
                const isSelf = m.userId === currentMember.userId;
                return (
                  <tr key={m.userId}>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {m.displayName} {isSelf && '(You)'}
                      </div>
                      <div className="text-slate-500">{m.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      {canManageTeam && !isSelf && m.role !== 'super_admin' ? (
                        <select
                          value={m.role}
                          onChange={(e) => void handleRoleChange(m.userId, e.target.value as Role)}
                          className={`${inputClassName} w-44 py-1 text-xs`}
                          aria-label={`Role for ${m.displayName}`}
                        >
                          {assignableRoles.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <StatusTag label={ROLE_LABELS[m.role]} tone="info" />
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={m.status}
                        tone={m.status === 'active' ? 'success' : 'danger'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">
                      {formatCurrency(perf?.revenueGenerated ?? 0, currency)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      {perf?.conversionRate ?? 0}%
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-500">
                      {formatDate(m.joinedAt, tz)}
                    </td>
                    {canManageTeam && (
                      <td className="py-3 px-4 text-right">
                        {!isSelf && m.role !== 'super_admin' && (
                          <div className="inline-flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleToggleStatus(m.userId, m.status)}
                            >
                              {m.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleRemove(m.userId, m.displayName)}
                              title="Remove member"
                            >
                              <UserX className="w-3.5 h-3.5 text-red-500" />
                            </Button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Invitations */}
      {workspace.invitations.length > 0 && (
        <Panel className="overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Organization Invitations
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {workspace.invitations.map((inv) => (
              <div key={inv.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{inv.email}</div>
                  <div className="text-slate-500">
                    Role: {ROLE_LABELS[inv.role]} · Expires {formatDate(inv.expiresAt, tz)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusTag
                    label={inv.status}
                    tone={inv.status === 'pending' ? 'warning' : 'neutral'}
                  />
                  {canManageTeam && inv.status === 'pending' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleRevokeInvite(inv.id)}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* RBAC Matrix */}
      <Panel className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-blue-600" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Role-Based Access Control (RBAC) Matrix
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
            <div
              key={role}
              className="p-3 rounded-md border border-slate-200 dark:border-slate-800 text-xs space-y-1.5"
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {ROLE_LABELS[role]}
              </div>
              <p className="text-slate-500">{ROLE_DESCRIPTIONS[role]}</p>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                {ROLE_PERMISSIONS[role].length} granted capabilities
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <ModalDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Team Member"
        subtitle="Generates a single-use 7-day token stored as a SHA-256 hash."
      >
        {generatedToken ? (
          <div className="space-y-4">
            <div className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-800 dark:text-emerald-300">
              Invitation created. Copy and share this single-use token securely now — it cannot be
              recovered later because only its hash is persisted.
            </div>
            <div className="flex items-center gap-2">
              <input readOnly value={generatedToken} className={`${inputClassName} font-mono text-xs`} />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard?.writeText(generatedToken);
                  addToast('info', 'Invitation token copied.');
                }}
              >
                <Copy className="w-3.5 h-3.5" />
                Copy
              </Button>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setInviteOpen(false)}>Done</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleInvite(e)} className="space-y-4">
            <div>
              <label className={labelClassName}>Work Email *</label>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className={inputClassName}
                placeholder="colleague@company.com"
              />
            </div>
            <div>
              <label className={labelClassName}>Assigned Role</label>
              <select
                value={inviteRole}
                onChange={(e) =>
                  setInviteRole(e.target.value as Exclude<Role, 'super_admin'>)
                }
                className={inputClassName}
              >
                <option value="org_admin">Organization Administrator</option>
                <option value="sales_manager">Sales Manager</option>
                <option value="sales_rep">Sales Representative</option>
                <option value="marketing_manager">Marketing Manager</option>
                <option value="support_agent">Support Agent</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Generating...' : 'Create Invitation'}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
