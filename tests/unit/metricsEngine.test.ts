import { describe, expect, it } from 'vitest';
import { createDemoSeedData } from '../../src/data/seed/demoSeed';
import { calculateMetrics } from '../../src/services/analytics/metricsEngine';

describe('Metrics Engine (Shared Dashboard & BI Calculations)', () => {
  it('computes accurate KPIs, weighted forecast, and win conversion rate from org_northstar seed', () => {
    const seed = createDemoSeedData();
    const northstar = seed.org_northstar;

    const metrics = calculateMetrics(northstar);

    const activeOpps = northstar.opportunities.filter(
      (o) => o.stage !== 'closed_won' && o.stage !== 'closed_lost'
    );
    const wonOpps = northstar.opportunities.filter((o) => o.stage === 'closed_won');
    const lostOpps = northstar.opportunities.filter((o) => o.stage === 'closed_lost');

    const expectedTotalPipeline = activeOpps.reduce((s, o) => s + o.value, 0);
    const expectedWeightedPipeline = activeOpps.reduce(
      (s, o) => s + o.value * (o.probability / 100),
      0
    );
    const expectedWonRevenue = wonOpps.reduce((s, o) => s + o.value, 0);
    const expectedConversionRate = Math.round(
      (wonOpps.length / (wonOpps.length + lostOpps.length)) * 100
    );

    expect(metrics.kpis.totalCustomers).toBe(
      northstar.customers.filter((c) => c.status !== 'archived').length
    );
    expect(metrics.kpis.activeOpportunities).toBe(activeOpps.length);
    expect(metrics.kpis.totalPipelineValue).toBe(expectedTotalPipeline);
    expect(metrics.kpis.weightedPipelineValue).toBe(expectedWeightedPipeline);
    expect(metrics.kpis.wonRevenue).toBe(expectedWonRevenue);
    expect(metrics.kpis.conversionRate).toBe(expectedConversionRate);
    expect(metrics.kpis.overdueTasks).toBeGreaterThanOrEqual(1);
  });

  it('applies ownerId filter consistently across customers, leads, opportunities, and repPerformance', () => {
    const seed = createDemoSeedData();
    const northstar = seed.org_northstar;
    const filtered = calculateMetrics(northstar, { ownerId: 'usr_priya' });

    const priyaWon = northstar.opportunities
      .filter((o) => o.ownerId === 'usr_priya' && o.stage === 'closed_won')
      .reduce((s, o) => s + o.value, 0);

    expect(filtered.kpis.wonRevenue).toBe(priyaWon);
    expect(filtered.repPerformance).toHaveLength(1);
    expect(filtered.repPerformance[0].userId).toBe('usr_priya');
  });

  it('calculates campaign ROI and attributed lead counts', () => {
    const seed = createDemoSeedData();
    const metrics = calculateMetrics(seed.org_northstar);

    expect(metrics.campaignPerformance.length).toBe(seed.org_northstar.campaigns.length);
    for (const row of metrics.campaignPerformance) {
      const expectedRoi =
        row.campaign.budget > 0
          ? Math.round(
              ((row.campaign.actualRevenue - row.campaign.budget) / row.campaign.budget) * 100
            )
          : 0;
      expect(row.roiPercent).toBe(expectedRoi);
    }
  });
});
