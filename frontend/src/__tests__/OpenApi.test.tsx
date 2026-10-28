import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Dashboard } from '../App';
import * as api from '../api';
import type { ScanReport, OpenApiDisagreement } from '../types';

vi.mock('../api');

const mockStaticReport: ScanReport = {
  project_path: '/test/static-project',
  frontend_calls: 2,
  backend_routes: 2,
  scan_mode: 'static_only',
  findings: [
    {
      id: 'f1',
      rule_id: 'API001',
      title: 'Missing route',
      severity: 'high',
      confidence: 1.0,
      message: 'Route not found',
      recommendation: 'Add route',
      evidence: [],
    },
  ],
  graph: { nodes: [], edges: [] },
  openapi_disagreements: [],
};

const mockOpenApiDisagreement: OpenApiDisagreement = {
  id: 'oas-1',
  rule_id: 'OAS002',
  title: 'OpenAPI Operation Not Implemented in Backend',
  severity: 'high',
  confidence: 0.9,
  category: 'Missing Backend Implementation',
  message: "OpenAPI declares 'POST /api/v1/auth/login', but no backend route implements it.",
  recommendation: 'Implement route or retire operation from spec.',
  uncertainty_note: 'The specification might define future APIs or deprecated endpoints.',
  evidence: [
    {
      role: 'specification',
      file: 'openapi.json',
      line: 42,
      source: 'paths: /api/v1/auth/login',
    },
  ],
  details: {
    method: 'POST',
    openapi_path: '/api/v1/auth/login',
  },
};

const mockOpenApiReport: ScanReport = {
  project_path: '/test/openapi-project',
  frontend_calls: 4,
  backend_routes: 3,
  scan_mode: 'static_and_openapi',
  openapi_info: {
    title: 'Test Service API',
    version: '1.0.0',
    spec_version: '3.0.3',
    path: 'openapi.json',
    operations_count: 5,
  },
  findings: [
    {
      id: 'f-code-1',
      rule_id: 'API002',
      title: 'HTTP Method Mismatch',
      severity: 'high',
      confidence: 1.0,
      message: 'Method mismatch between client and server',
      recommendation: 'Update client call',
      evidence: [],
    },
  ],
  openapi_disagreements: [mockOpenApiDisagreement],
  graph: { nodes: [], edges: [] },
};

