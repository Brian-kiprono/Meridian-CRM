export type DataMode = 'demo' | 'firebase';

export type ThemePreference = 'light' | 'dark' | 'system';

export type Role =
  | 'super_admin'
  | 'org_admin'
  | 'sales_manager'
  | 'sales_rep'
  | 'marketing_manager'
  | 'support_agent';

export type MemberStatus = 'active' | 'suspended';

export type CustomerType = 'enterprise' | 'mid_market' | 'smb' | 'partner';
export type CustomerStatus = 'active' | 'onboarding' | 'at_risk' | 'churned' | 'archived';

export type ContactStatus = 'active' | 'inactive' | 'archived';

export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'engaged'
  | 'qualified'
  | 'unqualified'
  | 'converted'
  | 'archived';

export type OpportunityStage =
  | 'prospecting'
  | 'qualification'
  | 'needs_analysis'
  | 'proposal'
  | 'negotiation'
  | 'closed_won'
  | 'closed_lost';

export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'cancelled';

export type ActivityType =
  | 'call'
  | 'meeting'
  | 'email'
  | 'note'
  | 'follow_up'
  | 'status_change'
  | 'opportunity_update'
  | 'file';

export type CampaignType =
  | 'email'
  | 'social'
  | 'advertising'
  | 'events'
  | 'referral'
  | 'content'
  | 'other';

export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed';

export type TicketPriority = 'low' | 'normal' | 'high' | 'critical';
export type TicketStatus = 'new' | 'open' | 'pending' | 'resolved' | 'closed';

export type AutomationTrigger =
  | 'lead_created'
  | 'lead_qualified'
  | 'opportunity_stage_changed'
  | 'opportunity_won'
  | 'task_overdue'
  | 'ticket_created';

export type AutomationActionType =
  | 'assign_owner'
  | 'create_opportunity'
  | 'create_task'
  | 'send_notification';

export type FileEntityType = 'customer' | 'contact' | 'lead' | 'opportunity' | 'ticket' | 'activity';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  timezone: string;
  theme: ThemePreference;
  activeOrgId?: string;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  id: string;
  name: string;
  industry: string;
  website: string;
  address: string;
  timezone: string;
  currency: string;
  dateFormat: string;
  numberFormat: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrgMember {
  userId: string;
  orgId: string;
  email: string;
  displayName: string;
  title?: string;
  role: Role;
  status: MemberStatus;
  managerId?: string;
  joinedAt: string;
  updatedAt: string;
}

export interface Invitation {
  id: string;
  orgId: string;
  email: string;
  role: Exclude<Role, 'super_admin'>;
  tokenHash: string;
  invitedBy: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  orgId: string;
  name: string;
  industry: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  country: string;
  ownerId: string;
  customerType: CustomerType;
  status: CustomerStatus;
  source: string;
  annualRevenue: number;
  notes: string;
  customFields?: Record<string, string>;
  lastInteractionAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Contact {
  id: string;
  orgId: string;
  customerId?: string;
  firstName: string;
  lastName: string;
  email: string;
  normalizedEmail: string;
  phone: string;
  jobTitle: string;
  department: string;
  ownerId: string;
  leadSource: string;
  status: ContactStatus;
  location: string;
  notes: string;
  lastContactedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  orgId: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  jobTitle: string;
  source: string;
  status: LeadStatus;
  score: number;
  ownerId: string;
  campaignId?: string;
  estimatedValue: number;
  industry: string;
  notes: string;
  convertedCustomerId?: string;
  convertedContactId?: string;
  convertedOpportunityId?: string;
  lastActivityAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PipelineStageConfig {
  id: OpportunityStage;
  label: string;
  defaultProbability: number;
  order: number;
}

export interface Pipeline {
  id: string;
  orgId: string;
  name: string;
  isDefault: boolean;
  stageIds: OpportunityStage[];
  createdAt: string;
  updatedAt: string;
}

export interface Opportunity {
  id: string;
  orgId: string;
  pipelineId: string;
  customerId: string;
  contactId?: string;
  name: string;
  stage: OpportunityStage;
  value: number;
  probability: number;
  expectedCloseDate: string;
  ownerId: string;
  productCategory?: string;
  lossReason?: string;
  notes: string;
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  orgId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  assigneeId: string;
  createdBy: string;
  customerId?: string;
  contactId?: string;
  opportunityId?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: string;
  orgId: string;
  type: ActivityType;
  subject: string;
  body: string;
  actorId: string;
  customerId?: string;
  contactId?: string;
  leadId?: string;
  opportunityId?: string;
  occurredAt: string;
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  orgId: string;
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  timezone: string;
  assigneeId: string;
  customerId?: string;
  opportunityId?: string;
  reminderMinutes: number;
  location: string;
  createdAt: string;
  updatedAt: string;
}

export interface Campaign {
  id: string;
  orgId: string;
  name: string;
  type: CampaignType;
  status: CampaignStatus;
  startDate: string;
  endDate: string;
  targetAudience: string;
  budget: number;
  expectedRevenue: number;
  actualRevenue: number;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicket {
  id: string;
  orgId: string;
  ticketNumber: string;
  subject: string;
  description: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  customerId?: string;
  contactId?: string;
  assigneeId?: string;
  resolution?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportComment {
  id: string;
  orgId: string;
  ticketId: string;
  authorId: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface Notification {
  id: string;
  orgId: string;
  recipientId: string;
  category: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  read: boolean;
  createdAt: string;
}

export interface AutomationRule {
  id: string;
  orgId: string;
  name: string;
  trigger: AutomationTrigger;
  conditionField?: string;
  conditionOperator?: 'equals' | 'contains' | 'gt';
  conditionValue?: string;
  actionType: AutomationActionType;
  actionConfig: string;
  enabled: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationExecution {
  id: string;
  orgId: string;
  ruleId: string;
  idempotencyKey: string;
  status: 'success' | 'skipped' | 'error';
  summary: string;
  errorMessage?: string;
  executedAt: string;
}

export interface CrmFile {
  id: string;
  orgId: string;
  entityType: FileEntityType;
  entityId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  uploadedBy: string;
  demoBlobDataUrl?: string;
  createdAt: string;
}

export interface Product {
  id: string;
  orgId: string;
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  billingCycle: 'one_time' | 'monthly' | 'annual';
  active: boolean;
}

export interface CustomFieldDefinition {
  id: string;
  orgId: string;
  entityType: 'customer' | 'lead' | 'opportunity';
  key: string;
  label: string;
  fieldType: 'text' | 'number' | 'select';
  options?: string[];
  required: boolean;
}

export interface AuditLog {
  id: string;
  orgId: string;
  actorId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  createdAt: string;
}

export interface WorkspaceDataset {
  organization: Organization;
  members: OrgMember[];
  invitations: Invitation[];
  customers: Customer[];
  contacts: Contact[];
  leads: Lead[];
  pipelines: Pipeline[];
  opportunities: Opportunity[];
  tasks: Task[];
  activities: Activity[];
  calendarEvents: CalendarEvent[];
  campaigns: Campaign[];
  supportTickets: SupportTicket[];
  supportComments: SupportComment[];
  notifications: Notification[];
  automationRules: AutomationRule[];
  automationExecutions: AutomationExecution[];
  files: CrmFile[];
  products: Product[];
  customFields: CustomFieldDefinition[];
  auditLogs: AuditLog[];
}
