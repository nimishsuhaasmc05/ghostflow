import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CloudWorkspace } from '../cloud/CloudWorkspace';
import * as cloudApi from '../cloud/api';
import * as AuthContextModule from '../context/AuthContext';
import type { CloudProject, CloudScanDetail, CloudScanSummary, CloudComparison } from '../cloud/types';

vi.mock('../cloud/api', () => ({
  listCloudProjects: vi.fn(),
  getCloudProject: vi.fn(),
  listProjectScans: vi.fn(),
  createCloudProject: vi.fn(),
  deleteCloudProject: vi.fn(),
  triggerCloudScan: vi.fn(),
  getCloudScan: vi.fn(),
  deleteCloudScan: vi.fn(),
  createCloudComparison: vi.fn(),
  getCloudComparison: vi.fn(),
}));

const mockProjects: CloudProject[] = [
  {
    id: 'proj-uuid-1',
    user_id: 'user-uuid-1',
    name: 'GhostFlow Microservice',
    description: 'Auth and payments gateway contract suite',
    repository_url: 'https://github.com/ghostflow/microservice',
    project_type: 'fullstack',
    is_remote: true,
    created_at: '2026-11-01T12:00:00Z',
    scans_count: 2,
    last_scan_at: '2026-11-01T12:30:00Z',
  },
];

const mockScans: CloudScanSummary[] = [
  {
    id: 'scan-uuid-1',
    scan_id: 'scan_20261101_123000_abcd1234',
    project_id: 'proj-uuid-1',
    user_id: 'user-uuid-1',
    scan_mode: 'standard',
    status: 'completed',
    scanner_version: '0.3.0',
    project_path: 'https://github.com/ghostflow/microservice',
    frontend_calls: 10,
    backend_routes: 8,
    findings_count: 1,
    high_count: 1,
    medium_count: 0,
    low_count: 0,
    duration_ms: 1500,
    created_at: '2026-11-01T12:30:00Z',
  },
];

const mockScanDetail: CloudScanDetail = {
  ...mockScans[0],
  findings: [
    {
      id: 'f-1',
      rule_id: 'API002',
      title: 'HTTP Method Drift: GET vs POST',
      message: 'Frontend dispatches GET while backend expects POST',
      recommendation: 'Update client caller to dispatch POST',
      severity: 'high',
      confidence: 0.95,
      evidence: [
        {
          role: 'frontend',
          file: 'src/api/client.ts',
          line: 25,
          source: 'fetch("/api/checkout", { method: "GET" })',
        },
      ],
      details: {},
      node_ids: [],
      edge_ids: [],
    },
  ],
  root_causes: [],
  graph: {
    nodes: [],
    edges: [],
  },
};

const mockComparison: CloudComparison = {
  id: 'comp-uuid-1',
  user_id: 'user-uuid-1',
  project_id: 'proj-uuid-1',
  base_scan_id: 'scan-uuid-0',
  target_scan_id: 'scan-uuid-1',
  new_findings_count: 0,
  resolved_findings_count: 1,
  unresolved_findings_count: 1,
  created_at: '2026-11-01T13:00:00Z',
  comparison_data: {
    older_scan_id: 'scan_base',
    older_timestamp: '2026-11-01T10:00:00Z',
    older_project_path: 'https://github.com/ghostflow/microservice',
    newer_scan_id: 'scan_target',
    newer_timestamp: '2026-11-01T12:30:00Z',
    newer_project_path: 'https://github.com/ghostflow/microservice',
    different_projects: false,
    older_findings_count: 2,
    newer_findings_count: 1,
    resolved_count: 1,
    still_existing_count: 1,
    new_count: 0,
    older_severity: { high: 1, medium: 1, low: 0 },
    newer_severity: { high: 1, medium: 0, low: 0 },
    resolved_findings: [
      {
        id: 'f-resolved',
        rule_id: 'API003',
        title: 'Resolved Path Param Drift',
        message: 'Fixed param mapping',
        recommendation: '',
        severity: 'medium',
        confidence: 0.9,
        evidence: [],
      },
    ],
    still_existing_findings: [mockScanDetail.findings[0]],
    new_findings: [],
    identity_changes: [],
  },
};

const baseMockAuth: AuthContextModule.AuthContextType = {
  user: null,
  session: null,
  profile: null,
  preferences: null,
  loading: false,
  mode: 'local',
  isCloudConfigured: true,
  authModalOpen: false,
  authModalTab: 'signin',
  authError: null,
  clearAuthError: vi.fn(),
  openAuthModal: vi.fn(),
  closeAuthModal: vi.fn(),
  signInWithPassword: vi.fn(),
  signUpWithPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  updatePassword: vi.fn(),
  signOut: vi.fn(),
  deleteAccount: vi.fn(),
  updatePreferences: vi.fn(),
  refreshProfile: vi.fn(),
};

