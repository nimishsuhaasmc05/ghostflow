import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeProvider } from '../context/ThemeContext';
import { ThemeSelector } from '../components/ThemeSelector';
import { ReleaseScorecard } from '../components/ReleaseScorecard';
import { ShareableReportModal } from '../components/ShareableReportModal';
import { HealthTimeline } from '../components/HealthTimeline';
import { RecommendedTests } from '../components/RecommendedTests';
import type { Finding, ScanHistorySummary } from '../types';

const mockFindings: Finding[] = [
  {
    id: 'f-1',
    rule_id: 'API001',
    title: 'Missing Route',
    message: 'Frontend calls /api/missing which does not exist in FastAPI',
    severity: 'high',
    confidence: 1.0,
    recommendation: 'Add route or update call',
    evidence: [
      {
        role: 'frontend',
        file: 'frontend/src/api.ts',
        line: 12,
        source: 'fetch("/api/missing")',
      },
    ],
  },
  {
    id: 'f-2',
    rule_id: 'API002',
    title: 'Method Mismatch',
    message: 'Method GET used instead of POST',
    severity: 'medium',
    confidence: 0.9,
    recommendation: 'Change to POST',
    evidence: [
      {
        role: 'frontend',
        file: 'frontend/src/client.ts',
        line: 45,
        source: 'axios.get("/api/checkout")',
      },
    ],
  },
];

const mockHistory: ScanHistorySummary[] = [
  {
    scan_id: 'scan-current',
    timestamp: new Date().toISOString(),
    project_path: '/workspace/project-alpha',
    frontend_calls: 15,
    backend_routes: 12,
    findings_count: 2,
    high_count: 1,
    medium_count: 1,
    low_count: 0,
    schema_version: 1,
  },
  {
    scan_id: 'scan-prev',
    timestamp: new Date(Date.now() - 3600000).toISOString(),
    project_path: '/workspace/project-alpha',
    frontend_calls: 15,
    backend_routes: 12,
    findings_count: 5,
    high_count: 3,
    medium_count: 2,
    low_count: 0,
    schema_version: 1,
  },
];

