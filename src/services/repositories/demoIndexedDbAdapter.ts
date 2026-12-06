import type {
  Activity,
  AuditLog,
  AutomationRule,
  CalendarEvent,
  Campaign,
  Contact,
  CrmFile,
  Customer,
  CustomFieldDefinition,
  Invitation,
  Lead,
  Notification,
  Opportunity,
  OpportunityStage,
  Organization,
  OrgMember,
  Pipeline,
  Product,
  Role,
  SupportComment,
  SupportTicket,
  Task,
  WorkspaceDataset,
} from '../../types/crm';
import { createDemoSeedData } from '../../data/seed/demoSeed';
import {
  assertPermission,
  canAssignRole,
  canModifyOwnedRecord,
} from '../../lib/security/rbac';
import { generateId, normalizeEmail } from '../../lib/utils/formatters';
import {
  getStageProbability,
  type ICrmRepository,
  runAutomationRulesLocally,
  validateStageTransition,
} from './crmRepository';

const DB_NAME = 'meridian_crm_demo_v1';
const STORE_NAME = 'workspaces';
const STORAGE_KEY = 'meridian_demo_workspaces_v1';

type StoreMap = Record<string, WorkspaceDataset>;

async function readFromIndexedDb(): Promise<StoreMap | null> {
  if (typeof indexedDB === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      try {
        const db = req.result;
        const tx = db.transaction(STORE_NAME, 'readonly');
        const getReq = tx.objectStore(STORE_NAME).get(STORAGE_KEY);
        getReq.onsuccess = () => resolve((getReq.result as StoreMap | undefined) ?? null);
        getReq.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    };
    req.onerror = () => resolve(null);
  });
}

async function writeToIndexedDb(data: StoreMap): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    return;
  }
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      try {
        const db = req.result;
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(data, STORAGE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    };
    req.onerror = () => resolve();
  });
}

export class DemoIndexedDbRepository implements ICrmRepository {
  private memoryStore: StoreMap | null = null;

  getMode(): 'demo' | 'firebase' {
    return 'demo';
  }

  private async getStore(): Promise<StoreMap> {
    if (this.memoryStore) return this.memoryStore;
    const fromIdb = await readFromIndexedDb();
    if (fromIdb && Object.keys(fromIdb).length > 0) {
      this.memoryStore = fromIdb;
      return this.memoryStore;
    }
    this.memoryStore = createDemoSeedData();
    await writeToIndexedDb(this.memoryStore);
    return this.memoryStore;
  }

  private async saveStore(store: StoreMap): Promise<void> {
    this.memoryStore = store;
    await writeToIndexedDb(store);
  }

  private async getAuthorizedWorkspace(
    orgId: string,
    actorUserId: string
  ): Promise<{ store: StoreMap; ws: WorkspaceDataset; member: OrgMember }> {
    const store = await this.getStore();
    const ws = store[orgId];
    if (!ws) {
      throw new Error(`Tenant isolation error: Organization "${orgId}" does not exist.`);
    }
    const member = ws.members.find((m) => m.userId === actorUserId && m.status === 'active');
    if (!member) {
      throw new Error(
        `Tenant isolation denied: User "${actorUserId}" is not an active member of "${orgId}".`
      );
    }
    return { store, ws, member };
  }

  async resetDemoData(): Promise<void> {
    const fresh = createDemoSeedData();
    await this.saveStore(fresh);
  }

  async listUserOrganizations(userId: string): Promise<Organization[]> {
    const store = await this.getStore();
    return Object.values(store)
      .filter((ws) => ws.members.some((m) => m.userId === userId && m.status === 'active'))
      .map((ws) => ws.organization);
  }

  async loadWorkspace(orgId: string, actorUserId: string): Promise<WorkspaceDataset> {
    const { ws } = await this.getAuthorizedWorkspace(orgId, actorUserId);
    return structuredClone(ws);
  }

