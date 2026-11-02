import { describe, it, expect } from 'vitest';
import {
  getFindingCategory,
  groupFindingsByCategory,
  countFindingsByCategory,
  CATEGORIES,
  CATEGORY_ORDER,
} from '../categories';
import type { Finding } from '../types';

describe('Multi-Category Mapping Engine', () => {
  const sampleFindings: Finding[] = [
    {
      id: 'f1',
      rule_id: 'FE001',
      severity: 'high',
      title: 'Unresolved Component Import',
      message: 'Failed to resolve component',
      evidence: [],
      confidence: 1.0,
      recommendation: 'Check path',
    },
    {
      id: 'f2',
      rule_id: 'BE001',
      severity: 'high',
      title: 'Unresolved Python Module',
      message: 'Missing submodule in backend',
      evidence: [],
      confidence: 1.0,
      recommendation: 'Check backend modules',
    },
    {
      id: 'f3',
      rule_id: 'API001',
      severity: 'high',
      title: 'Missing Backend Route',
      message: 'Client calls /api/missing but route does not exist',
      evidence: [],
      confidence: 1.0,
      recommendation: 'Implement route',
    },
    {
      id: 'f4',
      rule_id: 'API002',
      severity: 'high',
      title: 'HTTP Method Drift',
      message: 'Frontend POST vs Backend GET',
      evidence: [],
      confidence: 1.0,
      recommendation: 'Sync methods',
    },
    {
      id: 'f5',
      rule_id: 'CFG001',
      severity: 'medium',
      title: 'Undeclared Environment Variable',
      message: 'VITE_API_BASE used but missing in .env.example',
      evidence: [],
      confidence: 0.95,
      recommendation: 'Document in .env.example',
    },
    {
      id: 'f6',
      rule_id: 'INT001',
      severity: 'medium',
      title: 'Base Path Prefix Drift',
      message: 'Client uses /v1 while server uses /api/v1',
      evidence: [],
      confidence: 0.9,
      recommendation: 'Align router mount prefix',
    },
    {
      id: 'f7',
      rule_id: 'BLD001',
      severity: 'high',
      title: 'Unsatisfied Dependency',
      message: 'Package required by imports is not in requirements.txt',
      evidence: [],
      confidence: 0.9,
      recommendation: 'Add to requirements.txt',
    },
    {
      id: 'f8',
      rule_id: 'DB001',
      severity: 'high',
      title: 'Model / Migration Table Mismatch',
      message: 'Model declared in SQLAlchemy but missing in Alembic migration',
      evidence: [],
      confidence: 0.95,
      recommendation: 'Generate migration',
    },
  ];

  it('correctly maps rules to their respective standardized categories', () => {
    expect(getFindingCategory(sampleFindings[0])).toBe('frontend');
    expect(getFindingCategory(sampleFindings[1])).toBe('backend');
    expect(getFindingCategory(sampleFindings[2])).toBe('api');
    expect(getFindingCategory(sampleFindings[3])).toBe('api');
    expect(getFindingCategory(sampleFindings[4])).toBe('configuration');
    expect(getFindingCategory(sampleFindings[5])).toBe('integration');
    expect(getFindingCategory(sampleFindings[6])).toBe('build');
    expect(getFindingCategory(sampleFindings[7])).toBe('database');
  });

  it('accurately tallies finding counts across all categories', () => {
    const counts = countFindingsByCategory(sampleFindings);
    expect(counts.frontend).toBe(1);
    expect(counts.backend).toBe(1);
    expect(counts.api).toBe(2);
    expect(counts.configuration).toBe(1);
    expect(counts.integration).toBe(1);
    expect(counts.build).toBe(1);
    expect(counts.database).toBe(1);
  });

  it('groups findings by category dictionary correctly', () => {
    const groups = groupFindingsByCategory(sampleFindings);
    expect(groups.frontend).toHaveLength(1);
    expect(groups.backend).toHaveLength(1);
    expect(groups.api).toHaveLength(2);
    expect(groups.configuration).toHaveLength(1);
    expect(groups.integration).toHaveLength(1);
    expect(groups.build).toHaveLength(1);
    expect(groups.database).toHaveLength(1);
  });

  it('maintains complete category metadata for all categories', () => {
    expect(CATEGORY_ORDER).toHaveLength(7);
    CATEGORY_ORDER.forEach((catKey) => {
      const meta = CATEGORIES[catKey];
      expect(meta).toBeDefined();
      expect(meta.id).toBe(catKey);
      expect(meta.label).toBeTruthy();
      expect(meta.shortLabel).toBeTruthy();
      expect(meta.accentColor).toBeTruthy();
    });
  });
});
