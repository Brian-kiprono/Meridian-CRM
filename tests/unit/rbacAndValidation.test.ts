import { describe, expect, it } from 'vitest';
import {
  assertPermission,
  canAssignRole,
  canModifyOwnedRecord,
  hasPermission,
} from '../../src/lib/security/rbac';
import {
  customerInputSchema,
  isSafeHttpUrl,
  leadInputSchema,
  opportunityInputSchema,
} from '../../src/schemas/crmSchemas';
import { buildCsvString, parseCsvString } from '../../src/lib/utils/csv';
import type { OrgMember } from '../../src/types/crm';

const activeRep: OrgMember = {
  userId: 'usr_rep',
  orgId: 'org_northstar',
  email: 'rep@northstarcloud.io',
  displayName: 'Rep User',
  role: 'sales_rep',
  status: 'active',
  joinedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const suspendedAdmin: OrgMember = {
  ...activeRep,
  userId: 'usr_susp',
  role: 'org_admin',
  status: 'suspended',
};

describe('RBAC Enforcement', () => {
  it('denies team management, settings, and audit log reads to sales_rep', () => {
    expect(hasPermission('sales_rep', 'team:manage')).toBe(false);
    expect(hasPermission('sales_rep', 'settings:manage')).toBe(false);
    expect(hasPermission('sales_rep', 'audit:read')).toBe(false);
    expect(hasPermission('sales_rep', 'opportunities:write')).toBe(true);
    expect(() => assertPermission(activeRep, 'team:manage')).toThrow(/Permission denied/i);
  });

  it('blocks all permissions for suspended members even with admin role', () => {
    expect(() => assertPermission(suspendedAdmin, 'customers:read')).toThrow(
      /Active organization membership is required/i
    );
    expect(canModifyOwnedRecord(suspendedAdmin, 'usr_susp', 'customers:write')).toBe(false);
  });

  it('prevents privilege escalation when assigning super_admin from org_admin', () => {
    expect(canAssignRole('org_admin', 'sales_manager')).toBe(true);
    expect(canAssignRole('org_admin', 'super_admin')).toBe(false);
    expect(canAssignRole('sales_manager', 'sales_rep')).toBe(false);
    expect(canAssignRole('super_admin', 'super_admin')).toBe(true);
  });

  it('enforces record ownership for sales_rep while allowing sales_manager oversight', () => {
    expect(canModifyOwnedRecord(activeRep, 'usr_rep', 'opportunities:write')).toBe(true);
    expect(canModifyOwnedRecord(activeRep, 'usr_other', 'opportunities:write')).toBe(false);
    const manager: OrgMember = { ...activeRep, userId: 'usr_mgr', role: 'sales_manager' };
    expect(canModifyOwnedRecord(manager, 'usr_other', 'opportunities:write')).toBe(true);
  });
});

describe('Zod Schema Validation & XSS URL Guards', () => {
  it('rejects javascript: and data: URLs in customer website fields', () => {
    expect(isSafeHttpUrl('https://acme.example.com')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);

    const parsed = customerInputSchema.safeParse({
      name: 'Malicious Co',
      ownerId: 'usr_elena',
      website: 'javascript:alert(document.cookie)',
      annualRevenue: 1000,
    });
    expect(parsed.success).toBe(false);
  });

  it('rejects negative deal values and out-of-range lead scores', () => {
    const badOpp = opportunityInputSchema.safeParse({
      pipelineId: 'pipe_01',
      customerId: 'cust_01',
      name: 'Invalid Deal',
      stage: 'proposal',
      value: -500,
      probability: 50,
      expectedCloseDate: '2026-12-30',
      ownerId: 'usr_elena',
    });
    expect(badOpp.success).toBe(false);

    const badLead = leadInputSchema.safeParse({
      name: 'Test Lead',
      company: 'Test Corp',
      email: 'test@example.com',
      score: 145,
      ownerId: 'usr_elena',
    });
    expect(badLead.success).toBe(false);
  });
});

describe('CSV Parser & Formula Injection Neutralization', () => {
  it('neutralizes leading = + - @ formula payloads on CSV export', () => {
    const csv = buildCsvString(
      [
        { name: '=CMD("calc")', email: '+evil@example.com', notes: '@SUM(A1:A2)' },
        { name: 'Normal, Inc.', email: 'ok@example.com', notes: 'Safe "quoted" text' },
      ],
      [
        { key: 'name', header: 'Name' },
        { key: 'email', header: 'Email' },
        { key: 'notes', header: 'Notes' },
      ]
    );

    expect(csv).toContain("'=CMD(\"\"calc\"\")");
    expect(csv).toContain("'+evil@example.com");
    expect(csv).toContain("'@SUM(A1:A2)");
    expect(csv).toContain('"Normal, Inc."');
  });

  it('parses RFC-4180 quoted fields and commas accurately', () => {
    const parsed = parseCsvString(
      'Name,Email,Company\r\n"Vance, Elena",elena@northstar.io,"Northstar ""Cloud"" Inc"\r\n'
    );
    expect(parsed.headers).toEqual(['Name', 'Email', 'Company']);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].Name).toBe('Vance, Elena');
    expect(parsed.rows[0].Company).toBe('Northstar "Cloud" Inc');
  });
});
