import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ChangeImpactView } from '../components/ChangeImpactView';
import { VerificationView } from '../components/VerificationView';
import * as api from '../api';
import type { ChangeImpactReport, IndependentVerificationReport } from '../types';

describe('Phase 5.2 Frontend Components', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('ChangeImpactView', () => {
    const mockReport: ChangeImpactReport = {
      git_available: true,
      is_git_repo: true,
      branch: 'feature/db-schema',
      base_ref: 'main',
      changed_files: [
        { path: 'backend/models.py', status: 'modified', role: 'database' },
        { path: 'frontend/src/api.ts', status: 'modified', role: 'frontend' },
      ],
      affected_routes: [
        { method: 'GET', path: '/users', file: 'backend/routes.py', line: 10, change_type: 'direct' },
      ],
      affected_calls: [
        { method: 'GET', path: '/users', file: 'frontend/src/api.ts', line: 15, change_type: 'downstream' },
      ],
      affected_models: ['User'],
      broken_contract_risks: [
        {
          title: 'Backend routes modified with 1 downstream frontend callers',
          risk_level: 'high',
          potential_impact: 'Check response schemas',
          uncertainty_note: 'Candidate impact propagation identified statically. Possible impact does not constitute a confirmed defect until verified by scanner or tests.',
          affected_endpoints: ['GET /users'],
          files: ['backend/routes.py'],
        },
      ],
      suggested_tests: ['tests/test_routes.py'],
      risk_level: 'high',
      risk_summary: '2 changed files detected across 1 routes and 1 call sites.',
      uncertainty_note: 'Candidate risks are not confirmed defects.',
    };

    it('renders change impact metrics, changed files, contract risks, and uncertainty guarantee', async () => {
      vi.spyOn(api, 'getChangeImpact').mockResolvedValue(mockReport);

      render(<ChangeImpactView projectPath="./fixtures/demo-project" />);

      await waitFor(() => {
        expect(screen.getByText(/Git Change Impact Analysis/i)).toBeDefined();
        expect(screen.getByText('backend/models.py')).toBeDefined();
        expect(screen.getByText('frontend/src/api.ts')).toBeDefined();
        expect(screen.getByText(/Candidate Contract Propagation Risks/i)).toBeDefined();
        expect(screen.getByText(/tests\/test_routes\.py/i)).toBeDefined();
        expect(screen.getByText(/Candidate risks are not confirmed defects/i)).toBeDefined();
      });
    });

    it('handles non-git fallback gracefully', async () => {
      const nonGitReport: ChangeImpactReport = {
        git_available: true,
        is_git_repo: false,
        changed_files: [],
        affected_routes: [],
        affected_calls: [],
        affected_models: [],
        broken_contract_risks: [],
        suggested_tests: [],
        risk_level: 'low',
        risk_summary: 'Project directory is not inside a Git repository.',
        uncertainty_note: 'Candidate risks are not confirmed defects.',
      };

      vi.spyOn(api, 'getChangeImpact').mockResolvedValue(nonGitReport);

      render(<ChangeImpactView projectPath="./fixtures/demo-project" />);

      await waitFor(() => {
        expect(screen.getByText(/Git Analysis Fallback Active/i)).toBeDefined();
        expect(screen.getByText(/not inside a Git repository/i)).toBeDefined();
      });
    });
  });

  describe('VerificationView', () => {
    const mockVerificationReport: IndependentVerificationReport = {
      verdict: 'improved',
      summary: 'Improved: 1 defect(s) resolved (1 verified with static proof).',
      risk_delta: -10,
      before_severity: { high: 1, medium: 0, low: 0 },
      after_severity: { high: 0, medium: 0, low: 0 },
      verified_resolved: [
        {
          finding_id: 'f1',
          rule_id: 'API001',
          title: 'Missing Route Resolved',
          severity: 'high',
          verification_status: 'verified_resolved',
          verification_note: 'Static analysis verified API001 defect is conclusively resolved.',
          file: 'backend/main.py',
          line: 20,
        },
      ],
      possibly_resolved: [],
      still_present: [],
      newly_introduced: [],
      not_verified: [],
      resolved_finding_ids: ['f1'],
      unchanged_finding_ids: [],
      still_existing_finding_ids: [],
      introduced_finding_ids: [],
      previous_findings_count: 1,
      new_findings_count: 0,
    };

    it('renders independent verification engine guarantees, verdict, and verified resolved defects', async () => {
      vi.spyOn(api, 'verifyTransition').mockResolvedValue(mockVerificationReport);
      vi.spyOn(api, 'listScanHistory').mockResolvedValue([]);

      render(<VerificationView projectPath="./fixtures/demo-project" />);

      await waitFor(() => {
        expect(screen.getByText(/Independent Verification Engine/i)).toBeDefined();
        expect(screen.getByText(/Zero Trust in Claims/i)).toBeDefined();
        expect(screen.getByText(/Missing Route Resolved/i)).toBeDefined();
        expect(screen.getByText(/conclusively resolved/i)).toBeDefined();
      });
    });
  });
});