describe('Visual Experience & Usability (v0.4.0)', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-accent');
    vi.clearAllMocks();
    // Mock navigator.clipboard
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockImplementation(() => Promise.resolve()),
      },
    });
  });

  describe('Theme System & ThemeSelector', () => {
    it('switches theme to Calm Neutral when clicked', async () => {
      render(
        <ThemeProvider>
          <ThemeSelector />
        </ThemeProvider>
      );

      const triggerBtn = screen.getByRole('button', { name: /Theme settings/i });
      fireEvent.click(triggerBtn);

      const calmOption = await screen.findByText('Warm slate, easy on eyes');
      expect(calmOption).toBeInTheDocument();
      fireEvent.click(calmOption);

      await waitFor(() => {
        expect(document.documentElement.getAttribute('data-theme')).toBe('calm');
      });
    });

    it('switches theme to Deep Blue when clicked', async () => {
      render(
        <ThemeProvider>
          <ThemeSelector />
        </ThemeProvider>
      );

      const triggerBtn = screen.getByRole('button', { name: /Theme settings/i });
      fireEvent.click(triggerBtn);

      const deepBlueOption = await screen.findByText('Midnight oceanic contrast');
      expect(deepBlueOption).toBeInTheDocument();
      fireEvent.click(deepBlueOption);

      await waitFor(() => {
        expect(document.documentElement.getAttribute('data-theme')).toBe('deep-blue');
      });
    });

    it('allows changing accent color in ThemeSelector', async () => {
      render(
        <ThemeProvider>
          <ThemeSelector />
        </ThemeProvider>
      );

      const triggerBtn = screen.getByRole('button', { name: /Theme settings/i });
      fireEvent.click(triggerBtn);

      // Find accent color buttons
      const emeraldAccent = screen.getByLabelText('Select Emerald accent');
      expect(emeraldAccent).toBeInTheDocument();
      fireEvent.click(emeraldAccent);

      await waitFor(() => {
        expect(document.documentElement.getAttribute('data-accent')).toBe('emerald');
      });
    });
  });

  describe('Release Readiness Scorecard', () => {
    it('renders scorecard modal with gates and calculates quality score', () => {
      const handleClose = vi.fn();
      render(
        <ReleaseScorecard
          isOpen={true}
          onClose={handleClose}
          findings={mockFindings}
          projectPath="/workspace/project-alpha"
          routesCount={12}
          callsCount={15}
        />
      );

      expect(screen.getByText('Release Readiness Scorecard')).toBeInTheDocument();
      expect(screen.getByText(/Zero High-Severity/i)).toBeInTheDocument();
      expect(screen.getByText(/Git Change Impact Risk Level/i)).toBeInTheDocument();
      expect(screen.getByText(/Copy Scorecard/i)).toBeInTheDocument();

      // Test copy markdown scorecard
      const copyBtn = screen.getByRole('button', { name: /Copy Scorecard/i });
      fireEvent.click(copyBtn);
      expect(navigator.clipboard.writeText).toHaveBeenCalled();
    });

    it('does not render when isOpen is false', () => {
      render(
        <ReleaseScorecard
          isOpen={false}
          onClose={vi.fn()}
          findings={mockFindings}
          projectPath="/workspace/project-alpha"
        />
      );
      expect(screen.queryByText('Release Readiness Scorecard')).not.toBeInTheDocument();
    });
  });

  describe('Shareable Diagnostic Report Modal', () => {
    it('renders report modal and supports markdown, json, and text tabs', () => {
      const handleClose = vi.fn();
      render(
        <ShareableReportModal
          isOpen={true}
          onClose={handleClose}
          findings={mockFindings}
          projectPath="/workspace/project-alpha"
          routesCount={12}
          callsCount={15}
        />
      );

      expect(screen.getByText('Share Diagnostic Report')).toBeInTheDocument();

      // Switch to JSON tab
      const jsonTab = screen.getByRole('button', { name: /Structured JSON/i });
      fireEvent.click(jsonTab);

      // Switch to Plain Text tab
      const textTab = screen.getByRole('button', { name: /Plain Text/i });
      fireEvent.click(textTab);

      // Test Copy Report
      const copyBtn = screen.getByRole('button', { name: /Copy to Clipboard/i });
      fireEvent.click(copyBtn);
      expect(navigator.clipboard.writeText).toHaveBeenCalled();
    });
  });

  describe('Health Timeline Component', () => {
    it('renders timeline with historical scores and improvement trajectory', () => {
      const handleSelectScan = vi.fn();
      render(
        <HealthTimeline
          historyList={mockHistory}
          onSelectScan={handleSelectScan}
        />
      );

      expect(screen.getByText('Project Health Timeline')).toBeInTheDocument();
      expect(screen.getByText('2 Historical Snapshots')).toBeInTheDocument();
      expect(screen.getByText('LATEST')).toBeInTheDocument();
      expect(screen.getByText('Quality Improved')).toBeInTheDocument();

      // Clicking a card invokes onSelectScan
      const latestCard = screen.getByText('LATEST').closest('.timeline-card');
      expect(latestCard).not.toBeNull();
      if (latestCard) fireEvent.click(latestCard);

      expect(handleSelectScan).toHaveBeenCalledWith('scan-current');
    });

    it('renders empty message when history list is empty', () => {
      render(<HealthTimeline historyList={[]} />);
      expect(screen.getByText('No Historical Scans Yet')).toBeInTheDocument();
    });
  });

  describe('Recommended Tests Component', () => {
    const tests = [
      'pytest tests/test_api_routes.py',
      'npm test -- src/client.test.ts',
    ];

    it('renders recommended test commands and allows copying', () => {
      render(
        <RecommendedTests
          suggestedTests={tests}
          changedFilesCount={3}
        />
      );

      expect(screen.getByText('Recommended Test Selection')).toBeInTheDocument();
      expect(screen.getByText('pytest tests/test_api_routes.py')).toBeInTheDocument();
      expect(screen.getByText('npm test -- src/client.test.ts')).toBeInTheDocument();

      // Copy all commands
      const copyAllBtn = screen.getByRole('button', { name: /Copy All Commands/i });
      fireEvent.click(copyAllBtn);
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        'pytest tests/test_api_routes.py && npm test -- src/client.test.ts'
      );
    });

    it('returns null when tests list is empty', () => {
      const { container } = render(<RecommendedTests suggestedTests={[]} />);
      expect(container.firstChild).toBeNull();
    });
  });
});
