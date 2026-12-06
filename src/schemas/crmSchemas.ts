import { z } from 'zod';

const safeIdRegex = /^[a-zA-Z0-9_-]+$/;

export function isSafeHttpUrl(val: string): boolean {
  if (!val) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const idSchema = z.string().min(1).max(128).regex(safeIdRegex, 'Invalid identifier format');

export const customerInputSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required').max(160),
  industry: z.string().trim().max(100).default('Software & Cloud'),
  email: z.string().trim().email('Valid email required').max(254).or(z.literal('')).default(''),
  phone: z.string().trim().max(40).default(''),
  website: z
    .string()
    .trim()
    .max(256)
    .refine(isSafeHttpUrl, 'Website must use http:// or https://')
    .default(''),
  address: z.string().trim().max(300).default(''),
  country: z.string().trim().max(80).default('United States'),
  ownerId: idSchema,
  customerType: z.enum(['enterprise', 'mid_market', 'smb', 'partner']).default('enterprise'),
  status: z.enum(['active', 'onboarding', 'at_risk', 'churned', 'archived']).default('active'),
  source: z.string().trim().max(80).default('Direct Sales'),
  annualRevenue: z.coerce.number().min(0, 'Revenue must be non-negative').default(0),
  notes: z.string().max(5000).default(''),
});

export const contactInputSchema = z.object({
  customerId: z.string().max(128).optional(),
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  email: z.string().trim().email('Valid email is required').max(254),
  phone: z.string().trim().max(40).default(''),
  jobTitle: z.string().trim().max(120).default(''),
  department: z.string().trim().max(100).default(''),
  ownerId: idSchema,
  leadSource: z.string().trim().max(80).default('Inbound'),
  status: z.enum(['active', 'inactive', 'archived']).default('active'),
  location: z.string().trim().max(140).default(''),
  notes: z.string().max(5000).default(''),
});

export const leadInputSchema = z.object({
  name: z.string().trim().min(1, 'Lead name is required').max(140),
  company: z.string().trim().min(1, 'Company is required').max(160),
  email: z.string().trim().email('Valid email is required').max(254),
  phone: z.string().trim().max(40).default(''),
  jobTitle: z.string().trim().max(120).default(''),
  source: z.string().trim().min(1).max(80).default('Inbound Web'),
  status: z
    .enum(['new', 'contacted', 'engaged', 'qualified', 'unqualified', 'converted', 'archived'])
    .default('new'),
  score: z.coerce.number().min(0).max(100).default(50),
  ownerId: idSchema,
  campaignId: z.string().max(128).optional(),
  estimatedValue: z.coerce.number().min(0).default(0),
  industry: z.string().trim().max(100).default('Technology'),
  notes: z.string().max(5000).default(''),
});

export const opportunityInputSchema = z.object({
  pipelineId: idSchema,
  customerId: idSchema,
  contactId: z.string().max(128).optional(),
  name: z.string().trim().min(1, 'Opportunity name is required').max(180),
  stage: z.enum([
    'prospecting',
    'qualification',
    'needs_analysis',
    'proposal',
    'negotiation',
    'closed_won',
    'closed_lost',
  ]),
  value: z.coerce.number().min(0, 'Deal value must be non-negative'),
  probability: z.coerce.number().min(0).max(100),
  expectedCloseDate: z.string().min(4).max(40),
  ownerId: idSchema,
  productCategory: z.string().trim().max(100).default('Enterprise Platform'),
  lossReason: z.string().trim().max(300).optional(),
  notes: z.string().max(5000).default(''),
});

export const taskInputSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(200),
  description: z.string().max(3000).default(''),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  status: z.enum(['not_started', 'in_progress', 'completed', 'cancelled']).default('not_started'),
  dueDate: z.string().min(4).max(40),
  assigneeId: idSchema,
  customerId: z.string().max(128).optional(),
  contactId: z.string().max(128).optional(),
  opportunityId: z.string().max(128).optional(),
});

export const activityInputSchema = z.object({
  type: z.enum(['call', 'meeting', 'email', 'note', 'follow_up', 'status_change', 'opportunity_update', 'file']),
  subject: z.string().trim().min(1).max(200),
  body: z.string().max(5000).default(''),
  customerId: z.string().max(128).optional(),
  contactId: z.string().max(128).optional(),
  leadId: z.string().max(128).optional(),
  opportunityId: z.string().max(128).optional(),
  occurredAt: z.string().min(4).max(40),
});

export const calendarEventInputSchema = z.object({
  title: z.string().trim().min(1, 'Event title is required').max(200),
  description: z.string().max(2000).default(''),
  startAt: z.string().min(4).max(40),
  endAt: z.string().min(4).max(40),
  timezone: z.string().min(1).max(80),
  assigneeId: idSchema,
  customerId: z.string().max(128).optional(),
  opportunityId: z.string().max(128).optional(),
  reminderMinutes: z.coerce.number().min(0).max(10080).default(15),
  location: z.string().trim().max(200).default('Video Conference'),
});

export const campaignInputSchema = z.object({
  name: z.string().trim().min(1, 'Campaign name is required').max(160),
  type: z.enum(['email', 'social', 'advertising', 'events', 'referral', 'content', 'other']),
  status: z.enum(['draft', 'active', 'paused', 'completed']),
  startDate: z.string().min(4).max(40),
  endDate: z.string().min(4).max(40),
  targetAudience: z.string().trim().max(300).default(''),
  budget: z.coerce.number().min(0),
  expectedRevenue: z.coerce.number().min(0),
  actualRevenue: z.coerce.number().min(0).default(0),
  ownerId: idSchema,
});

export const supportTicketInputSchema = z.object({
  subject: z.string().trim().min(1, 'Subject is required').max(200),
  description: z.string().max(5000).default(''),
  category: z.string().trim().min(1).max(80),
  priority: z.enum(['low', 'normal', 'high', 'critical']),
  status: z.enum(['new', 'open', 'pending', 'resolved', 'closed']).default('new'),
  customerId: z.string().max(128).optional(),
  contactId: z.string().max(128).optional(),
  assigneeId: z.string().max(128).optional(),
  resolution: z.string().max(3000).optional(),
});

export const automationRuleInputSchema = z.object({
  name: z.string().trim().min(1, 'Rule name is required').max(160),
  trigger: z.enum([
    'lead_created',
    'lead_qualified',
    'opportunity_stage_changed',
    'opportunity_won',
    'task_overdue',
    'ticket_created',
  ]),
  conditionField: z.string().trim().max(80).optional(),
  conditionOperator: z.enum(['equals', 'contains', 'gt']).optional(),
  conditionValue: z.string().trim().max(160).optional(),
  actionType: z.enum(['assign_owner', 'create_opportunity', 'create_task', 'send_notification']),
  actionConfig: z.string().trim().min(1).max(1000),
  enabled: z.boolean().default(true),
});

export const organizationSettingsSchema = z.object({
  name: z.string().trim().min(1).max(140),
  industry: z.string().trim().max(100),
  website: z.string().trim().max(256).refine(isSafeHttpUrl, 'Invalid URL'),
  address: z.string().trim().max(300),
  timezone: z.string().trim().min(1).max(80),
  currency: z.string().trim().min(3).max(10),
  dateFormat: z.string().trim().min(1).max(24),
  numberFormat: z.string().trim().min(1).max(24),
});
