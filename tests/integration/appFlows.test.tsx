import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import App from '../../src/App';
import { useCrmStore } from '../../src/stores/crmStore';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
  ResizeObserverStub;

describe('Meridian CRM End-to-End Workspace Flows (RTL)', () => {
  beforeEach(async () => {
    window.sessionStorage.clear();
    await useCrmStore.getState().resetDemoWorkspace();
  });

  it('boots into Northstar Cloud Systems Demo Mode and renders Executive Overview KPIs', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText('Executive Overview').length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('Meridian CRM').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Northstar Cloud Systems').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Won Revenue').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Open Pipeline Value').length).toBeGreaterThan(0);
  });

  it('filters sidebar modules when switching demo persona to Support Agent', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText('Team & Roles').length).toBeGreaterThan(0);
    });

    await act(async () => {
      await useCrmStore.getState().switchDemoPersona('usr_omar');
    });

    await waitFor(() => {
      expect(screen.queryByText('Automation')).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('Support Cases').length).toBeGreaterThan(0);
  });

  it('isolates data when switching tenant workspace to Helios Biotech Group', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText('Northstar Cloud Systems').length).toBeGreaterThan(0);
    });

    await act(async () => {
      await useCrmStore.getState().switchOrganization('org_helios');
    });

    await waitFor(() => {
      expect(screen.getAllByText('Helios Biotech Group').length).toBeGreaterThan(0);
    });
  });
});
