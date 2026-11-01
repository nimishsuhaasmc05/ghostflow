import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Dashboard } from '../App';
import * as api from '../api';
import {
  mockScanReport,
  mockExplanation,
  mockValidProposal,
  mockAmbiguousProposal,
  mockStaleProposal,
  mockApplyResult,
  mockRollbackResult,
} from './mockData';

vi.mock('../api', () => {
  class ApiError extends Error {
    isOffline?: boolean;
    isTimeout?: boolean;
    isCancelled?: boolean;
  }
  return {
    ApiError,
    checkHealth: vi.fn(),
    scanProject: vi.fn(),
    explainFinding: vi.fn(),
    proposePatch: vi.fn(),
    applyPatch: vi.fn(),
    rollbackPatch: vi.fn(),
    listScanHistory: vi.fn(),
    getScanHistory: vi.fn(),
    deleteScanHistory: vi.fn(),
    generateAiAdvisoryProposal: vi.fn(),
    generateDeterministicProposal: vi.fn(),
    getProposal: vi.fn(),
    approveProposal: vi.fn(),
    rejectProposal: vi.fn(),
    applyApprovedProposal: vi.fn(),
    rollbackTransaction: vi.fn(),
  };
});

describe('Dashboard Component Automated Test Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.checkHealth as any).mockResolvedValue({ status: 'ok', service: 'ghostflow-local-scanner' });
    (api.explainFinding as any).mockResolvedValue(mockExplanation);
    (api.proposePatch as any).mockResolvedValue(mockValidProposal);
    (api.listScanHistory as any).mockResolvedValue([]);
  });

  // 1. Dashboard renders successfully
  it('1. renders dashboard successfully with initial getting-started state', () => {
    const onBack = vi.fn();
    render(<Dashboard onBack={onBack} />);

    expect(screen.getByText('ghostflow')).toBeInTheDocument();
    expect(screen.getByText('LOCAL ANALYZER')).toBeInTheDocument();
    expect(screen.getByText('Scan a local project')).toBeInTheDocument();
    expect(screen.getByText('Your next step: run a scan')).toBeInTheDocument();

    const input = screen.getByLabelText('Project path') as HTMLInputElement;
    expect(input.value).toBe('./fixtures/demo-project');

    const brandBtn = screen.getByLabelText('Back to GhostFlow home');
    fireEvent.click(brandBtn);
    expect(onBack).toHaveBeenCalled();
  });

  // 2. Loading, empty, and API-error states behave correctly
  it('2a. displays loading state during scan submission', async () => {
    let resolveScan: (value: any) => void;
    const scanPromise = new Promise((resolve) => {
      resolveScan = resolve;
    });
    (api.scanProject as any).mockReturnValue(scanPromise);

    render(<Dashboard onBack={vi.fn()} />);
    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    expect(screen.getByText(/Scanning…/i)).toBeInTheDocument();
    expect(scanBtn).toBeDisabled();

    resolveScan!(mockScanReport);
    await waitFor(() => {
      expect(screen.queryByText(/Scanning…/i)).not.toBeInTheDocument();
    });
  });

  it('2b. displays understandable error message when scan API fails', async () => {
    (api.scanProject as any).mockRejectedValue(new Error('Project directory does not exist: /invalid/path'));

    render(<Dashboard onBack={vi.fn()} />);
    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(screen.getByText('Project directory does not exist: /invalid/path')).toBeInTheDocument();
    });
  });

  it('2c. displays empty state when scan finds zero contract defects', async () => {
    (api.scanProject as any).mockResolvedValue({
      project_path: './clean-project',
      frontend_calls: 5,
      backend_routes: 5,
      findings: [],
      graph: { nodes: [], edges: [] },
    });

    render(<Dashboard onBack={vi.fn()} />);
    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(screen.getByText('No findings in this view')).toBeInTheDocument();
      expect(screen.getByText('All extracted contracts matched without defects.')).toBeInTheDocument();
    });
  });

  // 3. Scan submission sends the expected project path
  it('3. sends expected project path on custom input submission', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);

    render(<Dashboard onBack={vi.fn()} />);
    const input = screen.getByLabelText('Project path');
    fireEvent.change(input, { target: { value: '/custom/test/project' } });

    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    expect(api.scanProject).toHaveBeenCalledWith('/custom/test/project');
    await waitFor(() => {
      expect(screen.getByText('Scan results')).toBeInTheDocument();
    });
  });

  // 4. Findings display their IDs, descriptions, and severity
  it('4. displays finding IDs, titles, descriptions, confidence, and severity pills', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getAllByText('API003').length).toBeGreaterThan(0);
      expect(screen.getAllByText('API005').length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    expect(screen.getAllByText("Frontend uses '${userId}' but backend expects '{user_id}'.").length).toBeGreaterThan(0);
    expect(screen.getByText('Missing required payload field')).toBeInTheDocument();
    expect(screen.getByText("Frontend payload is missing required field 'total_cents'.")).toBeInTheDocument();

    expect(screen.getByText('95% confidence')).toBeInTheDocument();
    expect(screen.getByText('92% confidence')).toBeInTheDocument();

    // Severity filtering
    const filterTabs = screen.getByRole('tablist', { name: /Filter findings/i });
    const highFilterBtn = within(filterTabs).getByRole('button', { name: /High/i });
    fireEvent.click(highFilterBtn);
    expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    expect(screen.queryByText('Missing required payload field')).not.toBeInTheDocument();

    const mediumFilterBtn = within(filterTabs).getByRole('button', { name: /Medium/i });
    fireEvent.click(mediumFilterBtn);
    expect(screen.getByText('Missing required payload field')).toBeInTheDocument();
    expect(screen.queryByText('95% confidence')).not.toBeInTheDocument();
  });

  // 5. Root-cause graph renders supplied nodes and edges
  it('5. renders root-cause graph components, legend, and mode switching', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getByText('Scan results')).toBeInTheDocument();
    });

    // Graph elements present in split view
    expect(screen.getByTestId('rf__wrapper')).toBeInTheDocument();
    expect(screen.getByText('Frontend Call')).toBeInTheDocument();
    expect(screen.getByText('Backend Route')).toBeInTheDocument();

    // Switch to graph-only mode
    const graphOnlyBtn = screen.getByRole('button', { name: /Graph only/i });
    fireEvent.click(graphOnlyBtn);
    expect(screen.getByTestId('rf__wrapper')).toBeInTheDocument();
    expect(screen.queryByText('Contract findings')).not.toBeInTheDocument();

    // Switch to contracts-only mode
    const contractsOnlyBtn = screen.getByRole('button', { name: /Contracts only/i });
    fireEvent.click(contractsOnlyBtn);
    expect(screen.queryByTestId('rf__wrapper')).not.toBeInTheDocument();
    expect(screen.getByText('Contract findings')).toBeInTheDocument();
  });

  // 6. Selecting a finding shows the correct details
  it('6. selecting a finding shows the correct details, recommendations, and source lines', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    });

    // Click on Finding 2 (API005)
    const finding2Btn = screen.getByText('Missing required payload field');
    fireEvent.click(finding2Btn);

    await waitFor(() => {
      expect(screen.getByText("Include 'total_cents' in frontend payload.")).toBeInTheDocument();
    });

    expect(screen.getByText('OrderCreate')).toBeInTheDocument();
    expect(screen.getByText('total_cents')).toBeInTheDocument();
    expect(screen.getByText('frontend/src/api.ts:45')).toBeInTheDocument();
  });

  // 7. Repair proposals and diffs render correctly
  it('7. renders root-cause explanation, proposed patch, and unified diff preview', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);
    (api.explainFinding as any).mockResolvedValue(mockExplanation);
    (api.proposePatch as any).mockResolvedValue(mockValidProposal);

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    });

    // Open Safe Repair Assistant tab
    const repairTabBtn = screen.getByRole('button', { name: /Safe Repair Assistant/i });
    fireEvent.click(repairTabBtn);

    await waitFor(() => {
      expect(screen.getByText('Root-cause explanation')).toBeInTheDocument();
    });

    expect(screen.getByText(mockExplanation.mismatch_summary)).toBeInTheDocument();
    expect(screen.getByText(mockExplanation.expected_behavior)).toBeInTheDocument();
    expect(screen.getByText(mockExplanation.actual_behavior)).toBeInTheDocument();
    expect(screen.getByText(mockExplanation.why_correction_works)).toBeInTheDocument();

    // Proposed patch preview & diff
    expect(screen.getByText('Proposed patch preview')).toBeInTheDocument();
    expect(screen.getByText('Unified diff (git format)')).toBeInTheDocument();
    expect(screen.getByText((content) => content.includes('+') && content.includes('${user_id}'))).toBeInTheDocument();
    expect(screen.getByText((content) => content.includes('-') && content.includes('${userId}'))).toBeInTheDocument();
    expect(screen.getByText(/Safety guarantee:/i)).toBeInTheDocument();
  });

  // 8. Applying a repair requires explicit approval flow
  it('8. applying a repair requires explicit approval flow and renders verification report', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);
    (api.explainFinding as any).mockResolvedValue(mockExplanation);
    (api.proposePatch as any).mockResolvedValue(mockValidProposal);
    (api.applyPatch as any).mockResolvedValue(mockApplyResult);

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    });

    // Switch to repair panel
    fireEvent.click(screen.getByRole('button', { name: /Safe Repair Assistant/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approve & apply patch/i })).toBeInTheDocument();
    });

    // Verify applyPatch has NOT been called yet (explicit approval requirement)
    expect(api.applyPatch).not.toHaveBeenCalled();

    // Explicit developer approval click
    const applyBtn = screen.getByRole('button', { name: /Approve & apply patch/i });
    fireEvent.click(applyBtn);

    expect(api.applyPatch).toHaveBeenCalledWith(
      './fixtures/demo-project',
      mockValidProposal,
      mockScanReport.findings
    );

    await waitFor(() => {
      expect(screen.getByText('Static scan verification report')).toBeInTheDocument();
    });

    expect(screen.getByText('✓ Applied')).toBeInTheDocument();
    expect(screen.getByText('Resolved: 1')).toBeInTheDocument();
    expect(screen.getByText('Still Existing: 1')).toBeInTheDocument();
    expect(screen.getByText('✓ Resolved finding: f101')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Roll back patch/i })).toBeInTheDocument();
    expect(screen.getByText(/Backup: backup_20261027_001/i)).toBeInTheDocument();
  });

  // 9. Failed or stale repairs display understandable feedback
  it('9a. displays understandable feedback when patch proposal is stale', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);
    (api.explainFinding as any).mockResolvedValue(mockExplanation);
    (api.proposePatch as any).mockResolvedValue(mockStaleProposal);

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Safe Repair Assistant/i }));

    await waitFor(() => {
      expect(screen.getByText(/Stale source file:/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/The file content has changed since this proposal was generated/i)).toBeInTheDocument();
  });

  it('9b. displays architectural guidance when patch is ambiguous', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);
    (api.explainFinding as any).mockResolvedValue(mockExplanation);
    (api.proposePatch as any).mockResolvedValue(mockAmbiguousProposal);

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Safe Repair Assistant/i }));

    await waitFor(() => {
      expect(screen.getByText('Automatic patch withheld (Architectural defect)')).toBeInTheDocument();
    });
    expect(screen.getByText(mockAmbiguousProposal.explanation)).toBeInTheDocument();
  });

  it('9c. displays error feedback and retry button when repair proposal generation fails', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);
    (api.explainFinding as any).mockRejectedValue(new Error('Syntax error in source AST'));

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Safe Repair Assistant/i }));

    await waitFor(() => {
      expect(screen.getByText('Syntax error in source AST')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Retry repair analysis/i })).toBeInTheDocument();
    });
  });

  // 10. Rollback controls behave correctly when a rollback is available
  it('10. rollback button invokes rollbackPatch API and displays rollback completion banner', async () => {
    (api.scanProject as any).mockResolvedValue(mockScanReport);
    (api.explainFinding as any).mockResolvedValue(mockExplanation);
    (api.proposePatch as any).mockResolvedValue(mockValidProposal);
    (api.applyPatch as any).mockResolvedValue(mockApplyResult);
    (api.rollbackPatch as any).mockResolvedValue(mockRollbackResult);

    render(<Dashboard onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Run scan/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Path parameter naming mismatch').length).toBeGreaterThan(0);
    });

    // Apply patch
    fireEvent.click(screen.getByRole('button', { name: /Safe Repair Assistant/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approve & apply patch/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Approve & apply patch/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Roll back patch/i })).toBeInTheDocument();
    });

    // Click rollback
    const rollbackBtn = screen.getByRole('button', { name: /Roll back patch/i });
    fireEvent.click(rollbackBtn);

    expect(api.rollbackPatch).toHaveBeenCalledWith(
      './fixtures/demo-project',
      'backup_20261027_001',
      mockApplyResult.verification!.new_findings
    );

    await waitFor(() => {
      expect(screen.getByText('Rollback completed')).toBeInTheDocument();
    });
    expect(screen.getByText('Restored')).toBeInTheDocument();
    expect(screen.getByText(/Target file restored from local backup/i)).toBeInTheDocument();
  });

  // 15. Navigating to Scan History view from sidebar
  it('15. switches to scan history view when clicking Scan history in sidebar', async () => {
    (api.listScanHistory as any).mockResolvedValue([
      {
        scan_id: 'scan_20261027_150000_1234abcd',
        timestamp: '2026-10-27T15:00:00Z',
        project_path: './fixtures/demo-project',
        frontend_calls: 3,
        backend_routes: 3,
        findings_count: 2,
        high_count: 1,
        medium_count: 1,
        low_count: 0,
        schema_version: 1,
      },
    ]);

    render(<Dashboard onBack={vi.fn()} />);

    const historyNavBtn = screen.getByRole('button', { name: /Scan history/i });
    fireEvent.click(historyNavBtn);

    await waitFor(() => {
      expect(screen.getByText('Scan History & Archives')).toBeInTheDocument();
      expect(screen.getByText('scan_20261027_150000_1234abcd')).toBeInTheDocument();
    });
    expect(api.listScanHistory).toHaveBeenCalled();
  });

  // 16. Opening historical scan shows distinct banner and allows fresh scan
  it('16. opening a historical scan shows the historical archive banner and supports re-scanning', async () => {
    (api.listScanHistory as any).mockResolvedValue([
      {
        scan_id: 'scan_archived_9999',
        timestamp: '2026-10-27T14:30:00Z',
        project_path: './fixtures/archived-project',
        frontend_calls: 3,
        backend_routes: 3,
        findings_count: 1,
        high_count: 1,
        medium_count: 0,
        low_count: 0,
        schema_version: 1,
      },
    ]);

    (api.getScanHistory as any).mockResolvedValue({
      scan_id: 'scan_archived_9999',
      timestamp: '2026-10-27T14:30:00Z',
      project_path: './fixtures/archived-project',
      frontend_calls: 3,
      backend_routes: 3,
      findings_count: 1,
      high_count: 1,
      medium_count: 0,
      low_count: 0,
      schema_version: 1,
      report: {
        project_path: './fixtures/archived-project',
        frontend_calls: 3,
        backend_routes: 3,
        findings: [mockScanReport.findings[0]],
        graph: mockScanReport.graph,
        scan_id: 'scan_archived_9999',
        timestamp: '2026-10-27T14:30:00Z',
      },
    });

    render(<Dashboard onBack={vi.fn()} />);

    // Go to history
    fireEvent.click(screen.getByRole('button', { name: /Scan history/i }));
    await waitFor(() => {
      expect(screen.getByText('scan_archived_9999')).toBeInTheDocument();
    });

    // Click open archive
    const openBtn = screen.getByRole('button', { name: /Open scan/i });
    fireEvent.click(openBtn);

    // Should display historical archive banner
    await waitFor(() => {
      expect(screen.getByTestId('historical-banner')).toBeInTheDocument();
      expect(screen.getByText('Historical Scan Archive')).toBeInTheDocument();
      expect(screen.getByText('READ-ONLY ARCHIVE')).toBeInTheDocument();
    });

    // Click Run fresh scan in the banner
    (api.scanProject as any).mockResolvedValue({
      ...mockScanReport,
      project_path: './fixtures/archived-project',
    });

    const rescanBtn = screen.getByRole('button', { name: /Run fresh scan/i });
    fireEvent.click(rescanBtn);

    await waitFor(() => {
      expect(api.scanProject).toHaveBeenCalledWith('./fixtures/archived-project');
      // Fresh scan clears the historical archive banner
      expect(screen.queryByTestId('historical-banner')).not.toBeInTheDocument();
    });
  });
});

