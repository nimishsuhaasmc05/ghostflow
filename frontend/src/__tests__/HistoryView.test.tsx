import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { HistoryView } from '../HistoryView';
import type { ScanComparisonResult, ScanHistorySummary } from '../types';

const mockHistoryList: ScanHistorySummary[] = [
  {
    scan_id: 'scan_20261027_120000_deadbeef',
    timestamp: '2026-10-27T12:00:00Z',
    project_path: '/projects/api-service',
    frontend_calls: 4,
    backend_routes: 4,
    findings_count: 3,
    high_count: 1,
    medium_count: 2,
    low_count: 0,
    schema_version: 1,
  },
  {
    scan_id: 'scan_20261027_100000_feedface',
    timestamp: '2026-10-27T10:00:00Z',
    project_path: '/projects/clean-service',
    frontend_calls: 2,
    backend_routes: 2,
    findings_count: 0,
    high_count: 0,
    medium_count: 0,
    low_count: 0,
    schema_version: 1,
  },
];

describe('HistoryView Component', () => {
  it('renders history list with date, project, scan id, and severity summaries', () => {
    render(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
      />
    );

    expect(screen.getByText('Scan History & Archives')).toBeInTheDocument();
    expect(screen.getByText('/projects/api-service')).toBeInTheDocument();
    expect(screen.getByText('/projects/clean-service')).toBeInTheDocument();
    expect(screen.getByText('scan_20261027_120000_deadbeef')).toBeInTheDocument();
    expect(screen.getByText('3 defects')).toBeInTheDocument();
    expect(screen.getByText('1 HIGH')).toBeInTheDocument();
    expect(screen.getByText('2 MEDIUM')).toBeInTheDocument();
    expect(screen.getByText('Clean contract')).toBeInTheDocument();
  });

  it('filters history entries by project path or scan ID', () => {
    render(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
      />
    );

    const filterInput = screen.getByLabelText('Filter scan history');
    fireEvent.change(filterInput, { target: { value: 'clean-service' } });

    expect(screen.queryByText('/projects/api-service')).not.toBeInTheDocument();
    expect(screen.getByText('/projects/clean-service')).toBeInTheDocument();

    fireEvent.change(filterInput, { target: { value: 'nonexistent-query' } });
    expect(screen.getByText('No matching scan records')).toBeInTheDocument();
  });

  it('triggers onOpenScan when clicking Open archive', () => {
    const onOpenScan = vi.fn();
    render(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={onOpenScan}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
      />
    );

    const openBtn = screen.getByLabelText('Open scan scan_20261027_120000_deadbeef');
    fireEvent.click(openBtn);

    expect(onOpenScan).toHaveBeenCalledWith('scan_20261027_120000_deadbeef');
  });

  it('supports deletion flow with confirmation and cancel', () => {
    const onDeleteScan = vi.fn();
    const setDeleteConfirmId = vi.fn();

    const { rerender } = render(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={onDeleteScan}
        deleteConfirmId={null}
        setDeleteConfirmId={setDeleteConfirmId}
        onRunDemo={vi.fn()}
      />
    );

    // Click delete icon triggers confirmation state
    const deleteBtn = screen.getByLabelText('Delete scan scan_20261027_120000_deadbeef');
    fireEvent.click(deleteBtn);
    expect(setDeleteConfirmId).toHaveBeenCalledWith('scan_20261027_120000_deadbeef');

    // Rerender in confirmation state
    rerender(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={onDeleteScan}
        deleteConfirmId="scan_20261027_120000_deadbeef"
        setDeleteConfirmId={setDeleteConfirmId}
        onRunDemo={vi.fn()}
      />
    );

    expect(screen.getByText('Delete?')).toBeInTheDocument();
    const cancelBtn = screen.getByLabelText('Cancel delete');
    fireEvent.click(cancelBtn);
    expect(setDeleteConfirmId).toHaveBeenCalledWith(null);

    // Confirm deletion
    const confirmBtn = screen.getByLabelText('Confirm delete');
    fireEvent.click(confirmBtn);
    expect(onDeleteScan).toHaveBeenCalledWith('scan_20261027_120000_deadbeef');
  });

  it('displays loading state properly', () => {
    render(
      <HistoryView
        historyList={[]}
        loading={true}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
      />
    );

    expect(screen.getByTestId('history-loading')).toBeInTheDocument();
    expect(screen.getByText('Loading scan history...')).toBeInTheDocument();
  });

  it('displays empty state when history list is empty', () => {
    const onRunDemo = vi.fn();
    render(
      <HistoryView
        historyList={[]}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={onRunDemo}
      />
    );

    expect(screen.getByTestId('history-empty')).toBeInTheDocument();
    expect(screen.getByText('No scan history recorded yet')).toBeInTheDocument();

    const demoBtn = screen.getByRole('button', { name: /Run demo scan to start/i });
    fireEvent.click(demoBtn);
    expect(onRunDemo).toHaveBeenCalled();
  });

  it('displays error message and supports retry', () => {
    const onRefresh = vi.fn();
    render(
      <HistoryView
        historyList={[]}
        loading={false}
        error="Database locked"
        onRefresh={onRefresh}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
      />
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Database locked/)).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /Try again/i });
    fireEvent.click(retryBtn);
    expect(onRefresh).toHaveBeenCalled();
  });

  // Comparison Workflow Tests
  const mockComparison: ScanComparisonResult = {
    older_scan_id: 'scan_20261027_100000_feedface',
    older_timestamp: '2026-10-27T10:00:00Z',
    older_project_path: '/projects/old-version',
    newer_scan_id: 'scan_20261027_120000_deadbeef',
    newer_timestamp: '2026-10-27T12:00:00Z',
    newer_project_path: '/projects/new-version',
    different_projects: true,
    older_findings_count: 2,
    newer_findings_count: 2,
    resolved_count: 1,
    still_existing_count: 1,
    new_count: 1,
    older_severity: { high: 1, medium: 1, low: 0 },
    newer_severity: { high: 2, medium: 0, low: 0 },
    resolved_findings: [
      {
        id: 'f_resolved',
        rule_id: 'API002',
        title: 'Resolved method mismatch',
        severity: 'medium',
        confidence: 0.9,
        message: 'Method mismatch was fixed in newer scan',
        recommendation: 'Good job',
        evidence: [
          { role: 'frontend', file: 'src/api.ts', line: 12, source: 'fetch("/users")' }
        ]
      }
    ],
    still_existing_findings: [
      {
        id: 'f_persisting',
        rule_id: 'API001',
        title: 'Persisting missing route',
        severity: 'high',
        confidence: 0.95,
        message: 'Still missing backend route',
        recommendation: 'Add @app.get("/items")',
        evidence: [
          { role: 'frontend', file: 'src/items.ts', line: 5, source: 'fetch("/items")' }
        ]
      }
    ],
    new_findings: [
      {
        id: 'f_new_bug',
        rule_id: 'API005',
        title: 'New request field missing',
        severity: 'high',
        confidence: 0.92,
        message: 'Missing username field in request payload',
        recommendation: 'Provide username in payload',
        evidence: [
          { role: 'backend', file: 'main.py', line: 40, source: 'class User(BaseModel): username: str' }
        ]
      }
    ],
    identity_changes: [
      {
        old_id: 'f_old_slot',
        new_id: 'f_persisting',
        rule_id: 'API001',
        reason: 'Shifted from f_old_slot due to route rename',
        details: {}
      }
    ]
  };

  it('selects baseline and target scans and executes comparison', async () => {
    const onCompareScans = vi.fn().mockResolvedValue(mockComparison);

    render(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
        onCompareScans={onCompareScans}
      />
    );

    // Verify comparison selector bar is rendered
    expect(screen.getByTestId('comparison-selector-bar')).toBeInTheDocument();
    const baselineSelect = screen.getByLabelText('Select baseline scan');
    const targetSelect = screen.getByLabelText('Select target scan');

    fireEvent.change(baselineSelect, { target: { value: 'scan_20261027_100000_feedface' } });
    fireEvent.change(targetSelect, { target: { value: 'scan_20261027_120000_deadbeef' } });

    const compareBtn = screen.getByRole('button', { name: /Compare selected scans/i });
    fireEvent.click(compareBtn);

    await waitFor(() => {
      expect(onCompareScans).toHaveBeenCalledWith(
        'scan_20261027_100000_feedface',
        'scan_20261027_120000_deadbeef'
      );
    });

    // Comparison view rendered
    await waitFor(() => {
      expect(screen.getByTestId('comparison-view')).toBeInTheDocument();
      expect(screen.getByText('Historical Scan Comparison')).toBeInTheDocument();
    });
  });

  it('displays overview, metric cards, cross-project notice, and severity deltas', async () => {
    const onCompareScans = vi.fn().mockResolvedValue(mockComparison);

    render(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
        onCompareScans={onCompareScans}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Compare selected scans/i }));

    await waitFor(() => {
      expect(screen.getByTestId('comparison-view')).toBeInTheDocument();
    });

    // Cross-project banner
    expect(screen.getByTestId('cross-project-banner')).toBeInTheDocument();
    expect(screen.getByText(/Comparing scans from different project roots/i)).toBeInTheDocument();

    // Baseline & target cards
    expect(screen.getByTestId('compare-baseline-card')).toBeInTheDocument();
    expect(screen.getByTestId('compare-target-card')).toBeInTheDocument();

    // Metrics
    expect(screen.getByText('RESOLVED DEFECTS')).toBeInTheDocument();
    expect(screen.getByText('STILL EXISTING')).toBeInTheDocument();
    expect(screen.getByText('NEW DEFECTS')).toBeInTheDocument();
    expect(screen.getByText('NET CHANGE')).toBeInTheDocument();

    // Severity deltas
    expect(screen.getByTestId('severity-deltas')).toBeInTheDocument();
    expect(screen.getByText(/1 → 2/)).toBeInTheDocument(); // High severity changed from 1 to 2
  });

  it('filters finding groups and inspects finding details', async () => {
    const onCompareScans = vi.fn().mockResolvedValue(mockComparison);

    render(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
        onCompareScans={onCompareScans}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Compare selected scans/i }));

    await waitFor(() => {
      expect(screen.getByTestId('comparison-findings-list')).toBeInTheDocument();
    });

    // All Changes tab has all 3 findings
    expect(screen.getByText('Resolved method mismatch')).toBeInTheDocument();
    expect(screen.getByText('Persisting missing route')).toBeInTheDocument();
    expect(screen.getByText('New request field missing')).toBeInTheDocument();

    // Check identity shift note
    expect(screen.getByTestId('identity-change-note')).toBeInTheDocument();
    expect(screen.getByText(/Shifted from f_old_slot/)).toBeInTheDocument();

    // Expand details for f_resolved
    const detailsBtn = screen.getByLabelText('Inspect details for f_resolved');
    fireEvent.click(detailsBtn);

    expect(screen.getByText('Recommendation')).toBeInTheDocument();
    expect(screen.getByText('Good job')).toBeInTheDocument();
    expect(screen.getByText('src/api.ts:12')).toBeInTheDocument();

    // Switch to Resolved tab
    const resolvedTab = screen.getByRole('tab', { name: /Resolved/i });
    fireEvent.click(resolvedTab);

    expect(screen.getByText('Resolved method mismatch')).toBeInTheDocument();
    expect(screen.queryByText('New request field missing')).not.toBeInTheDocument();

    // Switch to New tab
    const newTab = screen.getByRole('tab', { name: /New/i });
    fireEvent.click(newTab);

    expect(screen.getByText('New request field missing')).toBeInTheDocument();
    expect(screen.queryByText('Resolved method mismatch')).not.toBeInTheDocument();

    // Back button returns to history list
    const backBtn = screen.getByRole('button', { name: /Back to history list/i });
    fireEvent.click(backBtn);

    expect(screen.queryByTestId('comparison-view')).not.toBeInTheDocument();
    expect(screen.getByText('Scan History & Archives')).toBeInTheDocument();
  });

  it('handles comparison error and retry', async () => {
    const onCompareScans = vi.fn().mockRejectedValueOnce(new Error('Comparison service timeout'));

    render(
      <HistoryView
        historyList={mockHistoryList}
        loading={false}
        error=""
        onRefresh={vi.fn()}
        onOpenScan={vi.fn()}
        onDeleteScan={vi.fn()}
        deleteConfirmId={null}
        setDeleteConfirmId={vi.fn()}
        onRunDemo={vi.fn()}
        onCompareScans={onCompareScans}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Compare selected scans/i }));

    await waitFor(() => {
      expect(screen.getByTestId('comparison-error')).toBeInTheDocument();
      expect(screen.getByText(/Comparison service timeout/)).toBeInTheDocument();
    });

    // Retry comparison
    onCompareScans.mockResolvedValueOnce(mockComparison);
    const retryBtn = screen.getByRole('button', { name: /Retry/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByTestId('comparison-view')).toBeInTheDocument();
    });
  });
});