describe('OpenAPI Contract Validation UI Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.listScanHistory as any).mockResolvedValue([]);
    (api.explainFinding as any).mockResolvedValue({
      finding_id: 'f1',
      rule_id: 'API001',
      title: 'Explanation',
      mismatch_summary: 'Summary',
      expected_behavior: 'Exp',
      actual_behavior: 'Act',
      suggested_correction: 'Sug',
      why_correction_works: 'Why',
      confidence: 1.0,
      can_autofix: false,
    });
    (api.proposePatch as any).mockResolvedValue({
      finding_id: 'f1',
      rule_id: 'API001',
      file: 'test.py',
      start_line: 1,
      end_line: 2,
      original_code: 'orig',
      replacement_code: 'repl',
      explanation: 'patch expl',
      confidence: 1.0,
      can_autofix: false,
      validation_status: 'valid',
      content_hash: 'hash',
      diff: '--- a/test.py\n+++ b/test.py',
    });
  });

  it('1. provides OpenAPI spec path input and auto-detect checkbox in scan form', () => {
    render(<Dashboard onBack={vi.fn()} />);

    const openapiInput = screen.getByLabelText('OpenAPI specification path');
    expect(openapiInput).toBeInTheDocument();
    expect(openapiInput).toHaveAttribute('placeholder', 'Optional OpenAPI spec path (e.g. openapi.json)');

    const autoDetectCheckbox = screen.getByLabelText('Auto-detect specification');
    expect(autoDetectCheckbox).toBeInTheDocument();
    expect(autoDetectCheckbox).toBeChecked();
  });

  it('2. submits openapi_path and auto_detect_openapi parameters to scanProject API', async () => {
    (api.scanProject as any).mockResolvedValue(mockOpenApiReport);

    render(<Dashboard onBack={vi.fn()} />);

    const projectInput = screen.getByLabelText('Project path');
    fireEvent.change(projectInput, { target: { value: '/my/project' } });

    const openapiInput = screen.getByLabelText('OpenAPI specification path');
    fireEvent.change(openapiInput, { target: { value: 'custom-spec.yaml' } });

    const autoDetectCheckbox = screen.getByLabelText('Auto-detect specification');
    fireEvent.click(autoDetectCheckbox); // uncheck

    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    expect(api.scanProject).toHaveBeenCalledWith('/my/project', 'custom-spec.yaml', false);
    await waitFor(() => {
      expect(screen.getByText('Scan results')).toBeInTheDocument();
    });
  });

  it('3. renders Scan Mode badge indicating "Static Analysis Only" when no spec is loaded', async () => {
    (api.scanProject as any).mockResolvedValue(mockStaticReport);

    render(<Dashboard onBack={vi.fn()} />);
    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      const badge = screen.getByTestId('scan-mode-badge');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent(/Static Analysis Only/i);
    });
  });

  it('4. renders Scan Mode badge indicating "Static + OpenAPI" with specification title', async () => {
    (api.scanProject as any).mockResolvedValue(mockOpenApiReport);

    render(<Dashboard onBack={vi.fn()} />);
    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      const badge = screen.getByTestId('scan-mode-badge');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent(/Static \+ OpenAPI \(Test Service API\)/i);
    });
  });

  it('5. allows toggling between Source Code Findings and OpenAPI Disagreements tabs', async () => {
    (api.scanProject as any).mockResolvedValue(mockOpenApiReport);

    render(<Dashboard onBack={vi.fn()} />);
    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(screen.getByText('Source Code Findings')).toBeInTheDocument();
      expect(screen.getByText('OpenAPI Disagreements')).toBeInTheDocument();
    });

    // Switch to OpenAPI Disagreements tab
    const openapiTab = screen.getByRole('button', { name: /OpenAPI Disagreements/i });
    fireEvent.click(openapiTab);

    // Notice banner should be visible
    const notice = screen.getByTestId('openapi-notice-banner');
    expect(notice).toBeInTheDocument();
    expect(notice).toHaveTextContent(/Secondary Specification Evidence/i);

    // Disagreement item should be listed
    const disagreementItems = screen.getAllByText('OpenAPI Operation Not Implemented in Backend');
    expect(disagreementItems.length).toBeGreaterThan(0);
    expect(screen.getAllByText('OAS002').length).toBeGreaterThan(0);
  });

  it('6. selecting an OpenAPI disagreement displays uncertainty note and disables auto-repair', async () => {
    (api.scanProject as any).mockResolvedValue(mockOpenApiReport);

    render(<Dashboard onBack={vi.fn()} />);
    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(screen.getByText('OpenAPI Disagreements')).toBeInTheDocument();
    });

    const openapiTab = screen.getByRole('button', { name: /OpenAPI Disagreements/i });
    fireEvent.click(openapiTab);

    const disagreementItem = screen.getByRole('button', { name: /OpenAPI Operation Not Implemented in Backend/i });
    fireEvent.click(disagreementItem);

    // Detail panel should render disagreement detail
    const detailPanel = screen.getByTestId('disagreement-detail');
    expect(detailPanel).toBeInTheDocument();
    expect(detailPanel).toHaveTextContent(/Specification Uncertainty:/i);
    expect(detailPanel).toHaveTextContent(/The specification might define future APIs/i);
    expect(detailPanel).toHaveTextContent(/RECOMMENDED ACTION/i);
    expect(detailPanel).toHaveTextContent(/Implement route or retire operation from spec/i);
    expect(detailPanel).toHaveTextContent(/CONTRACT EVIDENCE/i);

    // Verify safe repair principles: no "Approve & apply patch" button
    expect(screen.queryByText(/Approve & apply patch/i)).not.toBeInTheDocument();
  });

  it('7. renders clean empty state when OpenAPI scan finds 0 disagreements', async () => {
    const cleanSpecReport: ScanReport = {
      ...mockOpenApiReport,
      openapi_disagreements: [],
    };
    (api.scanProject as any).mockResolvedValue(cleanSpecReport);

    render(<Dashboard onBack={vi.fn()} />);
    const scanBtn = screen.getByRole('button', { name: /Run scan/i });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(screen.getByText('OpenAPI Disagreements')).toBeInTheDocument();
    });

    const openapiTab = screen.getByRole('button', { name: /OpenAPI Disagreements/i });
    fireEvent.click(openapiTab);

    expect(screen.getByText(/No specification disagreements/i)).toBeInTheDocument();
    expect(screen.getByText(/All extracted frontend calls and backend routes match the OpenAPI specification/i)).toBeInTheDocument();
  });
});
