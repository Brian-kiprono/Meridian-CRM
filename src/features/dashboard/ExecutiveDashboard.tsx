import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, RefreshCw } from 'lucide-react';
import { useCrmStore } from '../../stores/crmStore';
import { calculateMetrics } from '../../services/analytics/metricsEngine';
import { formatCurrency, formatNumber } from '../../lib/utils/formatters';
import { buildCsvString, downloadCsv } from '../../lib/utils/csv';
import { hasPermission } from '../../lib/security/rbac';
import { Button, Panel, inputClassName } from '../../components/ui/Primitives';

const CHART_COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#6366F1', '#64748B'];

export function ExecutiveDashboard() {
  const { workspace, currentMember, refreshWorkspace, openOpportunityDetail, setActiveSection } =
    useCrmStore();

  const [rangePreset, setRangePreset] = useState<'all' | '30d' | '90d' | 'custom'>('all');
  const [customStart, setCustomStart] = useState('2026-01-01');
  const [customEnd, setCustomEnd] = useState('2026-12-31');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [pipelineFilter, setPipelineFilter] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const dateBounds = useMemo(() => {
    if (rangePreset === 'all') return {};
    if (rangePreset === 'custom') return { startDate: customStart, endDate: customEnd };
    const days = rangePreset === '30d' ? 30 : 90;
    const start = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const end = new Date().toISOString().slice(0, 10);
    return { startDate: start, endDate: end };
  }, [rangePreset, customStart, customEnd]);

  const metrics = useMemo(() => {
    if (!workspace) return null;
    return calculateMetrics(workspace, {
      ...dateBounds,
      ownerId: ownerFilter || undefined,
      pipelineId: pipelineFilter || undefined,
    });
  }, [workspace, dateBounds, ownerFilter, pipelineFilter]);

  if (!workspace || !metrics) return null;

  const currency = workspace.organization.currency;
  const canExport = hasPermission(currentMember?.role, 'reports:export');

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshWorkspace();
    setRefreshing(false);
  };

  const handleExportSummary = () => {
    const csv = buildCsvString(
      metrics.repPerformance.map((r) => ({
        representative: r.name,
        role: r.role,
        leadsHandled: r.leadsHandled,
        opportunitiesCreated: r.opportunitiesCreated,
        dealsWon: r.dealsWon,
        revenueGenerated: r.revenueGenerated,
        tasksCompleted: r.tasksCompleted,
        conversionRatePct: r.conversionRate,
      })),
      [
        { key: 'representative', header: 'Representative' },
        { key: 'role', header: 'Role' },
        { key: 'leadsHandled', header: 'Leads Handled' },
        { key: 'opportunitiesCreated', header: 'Opportunities Created' },
        { key: 'dealsWon', header: 'Deals Won' },
        { key: 'revenueGenerated', header: `Won Revenue (${currency})` },
        { key: 'tasksCompleted', header: 'Tasks Completed' },
        { key: 'conversionRatePct', header: 'Win Rate (%)' },
      ]
    );
    downloadCsv(`${workspace.organization.id}_executive_summary.csv`, csv);
  };

  const kpiCards = [
    {
      label: 'Won Revenue',
      value: formatCurrency(metrics.kpis.wonRevenue, currency),
      sub: `${metrics.kpis.conversionRate}% win conversion`,
    },
    {
      label: 'Open Pipeline Value',
      value: formatCurrency(metrics.kpis.totalPipelineValue, currency),
      sub: `${formatCurrency(metrics.kpis.weightedPipelineValue, currency)} weighted`,
    },
    {
      label: 'Active Opportunities',
      value: formatNumber(metrics.kpis.activeOpportunities),
      sub: `${metrics.kpis.lostOpportunities} closed lost`,
    },
    {
      label: 'Qualified Leads',
      value: `${metrics.kpis.qualifiedLeads} / ${metrics.kpis.totalLeads}`,
      sub: `${metrics.kpis.totalCustomers} customers · ${metrics.kpis.totalContacts} contacts`,
    },
    {
      label: 'Tasks & Activities',
      value: formatNumber(metrics.kpis.outstandingTasks),
      sub:
        metrics.kpis.overdueTasks > 0
          ? `${metrics.kpis.overdueTasks} overdue tasks`
          : `${metrics.kpis.upcomingActivities} upcoming items`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Interactive Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Executive Revenue Overview
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live workspace calculations for {workspace.organization.name} ·{' '}
            {workspace.organization.timezone}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(['all', '90d', '30d', 'custom'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setRangePreset(preset)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  rangePreset === preset
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {preset === 'all' ? 'All Time' : preset === 'custom' ? 'Custom' : preset.toUpperCase()}
              </button>
            ))}
          </div>

          {rangePreset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          )}

          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            aria-label="Filter by team member"
            className={`${inputClassName} !w-auto !py-1.5 !text-xs`}
          >
            <option value="">All Team Members</option>
            {workspace.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.displayName}
              </option>
            ))}
          </select>

          <select
            value={pipelineFilter}
            onChange={(e) => setPipelineFilter(e.target.value)}
            aria-label="Filter by pipeline"
            className={`${inputClassName} !w-auto !py-1.5 !text-xs`}
          >
            <option value="">All Pipelines</option>
            {workspace.pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <Button size="sm" variant="secondary" onClick={() => void handleRefresh()}>
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {canExport && (
            <Button size="sm" variant="secondary" onClick={handleExportSummary}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {kpiCards.map((card) => (
          <Panel key={card.label} className="p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {card.label}
            </div>
            <div className="text-2xl font-semibold text-slate-900 dark:text-white mt-1.5 tabular-nums font-mono">
              {card.value}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {card.sub}
            </div>
          </Panel>
        ))}
      </div>

      {/* Charts Row 1: Revenue Trend + Pipeline Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel className="lg:col-span-7 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Revenue & Pipeline Velocity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Won revenue vs. newly created pipeline value over time
              </p>
            </div>
          </div>
          <div className="h-72">
            {metrics.monthlyTrends.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No deal records in the selected filter range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics.monthlyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(value: unknown) => formatCurrency(Number(value), currency)}
                  />
                  <Area
                    type="monotone"
                    dataKey="pipelineCreated"
                    name="Pipeline Created"
                    stroke="#0EA5E9"
                    fill="#0EA5E9"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="wonRevenue"
                    name="Won Revenue"
                    stroke="#2563EB"
                    fill="#2563EB"
                    fillOpacity={0.2}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>

        <Panel className="lg:col-span-5 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Pipeline Stage Distribution
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Deal volume and weighted forecast by stage
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('pipeline')}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Open Kanban
            </button>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.pipelineDistribution.filter((d) => d.count > 0 || d.value > 0)}
                layout="vertical"
                margin={{ left: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                />
                <YAxis type="category" dataKey="label" tick={{ fontSize: 11 }} width={100} />
                <Tooltip
                  formatter={(value: unknown) => formatCurrency(Number(value), currency)}
                />
                <Bar dataKey="value" name="Gross Value" fill="#2563EB" radius={[0, 4, 4, 0]} />
                <Bar
                  dataKey="weightedValue"
                  name="Weighted Value"
                  fill="#10B981"
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Charts Row 2: Product Mix, Lead Acquisition, Rep Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel className="lg:col-span-4 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Pipeline & Revenue by Product
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Active & won opportunities grouped by category
          </p>
          <div className="h-56">
            {metrics.revenueByProduct.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No product deal data yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={metrics.revenueByProduct}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {metrics.revenueByProduct.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown) => formatCurrency(Number(value), currency)}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="space-y-1.5 mt-2">
            {metrics.revenueByProduct.slice(0, 4).map((p, idx) => (
              <div key={p.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                  />
                  <span className="truncate">{p.name}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrency(p.value, currency)}
                </span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="lg:col-span-8 p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Representative Performance & Top Active Deals
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Calculated from workspace leads, deals, and completed tasks
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 text-left font-medium">Representative</th>
                  <th className="py-2 text-right font-medium">Leads</th>
                  <th className="py-2 text-right font-medium">Deals</th>
                  <th className="py-2 text-right font-medium">Won</th>
                  <th className="py-2 text-right font-medium">Win Rate</th>
                  <th className="py-2 text-right font-medium">Won Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {metrics.repPerformance.map((rep) => (
                  <tr key={rep.userId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {rep.name}
                    </td>
                    <td className="py-2.5 text-right tabular-nums font-mono">{rep.leadsHandled}</td>
                    <td className="py-2.5 text-right tabular-nums font-mono">
                      {rep.opportunitiesCreated}
                    </td>
                    <td className="py-2.5 text-right tabular-nums font-mono">{rep.dealsWon}</td>
                    <td className="py-2.5 text-right tabular-nums font-mono">
                      {rep.conversionRate}%
                    </td>
                    <td className="py-2.5 text-right tabular-nums font-mono font-semibold">
                      {formatCurrency(rep.revenueGenerated, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Upcoming closing opportunities */}
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Priority Open Opportunities
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {workspace.opportunities
                .filter((o) => o.stage !== 'closed_won' && o.stage !== 'closed_lost')
                .slice(0, 4)
                .map((opp) => (
                  <button
                    key={opp.id}
                    type="button"
                    onClick={() => openOpportunityDetail(opp.id)}
                    className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {opp.name}
                      </span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                        {formatCurrency(opp.value, currency)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                      {opp.stage.replace('_', ' ')} · {opp.probability}% · Target {opp.expectedCloseDate}
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
