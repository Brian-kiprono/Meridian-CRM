import type {
  Campaign,
  Customer,
  Lead,
  Opportunity,
  OrgMember,
  SupportTicket,
  Task,
  WorkspaceDataset,
} from '../../types/crm';
import { isOverdue } from '../../lib/utils/formatters';

export interface DashboardMetricsFilter {
  startDate?: string;
  endDate?: string;
  ownerId?: string;
  pipelineId?: string;
}

export interface KpiSummary {
  totalCustomers: number;
  totalContacts: number;
  totalLeads: number;
  qualifiedLeads: number;
  activeOpportunities: number;
  totalPipelineValue: number;
  weightedPipelineValue: number;
  wonRevenue: number;
  lostOpportunities: number;
  conversionRate: number;
  outstandingTasks: number;
  overdueTasks: number;
  upcomingActivities: number;
}

export interface StageDistributionItem {
  stage: string;
  label: string;
  count: number;
  value: number;
  weightedValue: number;
}

export interface MonthlyRevenuePoint {
  month: string;
  wonRevenue: number;
  pipelineCreated: number;
  leadsAcquired: number;
}

export interface RepPerformanceRow {
  userId: string;
  name: string;
  role: string;
  leadsHandled: number;
  opportunitiesCreated: number;
  dealsWon: number;
  revenueGenerated: number;
  tasksCompleted: number;
  conversionRate: number;
}

export interface CategoryMetric {
  name: string;
  value: number;
  count: number;
}

const STAGE_LABELS: Record<string, string> = {
  prospecting: 'Prospecting',
  qualification: 'Qualification',
  needs_analysis: 'Needs Analysis',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  closed_won: 'Closed Won',
  closed_lost: 'Closed Lost',
};

function withinDateRange(iso: string, startDate?: string, endDate?: string): boolean {
  const day = iso.slice(0, 10);
  if (startDate && day < startDate) return false;
  if (endDate && day > endDate) return false;
  return true;
}

