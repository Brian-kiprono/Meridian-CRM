import { beforeEach, describe, expect, it } from 'vitest';
import { DemoIndexedDbRepository } from '../../src/services/repositories/demoIndexedDbAdapter';
import { findDuplicateContacts } from '../../src/services/repositories/crmRepository';

describe('Multi-Tenant Isolation, RBAC & Workflow Integrity', () => {
  let repo: DemoIndexedDbRepository;

  beforeEach(async () => {
    repo = new DemoIndexedDbRepository();
    await repo.resetDemoData();
  });

  it('blocks Company A user from reading or mutating Company B (org_helios) data', async () => {
    const northstarWs = await repo.loadWorkspace('org_northstar', 'usr_priya');
    const priya = northstarWs.members.find((m) => m.userId === 'usr_priya')!;

    await expect(repo.loadWorkspace('org_helios', 'usr_priya')).rejects.toThrow(
      /Access denied|tenant isolation/i
    );

    await expect(
      repo.upsertCustomer(
        'org_helios',
        {
          name: 'Cross-Tenant Intrusion Corp',
          industry: 'Security',
          email: 'intrusion@example.com',
          phone: '',
          website: 'https://example.com',
          address: '',
          country: 'US',
          ownerId: 'usr_priya',
          customerType: 'enterprise',
          status: 'active',
          source: 'Direct',
          annualRevenue: 1000,
          notes: '',
        },
        priya
      )
    ).rejects.toThrow(/Tenant isolation|Access denied/i);
  });

  it('blocks sales_rep from privilege escalation, team invites, and reopening closed deals', async () => {
    const ws = await repo.loadWorkspace('org_northstar', 'usr_priya');
    const priya = ws.members.find((m) => m.userId === 'usr_priya')!;
    const closedOpp = ws.opportunities.find((o) => o.stage === 'closed_won')!;

    await expect(
      repo.inviteMember('org_northstar', { email: 'hacker@example.com', role: 'org_admin' }, priya)
    ).rejects.toThrow(/Permission denied/i);

    await expect(
      repo.updateMemberRole('org_northstar', 'usr_priya', 'org_admin', priya)
    ).rejects.toThrow(/Permission denied/i);

    await expect(
      repo.moveOpportunityStage('org_northstar', closedOpp.id, 'negotiation', priya)
    ).rejects.toThrow(/Closed deals are locked/i);
  });

  it('executes lead conversion atomically, prevents duplicate conversion, and runs idempotent automation', async () => {
    const ws = await repo.loadWorkspace('org_northstar', 'usr_elena');
    const elena = ws.members.find((m) => m.userId === 'usr_elena')!;

    // Create a qualified high-value lead to trigger automation & test conversion
    const newLead = await repo.upsertLead(
      'org_northstar',
      {
        name: 'Sora Takahashi',
        company: 'Kestrel Robotics',
        email: 'sora@kestrelrobotics.example.com',
        phone: '+1-415-555-0192',
        jobTitle: 'VP Platform',
        source: 'Enterprise Referral',
        status: 'qualified',
        score: 91,
        ownerId: 'usr_priya',
        estimatedValue: 185000,
        industry: 'Robotics',
        notes: 'Ready for formal proposal.',
      },
      elena
    );

    const afterCreate = await repo.loadWorkspace('org_northstar', 'usr_elena');
    const execCount1 = afterCreate.automationExecutions.length;
    expect(execCount1).toBeGreaterThan(ws.automationExecutions.length);

    // Updating the same lead should NOT duplicate idempotent rule executions
    await repo.upsertLead('org_northstar', { ...newLead, notes: 'Updated note' }, elena);
    const afterUpdate = await repo.loadWorkspace('org_northstar', 'usr_elena');
    expect(afterUpdate.automationExecutions.length).toBe(execCount1);

    // Convert lead -> creates Customer + Contact + Opportunity + updates Lead
    const converted = await repo.convertLead(
      'org_northstar',
      newLead.id,
      {
        opportunityName: 'Kestrel Robotics Platform Deal',
        opportunityValue: 185000,
        pipelineId: afterUpdate.pipelines[0].id,
      },
      elena
    );

    expect(converted.lead.status).toBe('converted');
    expect(converted.customer.name).toBe('Kestrel Robotics');
    expect(converted.contact.normalizedEmail).toBe('sora@kestrelrobotics.example.com');
    expect(converted.opportunity.value).toBe(185000);

    // Converting the same lead twice must fail cleanly
    await expect(
      repo.convertLead(
        'org_northstar',
        newLead.id,
        {
          opportunityName: 'Duplicate Attempt',
          opportunityValue: 185000,
          pipelineId: afterUpdate.pipelines[0].id,
        },
        elena
      )
    ).rejects.toThrowError('This lead has already been converted.');
  });

  it('detects duplicate contacts by normalized email and merges them safely', async () => {
    const ws = await repo.loadWorkspace('org_northstar', 'usr_elena');
    const elena = ws.members.find((m) => m.userId === 'usr_elena')!;
    const dupGroups = findDuplicateContacts(ws.contacts);

    expect(dupGroups.length).toBeGreaterThanOrEqual(1);
    const group = dupGroups[0];
    expect(group.items.length).toBeGreaterThanOrEqual(2);

    const merged = await repo.mergeContacts(
      'org_northstar',
      group.items[0].id,
      group.items[1].id,
      elena
    );
    expect(merged.id).toBe(group.items[0].id);

    const refreshed = await repo.loadWorkspace('org_northstar', 'usr_elena');
    expect(findDuplicateContacts(refreshed.contacts).length).toBe(dupGroups.length - 1);
  });
});
