import type {
  Activity,
  AuditLog,
  AutomationExecution,
  AutomationRule,
  AutomationTrigger,
  CalendarEvent,
  Campaign,
  Contact,
  CrmFile,
  Customer,
  CustomFieldDefinition,
  Invitation,
  Lead,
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
import { generateId, normalizeEmail } from '../../lib/utils/formatters';
import { DEFAULT_PIPELINE_STAGES } from '../../data/seed/demoSeed';

export interface ICrmRepository {
  getMode(): 'demo' | 'firebase';
  listUserOrganizations(userId: string, email: string): Promise<Organization[]>;
  loadWorkspace(orgId: string, actorUserId: string): Promise<WorkspaceDataset>;
  createOrganization(
    input: { name: string; industry: string; timezone: string; currency: string },
    actor: { uid: string; email: string; displayName: string }
  ): Promise<Organization>;
  updateOrganization(orgId: string, patch: Partial<Organization>, actor: OrgMember): Promise<Organization>;

  // Members & Invitations
  inviteMember(
    orgId: string,
    input: { email: string; role: Exclude<Role, 'super_admin'> },
    actor: OrgMember
  ): Promise<{ invitation: Invitation; rawToken: string }>;
  revokeInvitation(orgId: string, inviteId: string, actor: OrgMember): Promise<void>;
  updateMemberRole(
    orgId: string,
    targetUserId: string,
    role: Role,
    actor: OrgMember
  ): Promise<OrgMember>;
  toggleMemberStatus(
    orgId: string,
    targetUserId: string,
    status: 'active' | 'suspended',
    actor: OrgMember
  ): Promise<OrgMember>;
  removeMember(orgId: string, targetUserId: string, actor: OrgMember): Promise<void>;

  // Customers
  upsertCustomer(
    orgId: string,
    customer: Omit<Customer, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Customer>;
  deleteCustomer(orgId: string, customerId: string, actor: OrgMember): Promise<void>;

  // Contacts
  upsertContact(
    orgId: string,
    contact: Omit<Contact, 'id' | 'orgId' | 'normalizedEmail' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
    actor: OrgMember
  ): Promise<Contact>;
  mergeContacts(
    orgId: string,
    primaryContactId: string,
    duplicateContactId: string,
    actor: OrgMember
  ): Promise<Contact>;
  deleteContact(orgId: string, contactId: string, actor: OrgMember): Promise<void>;

  // Leads
  upsertLead(
    orgId: string,
    lead: Omit<Lead, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Lead>;
  convertLead(
    orgId: string,
    leadId: string,
    options: { opportunityName: string; opportunityValue: number; pipelineId: string },
    actor: OrgMember
  ): Promise<{ customer: Customer; contact: Contact; opportunity: Opportunity; lead: Lead }>;
  deleteLead(orgId: string, leadId: string, actor: OrgMember): Promise<void>;

  // Pipelines & Opportunities
  upsertPipeline(
    orgId: string,
    pipeline: Omit<Pipeline, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Pipeline>;
  upsertOpportunity(
    orgId: string,
    opp: Omit<Opportunity, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Opportunity>;
  moveOpportunityStage(
    orgId: string,
    oppId: string,
    newStage: OpportunityStage,
    actor: OrgMember
  ): Promise<Opportunity>;
  deleteOpportunity(orgId: string, oppId: string, actor: OrgMember): Promise<void>;

  // Tasks, Activities, Calendar
  upsertTask(
    orgId: string,
    task: Omit<Task, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Task>;
  logActivity(
    orgId: string,
    activity: Omit<Activity, 'id' | 'orgId' | 'actorId' | 'createdAt'>,
    actor: OrgMember
  ): Promise<Activity>;
  upsertCalendarEvent(
    orgId: string,
    event: Omit<CalendarEvent, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<CalendarEvent>;
  deleteCalendarEvent(orgId: string, eventId: string, actor: OrgMember): Promise<void>;

  // Campaigns
  upsertCampaign(
    orgId: string,
    campaign: Omit<Campaign, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Campaign>;

  // Support Tickets & Comments
  upsertSupportTicket(
    orgId: string,
    ticket: Omit<SupportTicket, 'id' | 'orgId' | 'ticketNumber' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      ticketNumber?: string;
    },
    actor: OrgMember
  ): Promise<SupportTicket>;
  addTicketComment(
    orgId: string,
    ticketId: string,
    body: string,
    isInternal: boolean,
    actor: OrgMember
  ): Promise<SupportComment>;

  // Notifications
  markNotificationRead(orgId: string, notificationId: string, actor: OrgMember): Promise<void>;
  markAllNotificationsRead(orgId: string, actor: OrgMember): Promise<void>;

  // Automation
  upsertAutomationRule(
    orgId: string,
    rule: Omit<AutomationRule, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
    actor: OrgMember
  ): Promise<AutomationRule>;
  deleteAutomationRule(orgId: string, ruleId: string, actor: OrgMember): Promise<void>;

  // Files
  uploadFile(
    orgId: string,
    params: {
      entityType: CrmFile['entityType'];
      entityId: string;
      file: File;
    },
    actor: OrgMember
  ): Promise<CrmFile>;
  deleteFile(orgId: string, fileId: string, actor: OrgMember): Promise<void>;

  // Products & Custom Fields
  upsertProduct(
    orgId: string,
    product: Omit<Product, 'id' | 'orgId'> & { id?: string },
    actor: OrgMember
  ): Promise<Product>;
  upsertCustomField(
    orgId: string,
    field: Omit<CustomFieldDefinition, 'id' | 'orgId'> & { id?: string },
    actor: OrgMember
  ): Promise<CustomFieldDefinition>;

  // Audit
  recordAudit(
    orgId: string,
    entry: Omit<AuditLog, 'id' | 'orgId' | 'actorId' | 'actorEmail' | 'createdAt'>,
    actor: OrgMember
  ): Promise<AuditLog>;

  // Demo helpers
  resetDemoData?: () => Promise<void>;
}

export function findDuplicateContacts(contacts: Contact[]): { email: string; items: Contact[] }[] {
  const byEmail = new Map<string, Contact[]>();
  for (const contact of contacts) {
    if (contact.status === 'archived') continue;
    const key = normalizeEmail(contact.email);
    const list = byEmail.get(key) ?? [];
    list.push(contact);
    byEmail.set(key, list);
  }
  return Array.from(byEmail.entries())
    .filter(([, items]) => items.length > 1)
    .map(([email, items]) => ({ email, items }));
}

export function getStageProbability(stage: OpportunityStage): number {
  const found = DEFAULT_PIPELINE_STAGES.find((s) => s.id === stage);
  return found ? found.defaultProbability : 25;
}

export function validateStageTransition(
  currentStage: OpportunityStage,
  nextStage: OpportunityStage,
  actorRole: Role
): { allowed: boolean; reason?: string } {
  const isTerminal = currentStage === 'closed_won' || currentStage === 'closed_lost';
  if (isTerminal && actorRole !== 'org_admin' && actorRole !== 'super_admin' && actorRole !== 'sales_manager') {
    return {
      allowed: false,
      reason: 'Closed deals are locked. A Sales Manager or Organization Admin is required to reopen.',
    };
  }
  return { allowed: true };
}

export function evaluateAutomationCondition(
  rule: AutomationRule,
  payload: Record<string, unknown>
): boolean {
  if (!rule.enabled) return false;
  if (!rule.conditionField || !rule.conditionOperator || rule.conditionValue === undefined) {
    return true;
  }
  const actual = payload[rule.conditionField];
  if (actual === undefined || actual === null) return false;

  if (rule.conditionOperator === 'equals') {
    return String(actual).toLowerCase() === rule.conditionValue.toLowerCase();
  }
  if (rule.conditionOperator === 'contains') {
    return String(actual).toLowerCase().includes(rule.conditionValue.toLowerCase());
  }
  if (rule.conditionOperator === 'gt') {
    return Number(actual) > Number(rule.conditionValue);
  }
  return false;
}

export interface AutomationEffect {
  execution: AutomationExecution;
  taskToCreate?: Task;
  notificationToCreate?: {
    recipientId: string;
    title: string;
    message: string;
    entityType: string;
    entityId: string;
  };
  assignedOwnerId?: string;
}

export function runAutomationRulesLocally(
  orgId: string,
  rules: AutomationRule[],
  existingExecutions: AutomationExecution[],
  trigger: AutomationTrigger,
  entityId: string,
  payload: Record<string, unknown>,
  fallbackOwnerId: string
): AutomationEffect[] {
  const effects: AutomationEffect[] = [];
  const matchingRules = rules.filter((r) => r.enabled && r.trigger === trigger);
  const now = new Date().toISOString();

  for (const rule of matchingRules) {
    const idempotencyKey = `${rule.id}:${trigger}:${entityId}`;
    if (existingExecutions.some((e) => e.idempotencyKey === idempotencyKey)) {
      continue;
    }

    if (!evaluateAutomationCondition(rule, payload)) {
      continue;
    }

    if (rule.actionType === 'assign_owner') {
      const targetUser = rule.actionConfig.trim() || fallbackOwnerId;
      effects.push({
        assignedOwnerId: targetUser,
        execution: {
          id: generateId('exec'),
          orgId,
          ruleId: rule.id,
          idempotencyKey,
          status: 'success',
          summary: `Rule "${rule.name}" assigned record ${entityId} to ${targetUser}.`,
          executedAt: now,
        },
        notificationToCreate: {
          recipientId: targetUser,
          title: `Automated Assignment: ${rule.name}`,
          message: `You were assigned a new record (${entityId}) by workflow automation.`,
          entityType: trigger.includes('ticket') ? 'ticket' : 'lead',
          entityId,
        },
      });
    } else if (rule.actionType === 'create_task') {
      const due = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      const assignee = String(payload.ownerId || fallbackOwnerId);
      const task: Task = {
        id: generateId('task'),
        orgId,
        title: rule.actionConfig || `Follow-up for ${entityId}`,
        description: `Automatically created by rule "${rule.name}".`,
        priority: 'high',
        status: 'not_started',
        dueDate: due,
        assigneeId: assignee,
        createdBy: fallbackOwnerId,
        opportunityId: trigger.startsWith('opportunity') ? entityId : undefined,
        createdAt: now,
        updatedAt: now,
      };
      effects.push({
        taskToCreate: task,
        execution: {
          id: generateId('exec'),
          orgId,
          ruleId: rule.id,
          idempotencyKey,
          status: 'success',
          summary: `Rule "${rule.name}" created follow-up task "${task.title}".`,
          executedAt: now,
        },
      });
    } else if (rule.actionType === 'send_notification') {
      const recipientId = rule.actionConfig.trim() || fallbackOwnerId;
      effects.push({
        notificationToCreate: {
          recipientId,
          title: `Workflow Alert: ${rule.name}`,
          message: `Triggered on ${trigger.replace(/_/g, ' ')} for ${String(payload.name || entityId)}.`,
          entityType: trigger.startsWith('opportunity') ? 'opportunity' : 'lead',
          entityId,
        },
        execution: {
          id: generateId('exec'),
          orgId,
          ruleId: rule.id,
          idempotencyKey,
          status: 'success',
          summary: `Rule "${rule.name}" dispatched notification to ${recipientId}.`,
          executedAt: now,
        },
      });
    }
  }

  return effects;
}