export function calculateMetrics(
  dataset: WorkspaceDataset,
  filter: DashboardMetricsFilter = {}
): {
  kpis: KpiSummary;
  pipelineDistribution: StageDistributionItem[];
  monthlyTrends: MonthlyRevenuePoint[];
  repPerformance: RepPerformanceRow[];
  revenueByProduct: CategoryMetric[];
  acquisitionSources: CategoryMetric[];
  campaignPerformance: {
    campaign: Campaign;
    attributedLeads: number;
    qualifiedLeads: number;
    roiPercent: number;
  }[];
  supportMetrics: {
    total: number;
    openOrPending: number;
    resolvedOrClosed: number;
    criticalCount: number;
    byStatus: CategoryMetric[];
  };
} {
  const { startDate, endDate, ownerId, pipelineId } = filter;

  const customers = dataset.customers.filter(
    (c: Customer) =>
      c.status !== 'archived' &&
      (!ownerId || c.ownerId === ownerId) &&
      withinDateRange(c.createdAt, startDate, endDate)
  );

  const contacts = dataset.contacts.filter(
    (c) =>
      c.status !== 'archived' &&
      (!ownerId || c.ownerId === ownerId) &&
      withinDateRange(c.createdAt, startDate, endDate)
  );

  const leads = dataset.leads.filter(
    (l: Lead) =>
      l.status !== 'archived' &&
      (!ownerId || l.ownerId === ownerId) &&
      withinDateRange(l.createdAt, startDate, endDate)
  );

  const opportunities = dataset.opportunities.filter(
    (o: Opportunity) =>
      (!ownerId || o.ownerId === ownerId) &&
      (!pipelineId || o.pipelineId === pipelineId) &&
      withinDateRange(o.createdAt, startDate, endDate)
  );

  const tasks = dataset.tasks.filter(
    (t: Task) => (!ownerId || t.assigneeId === ownerId) && withinDateRange(t.createdAt, startDate, endDate)
  );

  const upcomingEvents = dataset.calendarEvents.filter(
    (e) =>
      (!ownerId || e.assigneeId === ownerId) &&
      new Date(e.startAt).getTime() >= Date.now() - 86400000
  );

  const activeOpps = opportunities.filter(
    (o) => o.stage !== 'closed_won' && o.stage !== 'closed_lost'
  );
  const wonOpps = opportunities.filter((o) => o.stage === 'closed_won');
  const lostOpps = opportunities.filter((o) => o.stage === 'closed_lost');

  const totalPipelineValue = activeOpps.reduce((sum, o) => sum + o.value, 0);
  const weightedPipelineValue = activeOpps.reduce(
    (sum, o) => sum + o.value * (o.probability / 100),
    0
  );
  const wonRevenue = wonOpps.reduce((sum, o) => sum + o.value, 0);

  const decidedCount = wonOpps.length + lostOpps.length;
  const conversionRate = decidedCount > 0 ? Math.round((wonOpps.length / decidedCount) * 100) : 0;

  const qualifiedLeads = leads.filter(
    (l) => l.status === 'qualified' || l.status === 'converted'
  ).length;

  const outstandingTasks = tasks.filter(
    (t) => t.status === 'not_started' || t.status === 'in_progress'
  ).length;
  const overdueTasks = tasks.filter((t) => isOverdue(t.dueDate, t.status)).length;

  const kpis: KpiSummary = {
    totalCustomers: customers.length,
    totalContacts: contacts.length,
    totalLeads: leads.length,
    qualifiedLeads,
    activeOpportunities: activeOpps.length,
    totalPipelineValue,
    weightedPipelineValue,
    wonRevenue,
    lostOpportunities: lostOpps.length,
    conversionRate,
    outstandingTasks,
    overdueTasks,
    upcomingActivities: upcomingEvents.length + outstandingTasks,
  };

  // Stage distribution
  const stageOrder = [
    'prospecting',
    'qualification',
    'needs_analysis',
    'proposal',
    'negotiation',
    'closed_won',
    'closed_lost',
  ];
  const pipelineDistribution: StageDistributionItem[] = stageOrder.map((stage) => {
    const items = opportunities.filter((o) => o.stage === stage);
    const val = items.reduce((s, o) => s + o.value, 0);
    const wVal = items.reduce((s, o) => s + o.value * (o.probability / 100), 0);
    return {
      stage,
      label: STAGE_LABELS[stage] ?? stage,
      count: items.length,
      value: val,
      weightedValue: Math.round(wVal),
    };
  });

  // Monthly trend buckets derived strictly from record timestamps
  const monthBuckets = new Map<string, MonthlyRevenuePoint>();
  const ensureMonth = (iso: string): MonthlyRevenuePoint => {
    const d = new Date(iso);
    const key = Number.isNaN(d.getTime())
      ? '2026-12'
      : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!monthBuckets.has(key)) {
      const label = Number.isNaN(d.getTime())
        ? key
        : d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
      monthBuckets.set(key, { month: label, wonRevenue: 0, pipelineCreated: 0, leadsAcquired: 0 });
    }
    return monthBuckets.get(key)!;
  };

  opportunities.forEach((opp) => {
    const createdBucket = ensureMonth(opp.createdAt);
    createdBucket.pipelineCreated += opp.value;
    if (opp.stage === 'closed_won') {
      const wonBucket = ensureMonth(opp.closedAt || opp.updatedAt);
      wonBucket.wonRevenue += opp.value;
    }
  });
  leads.forEach((lead) => {
    const b = ensureMonth(lead.createdAt);
    b.leadsAcquired += 1;
  });

  const monthlyTrends = Array.from(monthBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, val]) => val);

  // Rep performance derived from real members + opportunities/leads/tasks
  const repPerformance: RepPerformanceRow[] = dataset.members
    .filter((m: OrgMember) => !ownerId || m.userId === ownerId)
    .map((m) => {
      const repLeads = dataset.leads.filter((l) => l.ownerId === m.userId);
      const repOpps = dataset.opportunities.filter((o) => o.ownerId === m.userId);
      const repWon = repOpps.filter((o) => o.stage === 'closed_won');
      const repClosed = repOpps.filter(
        (o) => o.stage === 'closed_won' || o.stage === 'closed_lost'
      );
      const repTasksDone = dataset.tasks.filter(
        (t) => t.assigneeId === m.userId && t.status === 'completed'
      );
      return {
        userId: m.userId,
        name: m.displayName,
        role: m.role,
        leadsHandled: repLeads.length,
        opportunitiesCreated: repOpps.length,
        dealsWon: repWon.length,
        revenueGenerated: repWon.reduce((s, o) => s + o.value, 0),
        tasksCompleted: repTasksDone.length,
        conversionRate:
          repClosed.length > 0 ? Math.round((repWon.length / repClosed.length) * 100) : 0,
      };
    })
    .sort((a, b) => b.revenueGenerated - a.revenueGenerated);

  // Revenue by Product Category
  const productMap = new Map<string, CategoryMetric>();
  opportunities
    .filter((o) => o.stage !== 'closed_lost')
    .forEach((o) => {
      const cat = o.productCategory || 'Uncategorized';
      const cur = productMap.get(cat) ?? { name: cat, value: 0, count: 0 };
      cur.value += o.value;
      cur.count += 1;
      productMap.set(cat, cur);
    });
  const revenueByProduct = Array.from(productMap.values()).sort((a, b) => b.value - a.value);

  // Customer acquisition sources
  const sourceMap = new Map<string, CategoryMetric>();
  customers.forEach((c) => {
    const src = c.source || 'Direct';
    const cur = sourceMap.get(src) ?? { name: src, value: 0, count: 0 };
    cur.count += 1;
    cur.value += c.annualRevenue;
    sourceMap.set(src, cur);
  });
  const acquisitionSources = Array.from(sourceMap.values()).sort((a, b) => b.count - a.count);

  // Campaign performance
  const campaignPerformance = dataset.campaigns.map((camp) => {
    const attributed = dataset.leads.filter((l) => l.campaignId === camp.id);
    const qualified = attributed.filter(
      (l) => l.status === 'qualified' || l.status === 'converted'
    );
    const roiPercent =
      camp.budget > 0 ? Math.round(((camp.actualRevenue - camp.budget) / camp.budget) * 100) : 0;
    return {
      campaign: camp,
      attributedLeads: attributed.length,
      qualifiedLeads: qualified.length,
      roiPercent,
    };
  });

  // Support metrics
  const tickets: SupportTicket[] = dataset.supportTickets.filter((t) =>
    withinDateRange(t.createdAt, startDate, endDate)
  );
  const ticketStatusMap = new Map<string, CategoryMetric>();
  tickets.forEach((t) => {
    const cur = ticketStatusMap.get(t.status) ?? { name: t.status, value: 0, count: 0 };
    cur.count += 1;
    cur.value += 1;
    ticketStatusMap.set(t.status, cur);
  });

  return {
    kpis,
    pipelineDistribution,
    monthlyTrends,
    repPerformance,
    revenueByProduct,
    acquisitionSources,
    campaignPerformance,
    supportMetrics: {
      total: tickets.length,
      openOrPending: tickets.filter((t) => t.status === 'new' || t.status === 'open' || t.status === 'pending').length,
      resolvedOrClosed: tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length,
      criticalCount: tickets.filter((t) => t.priority === 'critical' || t.priority === 'high').length,
      byStatus: Array.from(ticketStatusMap.values()),
    },
  };
}