const authenticatedAuth: AuthContextModule.AuthContextType = {
  ...baseMockAuth,
  user: { id: 'user-uuid-1', email: 'test@ghostflow.io' } as any,
  session: { access_token: 'fake-jwt-token' } as any,
  mode: 'cloud',
};

describe('CloudWorkspace Component Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. prompts user to sign in when unauthenticated', () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue(baseMockAuth);

    render(<CloudWorkspace onBackToLocal={vi.fn()} />);
    expect(screen.getByText('Cloud Workspace')).toBeInTheDocument();
    expect(screen.getByText(/Sign in or register with Supabase Auth/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
  });

  it('2. renders cloud projects list when authenticated', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue(authenticatedAuth);

    vi.mocked(cloudApi.listCloudProjects).mockResolvedValue(mockProjects);

    render(<CloudWorkspace onBackToLocal={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('GhostFlow Microservice')).toBeInTheDocument();
    });

    expect(screen.getByText('Auth and payments gateway contract suite')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Project/i })).toBeInTheDocument();
  });

  it('3. navigates to Project Detail view and lists historical scans', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue(authenticatedAuth);

    vi.mocked(cloudApi.listCloudProjects).mockResolvedValue(mockProjects);
    vi.mocked(cloudApi.getCloudProject).mockResolvedValue(mockProjects[0]);
    vi.mocked(cloudApi.listProjectScans).mockResolvedValue(mockScans);

    render(<CloudWorkspace onBackToLocal={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('GhostFlow Microservice')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open Project/i }));

    await waitFor(() => {
      expect(screen.getByText('Historical Scans (1)')).toBeInTheDocument();
      expect(screen.getByText('scan_20261101_123000_abcd1234')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Run Scan/i })).toBeInTheDocument();
  });

  it('4. displays scan findings and inspection evidence in ScanDetailView', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue(authenticatedAuth);

    vi.mocked(cloudApi.listCloudProjects).mockResolvedValue(mockProjects);
    vi.mocked(cloudApi.getCloudProject).mockResolvedValue(mockProjects[0]);
    vi.mocked(cloudApi.listProjectScans).mockResolvedValue(mockScans);
    vi.mocked(cloudApi.getCloudScan).mockResolvedValue(mockScanDetail);

    render(<CloudWorkspace onBackToLocal={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('GhostFlow Microservice')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open Project/i }));

    await waitFor(() => {
      expect(screen.getByText('View Details')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('View Details'));

    await waitFor(() => {
      expect(screen.getByText('Scan: scan_20261101_123000_abcd1234')).toBeInTheDocument();
      expect(screen.getAllByText('HTTP Method Drift: GET vs POST').length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getAllByText(/Frontend dispatches GET while backend expects POST/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/fetch\("\/api\/checkout", \{ method: "GET" \}\)/i)).toBeInTheDocument();
  });

  it('5. triggers and renders scan comparison diff', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue(authenticatedAuth);

    vi.mocked(cloudApi.listCloudProjects).mockResolvedValue(mockProjects);
    vi.mocked(cloudApi.getCloudProject).mockResolvedValue(mockProjects[0]);
    vi.mocked(cloudApi.listProjectScans).mockResolvedValue([
      mockScans[0],
      { ...mockScans[0], id: 'scan-uuid-0', scan_id: 'scan_older' },
    ]);
    vi.mocked(cloudApi.createCloudComparison).mockResolvedValue(mockComparison);

    render(<CloudWorkspace onBackToLocal={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('GhostFlow Microservice')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open Project/i }));

    await waitFor(() => {
      expect(screen.getByText('scan_20261101_123000_abcd1234')).toBeInTheDocument();
      expect(screen.getByText('scan_older')).toBeInTheDocument();
    });

    // Check both scans for comparison
    const checkboxes = screen.getAllByTitle('Select for comparison');
    expect(checkboxes.length).toBe(2);
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);

    const compareBtn = screen.getByRole('button', { name: /Compare \(2 selected\)/i });
    expect(compareBtn).toBeInTheDocument();
    fireEvent.click(compareBtn);

    await waitFor(() => {
      expect(screen.getByText('Contract Drift Comparison')).toBeInTheDocument();
      expect(screen.getByText('1 Resolved')).toBeInTheDocument();
      expect(screen.getByText('1 Existing')).toBeInTheDocument();
    });
  });
});
