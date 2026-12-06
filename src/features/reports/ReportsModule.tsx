import { useMemo, useState } from 'react';
import {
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
import { Download, Printer } from 'lucide-react';
import { useCrmStore } from '../../stores/crmStore';
import { calculateMetrics } from '../../services/analytics/metricsEngine';
import { hasPermission } from '../../lib/security/rbac';
import { formatCurrency, formatNumber } from '../../lib/utils/formatters';
import { buildCsvString, downloadCsv } from '../../lib/utils/csv';
import { Button, Panel, StatusTag, inputClassName } from '../../components/ui/Primitives';

type ReportTab =
  | 'sales_performance'
  | 'lead_conversion'
  | 'pipeline_forecast'
  | 'revenue_product'
  | 'acquisition_sources'
  | 'campaign_roi'
  | 'support_sla'
  | 'rep_leaderboard';

const COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#6366F1', '#64748B'];

export function ReportsModule() {
  const { workspace, currentMember } = useCrmStore();
  const [activeReport, setActiveReport] = useState<ReportTab>('sales_performance');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');

  const metrics = useMemo(() => {
    if (!workspace) return null;
    return calculateMetrics(workspace, {
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      ownerId: ownerFilter || undefined,
    });
  }, [workspace, startDate, endDate, ownerFilter]);

  if (!workspace || !currentMember || !metrics) return null;

  const canExport = hasPermission(currentMember.role, 'reports:export');
  const currency = workspace.organization.currency;

  const leadStageCounts = useMemo(() => {
    const statuses = ['new', 'contacted', 'engaged', 'qualified', 'unqualified', 'converted'];
    return statuses.map((status) => {
      const items = workspace.leads.filter((l) => l.status === status);
      return {
        status,
        count: items.length,
        estimatedValue: items.reduce((s, l) => s + l.estimatedValue, 0),
      };
    });
  }, [workspace.leads]);

  const handleExportActiveReport = () => {
    if (activeReport === 'rep_leaderboard' || activeReport === 'sales_performance') {
      const csv = buildCsvString(
        metrics.repPerformance.map((r) => ({
          name: r.name,
          role: r.role,
          leadsHandled: r.leadsHandled,
          opportunitiesCreated: r.opportunitiesCreated,
          dealsWon: r.dealsWon,
          revenueGenerated: r.revenueGenerated,
          tasksCompleted: r.tasksCompleted,
          winRate: r.conversionRate,
        })),
        [
          { key: 'name', header: 'Representative' },
          { key: 'role', header: 'Role' },
          { key: 'leadsHandled', header: 'Leads Handled' },
          { key: 'opportunitiesCreated', header: 'Opportunities' },
          { key: 'dealsWon', header: 'Deals Won' },
          { key: 'revenueGenerated', header: `Won Revenue (${currency})` },
          { key: 'tasksCompleted', header: 'Tasks Completed' },
          { key: 'winRate', header: 'Win Rate (%)' },
        ]
      );
      downloadCsv(`${workspace.organization.id}_${activeReport}.csv`, csv);
      return;
    }

    if (activeReport === 'pipeline_forecast') {
      const csv = buildCsvString(
        metrics.pipelineDistribution.map((p) => ({
          stage: p.label,
          deals: p.count,
          unweighted: p.value,
          weighted: p.weightedValue,
        })),
        [
          { key: 'stage', header: 'Pipeline Stage' },
          { key: 'deals', header: 'Deal Count' },
          { key: 'unweighted', header: `Unweighted (${currency})` },
          { key: 'weighted', header: `Weighted Forecast (${currency})` },
        ]
      );
      downloadCsv(`${workspace.organization.id}_pipeline_forecast.csv`, csv);
      return;
    }

    if (activeReport === 'campaign_roi') {
      const csv = buildCsvString(
        metrics.campaignPerformance.map((cp) => ({
          name: cp.campaign.name,
          type: cp.campaign.type,
          status: cp.campaign.status,
          budget: cp.campaign.budget,
          actualRevenue: cp.campaign.actualRevenue,
          attributedLeads: cp.attributedLeads,
          qualifiedLeads: cp.qualifiedLeads,
          roiPercent: cp.roiPercent,
        })),
        [
          { key: 'name', header: 'Campaign' },
          { key: 'type', header: 'Channel' },
          { key: 'status', header: 'Status' },
          { key: 'budget', header: `Budget (${currency})` },
          { key: 'actualRevenue', header: `Actual Revenue (${currency})` },
          { key: 'attributedLeads', header: 'Attributed Leads' },
          { key: 'qualifiedLeads', header: 'Qualified Leads' },
          { key: 'roiPercent', header: 'ROI (%)' },
        ]
      );
      downloadCsv(`${workspace.organization.id}_campaign_roi.csv`, csv);
      return;
    }

    const csv = buildCsvString(
      metrics.revenueByProduct.map((p) => ({
        category: p.name,
        deals: p.count,
        value: p.value,
      })),
      [
        { key: 'category', header: 'Category' },
        { key: 'deals', header: 'Count' },
        { key: 'value', header: `Value (${currency})` },
      ]
    );
    downloadCsv(`${workspace.organization.id}_${activeReport}.csv`, csv);
  };

  const tabs: { id: ReportTab; label: string }[] = [
    { id: 'sales_performance', label: 'Sales Performance' },
    { id: 'pipeline_forecast', label: 'Pipeline Forecast' },
    { id: 'lead_conversion', label: 'Lead Funnel' },
    { id: 'revenue_product', label: 'Revenue by Product' },
    { id: 'acquisition_sources', label: 'Acquisition Sources' },
    { id: 'campaign_roi', label: 'Campaign Performance' },
    { id: 'support_sla', label: 'Support & SLA' },
    { id: 'rep_leaderboard', label: 'Rep Leaderboard' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Business Intelligence & Reports
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live organizational metrics calculated directly from Firestore / IndexedDB records
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </Button>
          {canExport && (
            <Button size="sm" onClick={handleExportActiveReport}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          )}
        </div>
      </div>

      {/* Filters & Report Picker */}
      <Panel className="p-3.5 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveReport(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeReport === tab.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs text-slate-500">Filters:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={`${inputClassName} w-40 py-1.5 text-xs`}
            aria-label="Start date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={`${inputClassName} w-40 py-1.5 text-xs`}
            aria-label="End date"
          />
          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className={`${inputClassName} w-48 py-1.5 text-xs`}
            aria-label="Filter by owner"
          >
            <option value="">All Team Members</option>
            {workspace.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.displayName}
              </option>
            ))}
          </select>
          {(startDate || endDate || ownerFilter) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setOwnerFilter('');
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </Panel>

      {/* Summary KPI Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Panel className="p-4">
          <div className="text-xs text-slate-500">Closed Won Revenue</div>
          <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {formatCurrency(metrics.kpis.wonRevenue, currency)}
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-xs text-slate-500">Weighted Forecast</div>
          <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {formatCurrency(metrics.kpis.weightedPipelineValue, currency)}
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-xs text-slate-500">Win Conversion Rate</div>
          <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {metrics.kpis.conversionRate}%
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-xs text-slate-500">Active / Overdue Tasks</div>
          <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {metrics.kpis.outstandingTasks}{' '}
            <span className="text-xs font-normal text-amber-600 dark:text-amber-400">
              ({metrics.kpis.overdueTasks} overdue)
            </span>
          </div>
        </Panel>
      </div>

      {/* Report Content */}
      {(activeReport === 'sales_performance' || activeReport === 'pipeline_forecast') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel className="p-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
              {activeReport === 'sales_performance'
                ? 'Won Revenue & Pipeline Created by Month'
                : 'Weighted vs Unweighted Forecast by Stage'}
            </h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                {activeReport === 'sales_performance' ? (
                  <BarChart data={metrics.monthlyTrends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="wonRevenue" name="Won Revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="pipelineCreated" name="Pipeline Created" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                ) : (
                  <BarChart data={metrics.pipelineDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Unweighted Value" fill="#64748B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="weightedValue" name="Weighted Forecast" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="p-4 overflow-x-auto">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              Stage Forecast Breakdown
            </h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 font-medium">Stage</th>
                  <th className="py-2 font-medium text-right">Deals</th>
                  <th className="py-2 font-medium text-right">Unweighted</th>
                  <th className="py-2 font-medium text-right">Weighted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {metrics.pipelineDistribution.map((row) => (
                  <tr key={row.stage}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {row.label}
                    </td>
                    <td className="py-2.5 text-right">{row.count}</td>
                    <td className="py-2.5 text-right">{formatCurrency(row.value, currency)}</td>
                    <td className="py-2.5 text-right font-semibold text-blue-600 dark:text-blue-400">
                      {formatCurrency(row.weightedValue, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      {activeReport === 'lead_conversion' && (
        <Panel className="p-4 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Lead Conversion Funnel ({workspace.leads.length} Total Leads)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leadStageCounts}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Leads" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 font-medium">Lead Status</th>
                <th className="py-2 font-medium text-right">Count</th>
                <th className="py-2 font-medium text-right">Estimated Pipeline Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
              {leadStageCounts.map((row) => (
                <tr key={row.status}>
                  <td className="py-2 capitalize font-medium text-slate-900 dark:text-slate-100">
                    {row.status}
                  </td>
                  <td className="py-2 text-right">{row.count}</td>
                  <td className="py-2 text-right">
                    {formatCurrency(row.estimatedValue, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {(activeReport === 'revenue_product' || activeReport === 'acquisition_sources') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel className="p-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
              {activeReport === 'revenue_product'
                ? 'Pipeline & Won Revenue by Product Category'
                : 'Customer Acquisition Sources'}
            </h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={
                      activeReport === 'revenue_product'
                        ? metrics.revenueByProduct
                        : metrics.acquisitionSources
                    }
                    dataKey={activeReport === 'revenue_product' ? 'value' : 'count'}
                    nameKey="name"
                    outerRadius={95}
                    innerRadius={48}
                  >
                    {(activeReport === 'revenue_product'
                      ? metrics.revenueByProduct
                      : metrics.acquisitionSources
                    ).map((entry, idx) => (
                      <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="p-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              Category Breakdown
            </h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 font-medium">Category / Source</th>
                  <th className="py-2 font-medium text-right">Records</th>
                  <th className="py-2 font-medium text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {(activeReport === 'revenue_product'
                  ? metrics.revenueByProduct
                  : metrics.acquisitionSources
                ).map((item) => (
                  <tr key={item.name}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {item.name}
                    </td>
                    <td className="py-2.5 text-right">{item.count}</td>
                    <td className="py-2.5 text-right">{formatCurrency(item.value, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      {activeReport === 'campaign_roi' && (
        <Panel className="p-4 overflow-x-auto">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Marketing Campaign Attribution & ROI
          </h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 font-medium">Campaign</th>
                <th className="py-2 font-medium">Channel</th>
                <th className="py-2 font-medium">Status</th>
                <th className="py-2 font-medium text-right">Budget</th>
                <th className="py-2 font-medium text-right">Actual Revenue</th>
                <th className="py-2 font-medium text-right">Attributed / Qualified</th>
                <th className="py-2 font-medium text-right">ROI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
              {metrics.campaignPerformance.map((cp) => (
                <tr key={cp.campaign.id}>
                  <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                    {cp.campaign.name}
                  </td>
                  <td className="py-2.5 capitalize">{cp.campaign.type}</td>
                  <td className="py-2.5">
                    <StatusTag label={cp.campaign.status} tone="info" />
                  </td>
                  <td className="py-2.5 text-right">{formatCurrency(cp.campaign.budget, currency)}</td>
                  <td className="py-2.5 text-right">
                    {formatCurrency(cp.campaign.actualRevenue, currency)}
                  </td>
                  <td className="py-2.5 text-right">
                    {cp.attributedLeads} / {cp.qualifiedLeads}
                  </td>
                  <td className="py-2.5 text-right font-semibold">{cp.roiPercent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {activeReport === 'support_sla' && (
        <Panel className="p-4 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Support Operations & SLA Overview
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Total Cases</div>
              <div className="text-lg font-semibold tabular-nums mt-0.5">
                {formatNumber(metrics.supportMetrics.total)}
              </div>
            </div>
            <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Open / Pending</div>
              <div className="text-lg font-semibold tabular-nums mt-0.5">
                {formatNumber(metrics.supportMetrics.openOrPending)}
              </div>
            </div>
            <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Resolved / Closed</div>
              <div className="text-lg font-semibold tabular-nums mt-0.5">
                {formatNumber(metrics.supportMetrics.resolvedOrClosed)}
              </div>
            </div>
            <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">High / Critical</div>
              <div className="text-lg font-semibold tabular-nums text-red-600 dark:text-red-400 mt-0.5">
                {formatNumber(metrics.supportMetrics.criticalCount)}
              </div>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.supportMetrics.byStatus}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Tickets" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      )}

      {activeReport === 'rep_leaderboard' && (
        <Panel className="p-4 overflow-x-auto">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Sales Representative Leaderboard
          </h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 font-medium">Member</th>
                <th className="py-2 font-medium">Role</th>
                <th className="py-2 font-medium text-right">Leads</th>
                <th className="py-2 font-medium text-right">Deals</th>
                <th className="py-2 font-medium text-right">Won</th>
                <th className="py-2 font-medium text-right">Won Revenue</th>
                <th className="py-2 font-medium text-right">Tasks Done</th>
                <th className="py-2 font-medium text-right">Win Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
              {metrics.repPerformance.map((rep) => (
                <tr key={rep.userId}>
                  <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                    {rep.name}
                  </td>
                  <td className="py-2.5 capitalize">{rep.role.replace('_', ' ')}</td>
                  <td className="py-2.5 text-right">{rep.leadsHandled}</td>
                  <td className="py-2.5 text-right">{rep.opportunitiesCreated}</td>
                  <td className="py-2.5 text-right">{rep.dealsWon}</td>
                  <td className="py-2.5 text-right font-semibold">
                    {formatCurrency(rep.revenueGenerated, currency)}
                  </td>
                  <td className="py-2.5 text-right">{rep.tasksCompleted}</td>
                  <td className="py-2.5 text-right">{rep.conversionRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