  async createOrganization(
    input: { name: string; industry: string; timezone: string; currency: string },
    actor: { uid: string; email: string; displayName: string }
  ): Promise<Organization> {
    const store = await this.getStore();
    const orgId = generateId('org');
    const now = new Date().toISOString();
    const org: Organization = {
      id: orgId,
      name: input.name,
      industry: input.industry,
      website: '',
      address: '',
      timezone: input.timezone || 'UTC',
      currency: input.currency || 'USD',
      dateFormat: 'MMM d, yyyy',
      numberFormat: 'en-US',
      ownerId: actor.uid,
      createdAt: now,
      updatedAt: now,
    };
    const member: OrgMember = {
      userId: actor.uid,
      orgId,
      email: actor.email,
      displayName: actor.displayName,
      title: 'Organization Owner',
      role: 'org_admin',
      status: 'active',
      joinedAt: now,
      updatedAt: now,
    };
    const defaultPipeline: Pipeline = {
      id: generateId('pipe'),
      orgId,
      name: 'Standard Sales Pipeline',
      isDefault: true,
      stageIds: [
        'prospecting',
        'qualification',
        'needs_analysis',
        'proposal',
        'negotiation',
        'closed_won',
        'closed_lost',
      ],
      createdAt: now,
      updatedAt: now,
    };
    store[orgId] = {
      organization: org,
      members: [member],
      invitations: [],
      customers: [],
      contacts: [],
      leads: [],
      pipelines: [defaultPipeline],
      opportunities: [],
      tasks: [],
      activities: [],
      calendarEvents: [],
      campaigns: [],
      supportTickets: [],
      supportComments: [],
      notifications: [],
      automationRules: [],
      automationExecutions: [],
      files: [],
      products: [],
      customFields: [],
      auditLogs: [
        {
          id: generateId('aud'),
          orgId,
          actorId: actor.uid,
          actorEmail: actor.email,
          action: 'organization.created',
          resourceType: 'organization',
          resourceId: orgId,
          summary: `Created workspace "${org.name}".`,
          createdAt: now,
        },
      ],
    };
    await this.saveStore(store);
    return org;
  }

