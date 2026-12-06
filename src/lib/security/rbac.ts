import type { OrgMember, Role } from '../../types/crm';

export type Permission =
  | 'dashboard:view'
  | 'customers:read'
  | 'customers:write'
  | 'customers:delete'
  | 'contacts:read'
  | 'contacts:write'
  | 'contacts:delete'
  | 'leads:read'
  | 'leads:write'
  | 'leads:convert'
  | 'leads:delete'
  | 'opportunities:read'
  | 'opportunities:write'
  | 'opportunities:manage_pipelines'
  | 'opportunities:delete'
  | 'tasks:read'
  | 'tasks:write'
  | 'calendar:read'
  | 'calendar:write'
  | 'campaigns:read'
  | 'campaigns:write'
  | 'support:read'
  | 'support:write'
  | 'reports:view'
  | 'reports:export'
  | 'automation:read'
  | 'automation:manage'
  | 'team:read'
  | 'team:manage'
  | 'settings:manage'
  | 'audit:read'
  | 'import_export:execute';

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Administrator',
  org_admin: 'Organization Administrator',
  sales_manager: 'Sales Manager',
  sales_rep: 'Sales Representative',
  marketing_manager: 'Marketing Manager',
  support_agent: 'Support Agent',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  super_admin: 'Platform-wide multi-tenant governance, security audits, and full system access.',
  org_admin: 'Full organization configuration, team & role governance, automation rules, and audit logs.',
  sales_manager: 'Pipeline leadership, lead assignment, opportunity oversight, team reports, and CSV exports.',
  sales_rep: 'Manage assigned leads, contacts, opportunities, tasks, calendar events, and customer logs.',
  marketing_manager: 'Campaign creation, lead attribution analytics, lead generation, and marketing exports.',
  support_agent: 'Manage customer support tickets, SLA resolution, internal notes, and customer history.',
};

const ALL_PERMISSIONS: Permission[] = [
  'dashboard:view',
  'customers:read',
  'customers:write',
  'customers:delete',
  'contacts:read',
  'contacts:write',
  'contacts:delete',
  'leads:read',
  'leads:write',
  'leads:convert',
  'leads:delete',
  'opportunities:read',
  'opportunities:write',
  'opportunities:manage_pipelines',
  'opportunities:delete',
  'tasks:read',
  'tasks:write',
  'calendar:read',
  'calendar:write',
  'campaigns:read',
  'campaigns:write',
  'support:read',
  'support:write',
  'reports:view',
  'reports:export',
  'automation:read',
  'automation:manage',
  'team:read',
  'team:manage',
  'settings:manage',
  'audit:read',
  'import_export:execute',
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: ALL_PERMISSIONS,
  org_admin: ALL_PERMISSIONS,
  sales_manager: [
    'dashboard:view',
    'customers:read',
    'customers:write',
    'contacts:read',
    'contacts:write',
    'contacts:delete',
    'leads:read',
    'leads:write',
    'leads:convert',
    'leads:delete',
    'opportunities:read',
    'opportunities:write',
    'opportunities:manage_pipelines',
    'opportunities:delete',
    'tasks:read',
    'tasks:write',
    'calendar:read',
    'calendar:write',
    'campaigns:read',
    'support:read',
    'reports:view',
    'reports:export',
    'automation:read',
    'team:read',
    'import_export:execute',
  ],
  sales_rep: [
    'dashboard:view',
    'customers:read',
    'customers:write',
    'contacts:read',
    'contacts:write',
    'leads:read',
    'leads:write',
    'leads:convert',
    'opportunities:read',
    'opportunities:write',
    'tasks:read',
    'tasks:write',
    'calendar:read',
    'calendar:write',
    'campaigns:read',
    'support:read',
    'reports:view',
    'team:read',
  ],
  marketing_manager: [
    'dashboard:view',
    'customers:read',
    'contacts:read',
    'leads:read',
    'leads:write',
    'opportunities:read',
    'tasks:read',
    'tasks:write',
    'calendar:read',
    'calendar:write',
    'campaigns:read',
    'campaigns:write',
    'reports:view',
    'reports:export',
    'automation:read',
    'team:read',
    'import_export:execute',
  ],
  support_agent: [
    'dashboard:view',
    'customers:read',
    'contacts:read',
    'tasks:read',
    'tasks:write',
    'calendar:read',
    'calendar:write',
    'support:read',
    'support:write',
    'reports:view',
    'team:read',
  ],
};

export function hasPermission(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function assertPermission(member: OrgMember | null | undefined, permission: Permission): void {
  if (!member || member.status !== 'active') {
    throw new Error('Authorization failed: Active organization membership is required.');
  }
  if (!hasPermission(member.role, permission)) {
    throw new Error(
      `Permission denied: Role "${ROLE_LABELS[member.role]}" lacks "${permission}" capability.`
    );
  }
}

export function canModifyOwnedRecord(
  member: OrgMember,
  recordOwnerId: string | undefined,
  elevatedPermission: Permission
): boolean {
  if (member.status !== 'active') return false;
  if (member.role === 'super_admin' || member.role === 'org_admin' || member.role === 'sales_manager') {
    return hasPermission(member.role, elevatedPermission);
  }
  return recordOwnerId === member.userId && hasPermission(member.role, elevatedPermission);
}

export function canAssignRole(actorRole: Role, targetRole: Role): boolean {
  if (actorRole === 'super_admin') return true;
  if (actorRole === 'org_admin') {
    return targetRole !== 'super_admin';
  }
  return false;
}