  async updateOrganization(
    orgId: string,
    patch: Partial<Organization>,
    actor: OrgMember
  ): Promise<Organization> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'settings:manage');
    const now = new Date().toISOString();
    ws.organization = {
      ...ws.organization,
      name: patch.name ?? ws.organization.name,
      industry: patch.industry ?? ws.organization.industry,
      website: patch.website ?? ws.organization.website,
      address: patch.address ?? ws.organization.address,
      timezone: patch.timezone ?? ws.organization.timezone,
      currency: patch.currency ?? ws.organization.currency,
      dateFormat: patch.dateFormat ?? ws.organization.dateFormat,
      numberFormat: patch.numberFormat ?? ws.organization.numberFormat,
      updatedAt: now,
    };
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'organization.updated',
      resourceType: 'organization',
      resourceId: orgId,
      summary: `Updated organization configuration for "${ws.organization.name}".`,
      createdAt: now,
    });
    await this.saveStore(store);
    return ws.organization;
  }

  async inviteMember(
    orgId: string,
    input: { email: string; role: Exclude<Role, 'super_admin'> },
    actor: OrgMember
  ): Promise<{ invitation: Invitation; rawToken: string }> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'team:manage');
    if (!canAssignRole(member.role, input.role)) {
      throw new Error('Permission denied: Cannot invite user with higher privilege.');
    }
    const rawToken = generateId('inv_tok');
    const now = new Date().toISOString();
    const invitation: Invitation = {
      id: generateId('inv'),
      orgId,
      email: normalizeEmail(input.email),
      role: input.role,
      tokenHash: `hash_${rawToken}`,
      invitedBy: member.userId,
      status: 'pending',
      expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      createdAt: now,
      updatedAt: now,
    };
    ws.invitations.unshift(invitation);
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'team.invited',
      resourceType: 'invitation',
      resourceId: invitation.id,
      summary: `Invited ${invitation.email} as ${invitation.role}.`,
      createdAt: now,
    });
    await this.saveStore(store);
    return { invitation, rawToken };
  }

  async revokeInvitation(orgId: string, inviteId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'team:manage');
    const inv = ws.invitations.find((i) => i.id === inviteId);
    if (!inv) throw new Error('Invitation not found.');
    inv.status = 'revoked';
    inv.updatedAt = new Date().toISOString();
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'team.invitation_revoked',
      resourceType: 'invitation',
      resourceId: inviteId,
      summary: `Revoked invitation for ${inv.email}.`,
      createdAt: inv.updatedAt,
    });
    await this.saveStore(store);
  }

  async updateMemberRole(
    orgId: string,
    targetUserId: string,
    role: Role,
    actor: OrgMember
  ): Promise<OrgMember> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'team:manage');
    if (!canAssignRole(member.role, role)) {
      throw new Error('Permission denied: Cannot assign privileged role.');
    }
    const target = ws.members.find((m) => m.userId === targetUserId);
    if (!target) throw new Error('Member not found.');
    const oldRole = target.role;
    target.role = role;
    target.updatedAt = new Date().toISOString();
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'team.role_changed',
      resourceType: 'member',
      resourceId: targetUserId,
      summary: `Changed ${target.displayName} role from ${oldRole} to ${role}.`,
      createdAt: target.updatedAt,
    });
    await this.saveStore(store);
    return target;
  }

  async toggleMemberStatus(
    orgId: string,
    targetUserId: string,
    status: 'active' | 'suspended',
    actor: OrgMember
  ): Promise<OrgMember> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'team:manage');
    if (targetUserId === member.userId && status === 'suspended') {
      throw new Error('You cannot suspend your own active administrator account.');
    }
    const target = ws.members.find((m) => m.userId === targetUserId);
    if (!target) throw new Error('Member not found.');
    target.status = status;
    target.updatedAt = new Date().toISOString();
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: `team.member_${status}`,
      resourceType: 'member',
      resourceId: targetUserId,
      summary: `Set ${target.displayName} access status to ${status}.`,
      createdAt: target.updatedAt,
    });
    await this.saveStore(store);
    return target;
  }

  async removeMember(orgId: string, targetUserId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'team:manage');
    if (targetUserId === member.userId) {
      throw new Error('You cannot remove your own membership.');
    }
    const idx = ws.members.findIndex((m) => m.userId === targetUserId);
    if (idx === -1) throw new Error('Member not found.');
    const [removed] = ws.members.splice(idx, 1);
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'team.member_removed',
      resourceType: 'member',
      resourceId: targetUserId,
      summary: `Removed ${removed.displayName} from organization.`,
      createdAt: new Date().toISOString(),
    });
    await this.saveStore(store);
  }

  async upsertCustomer(
    orgId: string,
    input: Omit<Customer, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Customer> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'customers:write');
    const now = new Date().toISOString();
    if (input.id) {
      const idx = ws.customers.findIndex((c) => c.id === input.id);
      if (idx === -1) throw new Error('Customer not found.');
      if (!canModifyOwnedRecord(member, ws.customers[idx].ownerId, 'customers:write')) {
        throw new Error('Permission denied: Only account owner or manager can update this customer.');
      }
      const updated: Customer = { ...ws.customers[idx], ...input, orgId, updatedAt: now };
      ws.customers[idx] = updated;
      ws.auditLogs.unshift({
        id: generateId('aud'),
        orgId,
        actorId: member.userId,
        actorEmail: member.email,
        action: 'customer.updated',
        resourceType: 'customer',
        resourceId: updated.id,
        summary: `Updated customer "${updated.name}".`,
        createdAt: now,
      });
      await this.saveStore(store);
      return updated;
    }
    const created: Customer = {
      ...input,
      id: generateId('cust'),
      orgId,
      createdAt: now,
      updatedAt: now,
    };
    ws.customers.unshift(created);
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'customer.created',
      resourceType: 'customer',
      resourceId: created.id,
      summary: `Created customer "${created.name}".`,
      createdAt: now,
    });
    await this.saveStore(store);
    return created;
  }

  async deleteCustomer(orgId: string, customerId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'customers:delete');
    const idx = ws.customers.findIndex((c) => c.id === customerId);
    if (idx === -1) throw new Error('Customer not found.');
    const [removed] = ws.customers.splice(idx, 1);
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'customer.deleted',
      resourceType: 'customer',
      resourceId: customerId,
      summary: `Deleted customer "${removed.name}".`,
      createdAt: new Date().toISOString(),
    });
    await this.saveStore(store);
  }

  async upsertContact(
    orgId: string,
    input: Omit<Contact, 'id' | 'orgId' | 'normalizedEmail' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
    actor: OrgMember
  ): Promise<Contact> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'contacts:write');
    const now = new Date().toISOString();
    const normEmail = normalizeEmail(input.email);

    if (input.id) {
      const idx = ws.contacts.findIndex((c) => c.id === input.id);
      if (idx === -1) throw new Error('Contact not found.');
      if (!canModifyOwnedRecord(member, ws.contacts[idx].ownerId, 'contacts:write')) {
        throw new Error('Permission denied: Only contact owner or manager can edit this contact.');
      }
      const updated: Contact = {
        ...ws.contacts[idx],
        ...input,
        orgId,
        normalizedEmail: normEmail,
        updatedAt: now,
      };
      ws.contacts[idx] = updated;
      await this.saveStore(store);
      return updated;
    }

    const created: Contact = {
      ...input,
      id: generateId('cont'),
      orgId,
      normalizedEmail: normEmail,
      createdAt: now,
      updatedAt: now,
    };
    ws.contacts.unshift(created);
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'contact.created',
      resourceType: 'contact',
      resourceId: created.id,
      summary: `Created contact ${created.firstName} ${created.lastName} (${created.email}).`,
      createdAt: now,
    });
    await this.saveStore(store);
    return created;
  }

  async mergeContacts(
    orgId: string,
    primaryContactId: string,
    duplicateContactId: string,
    actor: OrgMember
  ): Promise<Contact> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'contacts:write');
    const primaryIdx = ws.contacts.findIndex((c) => c.id === primaryContactId);
    const dupIdx = ws.contacts.findIndex((c) => c.id === duplicateContactId);
    if (primaryIdx === -1 || dupIdx === -1 || primaryContactId === duplicateContactId) {
      throw new Error('Valid primary and duplicate contacts are required to merge.');
    }
    const primary = ws.contacts[primaryIdx];
    const dup = ws.contacts[dupIdx];
    const now = new Date().toISOString();

    const merged: Contact = {
      ...primary,
      phone: primary.phone || dup.phone,
      jobTitle: primary.jobTitle || dup.jobTitle,
      department: primary.department || dup.department,
      location: primary.location || dup.location,
      customerId: primary.customerId || dup.customerId,
      notes: [primary.notes, dup.notes ? `Merged note (${dup.email}): ${dup.notes}` : '']
        .filter(Boolean)
        .join('\n'),
      updatedAt: now,
    };
    ws.contacts[primaryIdx] = merged;
    ws.contacts.splice(dupIdx, 1);

    // Re-link activities, tasks, opportunities referencing duplicate
    ws.opportunities.forEach((o) => {
      if (o.contactId === duplicateContactId) o.contactId = primaryContactId;
    });
    ws.tasks.forEach((t) => {
      if (t.contactId === duplicateContactId) t.contactId = primaryContactId;
    });
    ws.activities.forEach((a) => {
      if (a.contactId === duplicateContactId) a.contactId = primaryContactId;
    });

    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'contact.merged',
      resourceType: 'contact',
      resourceId: primaryContactId,
      summary: `Merged duplicate contact ${dup.firstName} ${dup.lastName} into ${merged.firstName} ${merged.lastName}.`,
      createdAt: now,
    });
    await this.saveStore(store);
    return merged;
  }

  async deleteContact(orgId: string, contactId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'contacts:delete');
    const idx = ws.contacts.findIndex((c) => c.id === contactId);
    if (idx === -1) throw new Error('Contact not found.');
    ws.contacts.splice(idx, 1);
    await this.saveStore(store);
  }

  async upsertLead(
    orgId: string,
    input: Omit<Lead, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Lead> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'leads:write');
    const now = new Date().toISOString();

    if (input.id) {
      const idx = ws.leads.findIndex((l) => l.id === input.id);
      if (idx === -1) throw new Error('Lead not found.');
      const existing = ws.leads[idx];
      if (!canModifyOwnedRecord(member, existing.ownerId, 'leads:write')) {
        throw new Error('Permission denied: Only assigned owner or manager can update this lead.');
      }
      const updated: Lead = { ...existing, ...input, orgId, updatedAt: now };
      ws.leads[idx] = updated;

      if (existing.status !== 'qualified' && updated.status === 'qualified') {
        const effects = runAutomationRulesLocally(
          orgId,
          ws.automationRules,
          ws.automationExecutions,
          'lead_qualified',
          updated.id,
          updated as unknown as Record<string, unknown>,
          member.userId
        );
        this.applyAutomationEffects(ws, effects);
      }

      await this.saveStore(store);
      return updated;
    }

    const created: Lead = {
      ...input,
      id: generateId('lead'),
      orgId,
      lastActivityAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const effects = runAutomationRulesLocally(
      orgId,
      ws.automationRules,
      ws.automationExecutions,
      'lead_created',
      created.id,
      created as unknown as Record<string, unknown>,
      member.userId
    );
    effects.forEach((eff) => {
      if (eff.assignedOwnerId) created.ownerId = eff.assignedOwnerId;
    });
    this.applyAutomationEffects(ws, effects);

    ws.leads.unshift(created);
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'lead.created',
      resourceType: 'lead',
      resourceId: created.id,
      summary: `Created lead "${created.name}" (${created.company}).`,
      createdAt: now,
    });
    await this.saveStore(store);
    return created;
  }

  async convertLead(
    orgId: string,
    leadId: string,
    options: { opportunityName: string; opportunityValue: number; pipelineId: string },
    actor: OrgMember
  ): Promise<{ customer: Customer; contact: Contact; opportunity: Opportunity; lead: Lead }> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'leads:convert');
    const leadIdx = ws.leads.findIndex((l) => l.id === leadId);
    if (leadIdx === -1) throw new Error('Lead not found.');
    const lead = ws.leads[leadIdx];
    if (lead.status === 'converted') {
      throw new Error('This lead has already been converted.');
    }

    const now = new Date().toISOString();
    const normCompany = lead.company.trim().toLowerCase();
    let customer = ws.customers.find((c) => c.name.trim().toLowerCase() === normCompany);
    if (!customer) {
      customer = {
        id: generateId('cust'),
        orgId,
        name: lead.company,
        industry: lead.industry || 'Technology',
        email: lead.email,
        phone: lead.phone,
        website: '',
        address: '',
        country: 'United States',
        ownerId: lead.ownerId,
        customerType: lead.estimatedValue >= 100000 ? 'enterprise' : 'mid_market',
        status: 'active',
        source: lead.source,
        annualRevenue: lead.estimatedValue * 10,
        notes: lead.notes,
        lastInteractionAt: now,
        createdAt: now,
        updatedAt: now,
      };
      ws.customers.unshift(customer);
    }

    const normEmail = normalizeEmail(lead.email);
    let contact = ws.contacts.find((c) => c.normalizedEmail === normEmail);
    if (!contact) {
      const parts = lead.name.trim().split(/\s+/);
      const firstName = parts[0] || lead.name;
      const lastName = parts.slice(1).join(' ') || 'Primary';
      contact = {
        id: generateId('cont'),
        orgId,
        customerId: customer.id,
        firstName,
        lastName,
        email: lead.email,
        normalizedEmail: normEmail,
        phone: lead.phone,
        jobTitle: lead.jobTitle,
        department: '',
        ownerId: lead.ownerId,
        leadSource: lead.source,
        status: 'active',
        location: '',
        notes: lead.notes,
        lastContactedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      ws.contacts.unshift(contact);
    }

    const opportunity: Opportunity = {
      id: generateId('opp'),
      orgId,
      pipelineId: options.pipelineId || ws.pipelines[0]?.id || 'pipe_enterprise',
      customerId: customer.id,
      contactId: contact.id,
      name: options.opportunityName || `${customer.name} — Initial Opportunity`,
      stage: 'qualification',
      value: options.opportunityValue ?? lead.estimatedValue,
      probability: getStageProbability('qualification'),
      expectedCloseDate: new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10),
      ownerId: lead.ownerId,
      productCategory: 'Meridian Core Enterprise',
      notes: `Converted from lead ${lead.name}.`,
      createdAt: now,
      updatedAt: now,
    };
    ws.opportunities.unshift(opportunity);

    const updatedLead: Lead = {
      ...lead,
      status: 'converted',
      convertedCustomerId: customer.id,
      convertedContactId: contact.id,
      convertedOpportunityId: opportunity.id,
      updatedAt: now,
    };
    ws.leads[leadIdx] = updatedLead;

    ws.activities.unshift({
      id: generateId('act'),
      orgId,
      type: 'status_change',
      subject: `Lead Converted: ${lead.name} -> ${opportunity.name}`,
      body: `Created/linked Customer (${customer.name}), Contact (${contact.email}), and Opportunity ($${opportunity.value}).`,
      actorId: member.userId,
      customerId: customer.id,
      contactId: contact.id,
      leadId: lead.id,
      opportunityId: opportunity.id,
      occurredAt: now,
      createdAt: now,
    });

    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'lead.converted',
      resourceType: 'lead',
      resourceId: lead.id,
      summary: `Converted lead ${lead.name} into customer "${customer.name}" and deal "${opportunity.name}".`,
      createdAt: now,
    });

    await this.saveStore(store);
    return { customer, contact, opportunity, lead: updatedLead };
  }

  async deleteLead(orgId: string, leadId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'leads:delete');
    const idx = ws.leads.findIndex((l) => l.id === leadId);
    if (idx === -1) throw new Error('Lead not found.');
    ws.leads.splice(idx, 1);
    await this.saveStore(store);
  }

  async upsertPipeline(
    orgId: string,
    input: Omit<Pipeline, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Pipeline> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'opportunities:manage_pipelines');
    const now = new Date().toISOString();
    if (input.id) {
      const idx = ws.pipelines.findIndex((p) => p.id === input.id);
      if (idx === -1) throw new Error('Pipeline not found.');
      const updated = { ...ws.pipelines[idx], ...input, orgId, updatedAt: now };
      ws.pipelines[idx] = updated;
      await this.saveStore(store);
      return updated;
    }
    const created: Pipeline = {
      ...input,
      id: generateId('pipe'),
      orgId,
      createdAt: now,
      updatedAt: now,
    };
    ws.pipelines.push(created);
    await this.saveStore(store);
    return created;
  }

  async upsertOpportunity(
    orgId: string,
    input: Omit<Opportunity, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Opportunity> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'opportunities:write');
    const now = new Date().toISOString();
    if (input.id) {
      const idx = ws.opportunities.findIndex((o) => o.id === input.id);
      if (idx === -1) throw new Error('Opportunity not found.');
      const prev = ws.opportunities[idx];
      if (!canModifyOwnedRecord(member, prev.ownerId, 'opportunities:write')) {
        throw new Error('Permission denied: Only deal owner or manager can edit this opportunity.');
      }
      const transition = validateStageTransition(prev.stage, input.stage, member.role);
      if (!transition.allowed) throw new Error(transition.reason);

      const updated: Opportunity = {
        ...prev,
        ...input,
        orgId,
        closedAt:
          input.stage === 'closed_won' || input.stage === 'closed_lost'
            ? prev.closedAt || now
            : undefined,
        updatedAt: now,
      };
      ws.opportunities[idx] = updated;
      await this.saveStore(store);
      return updated;
    }

    const created: Opportunity = {
      ...input,
      id: generateId('opp'),
      orgId,
      closedAt:
        input.stage === 'closed_won' || input.stage === 'closed_lost' ? now : undefined,
      createdAt: now,
      updatedAt: now,
    };
    ws.opportunities.unshift(created);
    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'opportunity.created',
      resourceType: 'opportunity',
      resourceId: created.id,
      summary: `Created opportunity "${created.name}" ($${created.value}).`,
      createdAt: now,
    });
    await this.saveStore(store);
    return created;
  }

  async moveOpportunityStage(
    orgId: string,
    oppId: string,
    newStage: OpportunityStage,
    actor: OrgMember
  ): Promise<Opportunity> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'opportunities:write');
    const idx = ws.opportunities.findIndex((o) => o.id === oppId);
    if (idx === -1) throw new Error('Opportunity not found.');
    const prev = ws.opportunities[idx];
    if (!canModifyOwnedRecord(member, prev.ownerId, 'opportunities:write')) {
      throw new Error('Permission denied: Only deal owner or sales leadership can move this deal.');
    }
    const transition = validateStageTransition(prev.stage, newStage, member.role);
    if (!transition.allowed) throw new Error(transition.reason);

    const now = new Date().toISOString();
    const updated: Opportunity = {
      ...prev,
      stage: newStage,
      probability: getStageProbability(newStage),
      closedAt:
        newStage === 'closed_won' || newStage === 'closed_lost' ? now : undefined,
      updatedAt: now,
    };
    ws.opportunities[idx] = updated;

    ws.activities.unshift({
      id: generateId('act'),
      orgId,
      type: 'opportunity_update',
      subject: `Stage moved: ${prev.stage} -> ${newStage}`,
      body: `Opportunity "${updated.name}" updated to ${newStage} (${updated.probability}% probability).`,
      actorId: member.userId,
      customerId: updated.customerId,
      opportunityId: updated.id,
      occurredAt: now,
      createdAt: now,
    });

    const stageEffects = runAutomationRulesLocally(
      orgId,
      ws.automationRules,
      ws.automationExecutions,
      'opportunity_stage_changed',
      updated.id,
      updated as unknown as Record<string, unknown>,
      member.userId
    );
    this.applyAutomationEffects(ws, stageEffects);

    if (newStage === 'closed_won' && prev.stage !== 'closed_won') {
      const wonEffects = runAutomationRulesLocally(
        orgId,
        ws.automationRules,
        ws.automationExecutions,
        'opportunity_won',
        updated.id,
        updated as unknown as Record<string, unknown>,
        member.userId
      );
      this.applyAutomationEffects(ws, wonEffects);
    }

    ws.auditLogs.unshift({
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      action: 'opportunity.stage_updated',
      resourceType: 'opportunity',
      resourceId: updated.id,
      summary: `Moved "${updated.name}" from ${prev.stage} to ${newStage}.`,
      createdAt: now,
    });

    await this.saveStore(store);
    return updated;
  }

  async deleteOpportunity(orgId: string, oppId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'opportunities:delete');
    const idx = ws.opportunities.findIndex((o) => o.id === oppId);
    if (idx === -1) throw new Error('Opportunity not found.');
    ws.opportunities.splice(idx, 1);
    await this.saveStore(store);
  }

  async upsertTask(
    orgId: string,
    input: Omit<Task, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Task> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'tasks:write');
    const now = new Date().toISOString();
    if (input.id) {
      const idx = ws.tasks.findIndex((t) => t.id === input.id);
      if (idx === -1) throw new Error('Task not found.');
      const updated: Task = {
        ...ws.tasks[idx],
        ...input,
        orgId,
        completedAt: input.status === 'completed' ? ws.tasks[idx].completedAt || now : undefined,
        updatedAt: now,
      };
      ws.tasks[idx] = updated;
      await this.saveStore(store);
      return updated;
    }
    const created: Task = {
      ...input,
      id: generateId('task'),
      orgId,
      createdBy: member.userId,
      completedAt: input.status === 'completed' ? now : undefined,
      createdAt: now,
      updatedAt: now,
    };
    ws.tasks.unshift(created);
    if (created.assigneeId !== member.userId) {
      ws.notifications.unshift({
        id: generateId('notif'),
        orgId,
        recipientId: created.assigneeId,
        category: 'task_assigned',
        title: 'New Task Assigned',
        message: `${member.displayName} assigned "${created.title}" (Due ${created.dueDate}).`,
        entityType: 'task',
        entityId: created.id,
        read: false,
        createdAt: now,
      });
    }
    await this.saveStore(store);
    return created;
  }

  async logActivity(
    orgId: string,
    input: Omit<Activity, 'id' | 'orgId' | 'actorId' | 'createdAt'>,
    actor: OrgMember
  ): Promise<Activity> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'tasks:write');
    const now = new Date().toISOString();
    const created: Activity = {
      ...input,
      id: generateId('act'),
      orgId,
      actorId: member.userId,
      createdAt: now,
    };
    ws.activities.unshift(created);
    if (created.customerId) {
      const cust = ws.customers.find((c) => c.id === created.customerId);
      if (cust) cust.lastInteractionAt = created.occurredAt;
    }
    await this.saveStore(store);
    return created;
  }

  async upsertCalendarEvent(
    orgId: string,
    input: Omit<CalendarEvent, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<CalendarEvent> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'calendar:write');
    const now = new Date().toISOString();
    if (input.id) {
      const idx = ws.calendarEvents.findIndex((e) => e.id === input.id);
      if (idx === -1) throw new Error('Event not found.');
      const updated = { ...ws.calendarEvents[idx], ...input, orgId, updatedAt: now };
      ws.calendarEvents[idx] = updated;
      await this.saveStore(store);
      return updated;
    }
    const created: CalendarEvent = {
      ...input,
      id: generateId('evt'),
      orgId,
      createdAt: now,
      updatedAt: now,
    };
    ws.calendarEvents.unshift(created);
    await this.saveStore(store);
    return created;
  }

  async deleteCalendarEvent(orgId: string, eventId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'calendar:write');
    const idx = ws.calendarEvents.findIndex((e) => e.id === eventId);
    if (idx === -1) throw new Error('Event not found.');
    ws.calendarEvents.splice(idx, 1);
    await this.saveStore(store);
  }

  async upsertCampaign(
    orgId: string,
    input: Omit<Campaign, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Campaign> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'campaigns:write');
    const now = new Date().toISOString();
    if (input.id) {
      const idx = ws.campaigns.findIndex((c) => c.id === input.id);
      if (idx === -1) throw new Error('Campaign not found.');
      const updated = { ...ws.campaigns[idx], ...input, orgId, updatedAt: now };
      ws.campaigns[idx] = updated;
      await this.saveStore(store);
      return updated;
    }
    const created: Campaign = {
      ...input,
      id: generateId('camp'),
      orgId,
      createdAt: now,
      updatedAt: now,
    };
    ws.campaigns.unshift(created);
    await this.saveStore(store);
    return created;
  }

  async upsertSupportTicket(
    orgId: string,
    input: Omit<SupportTicket, 'id' | 'orgId' | 'ticketNumber' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      ticketNumber?: string;
    },
    actor: OrgMember
  ): Promise<SupportTicket> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'support:write');
    const now = new Date().toISOString();
    if (input.id) {
      const idx = ws.supportTickets.findIndex((t) => t.id === input.id);
      if (idx === -1) throw new Error('Support ticket not found.');
      const updated: SupportTicket = { ...ws.supportTickets[idx], ...input, orgId, updatedAt: now };
      ws.supportTickets[idx] = updated;
      await this.saveStore(store);
      return updated;
    }

    const nextNum = 1044 + ws.supportTickets.length;
    const created: SupportTicket = {
      ...input,
      id: generateId('tkt'),
      orgId,
      ticketNumber: input.ticketNumber || `CASE-${nextNum}`,
      createdAt: now,
      updatedAt: now,
    };

    const effects = runAutomationRulesLocally(
      orgId,
      ws.automationRules,
      ws.automationExecutions,
      'ticket_created',
      created.id,
      created as unknown as Record<string, unknown>,
      member.userId
    );
    effects.forEach((eff) => {
      if (eff.assignedOwnerId && !created.assigneeId) {
        created.assigneeId = eff.assignedOwnerId;
      }
    });
    this.applyAutomationEffects(ws, effects);

    ws.supportTickets.unshift(created);
    await this.saveStore(store);
    return created;
  }

  async addTicketComment(
    orgId: string,
    ticketId: string,
    body: string,
    isInternal: boolean,
    actor: OrgMember
  ): Promise<SupportComment> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'support:write');
    const ticket = ws.supportTickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Support ticket not found.');
    const now = new Date().toISOString();
    const comment: SupportComment = {
      id: generateId('cmt'),
      orgId,
      ticketId,
      authorId: member.userId,
      body,
      isInternal,
      createdAt: now,
    };
    ws.supportComments.push(comment);
    ticket.updatedAt = now;
    await this.saveStore(store);
    return comment;
  }

  async markNotificationRead(orgId: string, notificationId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    const notif = ws.notifications.find(
      (n) => n.id === notificationId && n.recipientId === member.userId
    );
    if (notif) {
      notif.read = true;
      await this.saveStore(store);
    }
  }

  async markAllNotificationsRead(orgId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    ws.notifications.forEach((n) => {
      if (n.recipientId === member.userId) n.read = true;
    });
    await this.saveStore(store);
  }

  async upsertAutomationRule(
    orgId: string,
    input: Omit<AutomationRule, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
    actor: OrgMember
  ): Promise<AutomationRule> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'automation:manage');
    const now = new Date().toISOString();
    if (input.id) {
      const idx = ws.automationRules.findIndex((r) => r.id === input.id);
      if (idx === -1) throw new Error('Rule not found.');
      const updated: AutomationRule = { ...ws.automationRules[idx], ...input, orgId, updatedAt: now };
      ws.automationRules[idx] = updated;
      await this.saveStore(store);
      return updated;
    }
    const created: AutomationRule = {
      ...input,
      id: generateId('auto'),
      orgId,
      createdBy: member.userId,
      createdAt: now,
      updatedAt: now,
    };
    ws.automationRules.unshift(created);
    await this.saveStore(store);
    return created;
  }

  async deleteAutomationRule(orgId: string, ruleId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'automation:manage');
    const idx = ws.automationRules.findIndex((r) => r.id === ruleId);
    if (idx === -1) throw new Error('Rule not found.');
    ws.automationRules.splice(idx, 1);
    await this.saveStore(store);
  }

  async uploadFile(
    orgId: string,
    params: { entityType: CrmFile['entityType']; entityId: string; file: File },
    actor: OrgMember
  ): Promise<CrmFile> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    const maxBytes = 10 * 1024 * 1024;
    if (params.file.size <= 0 || params.file.size > maxBytes) {
      throw new Error('File must be between 1 byte and 10 MB.');
    }
    const allowedMimes = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain',
      'text/csv',
    ];
    if (!allowedMimes.includes(params.file.type)) {
      throw new Error(`Unsupported file type "${params.file.type || 'unknown'}".`);
    }

    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(params.file);
    });

    const now = new Date().toISOString();
    const record: CrmFile = {
      id: generateId('file'),
      orgId,
      entityType: params.entityType,
      entityId: params.entityId,
      fileName: params.file.name,
      mimeType: params.file.type,
      sizeBytes: params.file.size,
      storagePath: `organizations/${orgId}/attachments/${params.entityType}/${params.entityId}/${params.file.name}`,
      uploadedBy: member.userId,
      demoBlobDataUrl: dataUrl,
      createdAt: now,
    };
    ws.files.unshift(record);
    await this.saveStore(store);
    return record;
  }

  async deleteFile(orgId: string, fileId: string, actor: OrgMember): Promise<void> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    const idx = ws.files.findIndex((f) => f.id === fileId);
    if (idx === -1) throw new Error('File not found.');
    const target = ws.files[idx];
    if (
      member.role !== 'org_admin' &&
      member.role !== 'super_admin' &&
      target.uploadedBy !== member.userId
    ) {
      throw new Error('Permission denied: Only uploader or admin can delete this file.');
    }
    ws.files.splice(idx, 1);
    await this.saveStore(store);
  }

  async upsertProduct(
    orgId: string,
    input: Omit<Product, 'id' | 'orgId'> & { id?: string },
    actor: OrgMember
  ): Promise<Product> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'settings:manage');
    if (input.id) {
      const idx = ws.products.findIndex((p) => p.id === input.id);
      if (idx === -1) throw new Error('Product not found.');
      ws.products[idx] = { ...ws.products[idx], ...input, orgId };
      await this.saveStore(store);
      return ws.products[idx];
    }
    const created: Product = { ...input, id: generateId('prod'), orgId };
    ws.products.push(created);
    await this.saveStore(store);
    return created;
  }

  async upsertCustomField(
    orgId: string,
    input: Omit<CustomFieldDefinition, 'id' | 'orgId'> & { id?: string },
    actor: OrgMember
  ): Promise<CustomFieldDefinition> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    assertPermission(member, 'settings:manage');
    if (input.id) {
      const idx = ws.customFields.findIndex((f) => f.id === input.id);
      if (idx === -1) throw new Error('Custom field not found.');
      ws.customFields[idx] = { ...ws.customFields[idx], ...input, orgId };
      await this.saveStore(store);
      return ws.customFields[idx];
    }
    const created: CustomFieldDefinition = { ...input, id: generateId('cf'), orgId };
    ws.customFields.push(created);
    await this.saveStore(store);
    return created;
  }

  async recordAudit(
    orgId: string,
    entry: Omit<AuditLog, 'id' | 'orgId' | 'actorId' | 'actorEmail' | 'createdAt'>,
    actor: OrgMember
  ): Promise<AuditLog> {
    const { store, ws, member } = await this.getAuthorizedWorkspace(orgId, actor.userId);
    const log: AuditLog = {
      ...entry,
      id: generateId('aud'),
      orgId,
      actorId: member.userId,
      actorEmail: member.email,
      createdAt: new Date().toISOString(),
    };
    ws.auditLogs.unshift(log);
    await this.saveStore(store);
    return log;
  }

  private applyAutomationEffects(
    ws: WorkspaceDataset,
    effects: ReturnType<typeof runAutomationRulesLocally>
  ) {
    const now = new Date().toISOString();
    for (const eff of effects) {
      ws.automationExecutions.unshift(eff.execution);
      if (eff.taskToCreate) {
        ws.tasks.unshift(eff.taskToCreate);
      }
      if (eff.notificationToCreate) {
        const n: Notification = {
          id: generateId('notif'),
          orgId: ws.organization.id,
          recipientId: eff.notificationToCreate.recipientId,
          category: 'automation',
          title: eff.notificationToCreate.title,
          message: eff.notificationToCreate.message,
          entityType: eff.notificationToCreate.entityType,
          entityId: eff.notificationToCreate.entityId,
          read: false,
          createdAt: now,
        };
        ws.notifications.unshift(n);
      }
    }
  }
}
