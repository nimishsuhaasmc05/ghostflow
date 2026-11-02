import type { Finding, FindingCategory } from './types';

export type { FindingCategory };

export type CategoryMeta = {
  id: FindingCategory;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  accentColor: string;
};

export const CATEGORIES: Record<FindingCategory, CategoryMeta> = {
  frontend: {
    id: 'frontend',
    label: 'Frontend Diagnostics',
    shortLabel: 'Frontend',
    description: 'Broken imports, unresolved relative paths, and client component issues.',
    badgeClass: 'badge-cat-frontend',
    accentColor: '#38bdf8', // Cyan/Sky
  },
  backend: {
    id: 'backend',
    label: 'Backend Diagnostics',
    shortLabel: 'Backend',
    description: 'Python module import resolution, missing submodules, and duplicate route declarations.',
    badgeClass: 'badge-cat-backend',
    accentColor: '#34d399', // Emerald
  },
  api: {
    id: 'api',
    label: 'API Contracts & Schemas',
    shortLabel: 'API Contracts',
    description: 'Missing backend routes, HTTP method drift, path parameters, payload schemas, and OpenAPI alignment.',
    badgeClass: 'badge-cat-api',
    accentColor: '#00f0ff', // Electric Cyan
  },
  configuration: {
    id: 'configuration',
    label: 'Configuration & Environment',
    shortLabel: 'Configuration',
    description: 'Undeclared environment variables in .env.example and hardcoded development localhost URLs.',
    badgeClass: 'badge-cat-config',
    accentColor: '#fbbf24', // Amber
  },
  integration: {
    id: 'integration',
    label: 'Cross-Layer Integration',
    shortLabel: 'Integration',
    description: 'Base path prefix drift (/api, /v1) and router mounting mismatches.',
    badgeClass: 'badge-cat-integration',
    accentColor: '#ccff00', // Acid Lime
  },
  build: {
    id: 'build',
    label: 'Build & Dependencies',
    shortLabel: 'Build & Deps',
    description: 'Package manifest alignment, build configuration anomalies, and dependency integrity.',
    badgeClass: 'badge-cat-build',
    accentColor: '#c084fc', // Purple/Violet
  },
  database: {
    id: 'database',
    label: 'Database & Schema',
    shortLabel: 'Database',
    description: 'SQLAlchemy models, Alembic migrations, missing tables/columns, types, and foreign key integrity.',
    badgeClass: 'badge-cat-database',
    accentColor: '#f43f5e', // Rose/Coral
  },
};

export const CATEGORY_ORDER: FindingCategory[] = [
  'frontend',
  'backend',
  'database',
  'api',
  'configuration',
  'integration',
  'build',
];

/**
 * Deterministically categorize a finding into one of the core categories.
 */
export function getFindingCategory(finding: Finding): FindingCategory {
  const rid = (finding.rule_id || '').toUpperCase();
  const cat = (finding.category || '').toLowerCase();

  // 1. Rule ID prefixes
  if (rid.startsWith('FE')) return 'frontend';
  if (rid.startsWith('BE') || rid === 'API010') return 'backend';
  if (rid.startsWith('DB')) return 'database';
  if (rid.startsWith('CFG')) return 'configuration';
  if (rid.startsWith('INT')) return 'integration';
  if (rid.startsWith('BLD') || rid.startsWith('DEP')) return 'build';
  if (rid.startsWith('API') || rid.startsWith('OAS')) return 'api';

  // 2. Category string heuristic fallback
  if (cat.includes('database') || cat.includes('migration') || cat.includes('schema') || cat.includes('alembic')) return 'database';
  if (cat.includes('frontend') || cat.includes('import')) return 'frontend';
  if (cat.includes('backend') || cat.includes('route declaration')) return 'backend';
  if (cat.includes('config') || cat.includes('environment')) return 'configuration';
  if (cat.includes('integration') || cat.includes('drift')) return 'integration';
  if (cat.includes('build') || cat.includes('depend')) return 'build';

  return 'api';
}

/**
 * Group findings into dictionary by category.
 */
export function groupFindingsByCategory(findings: Finding[]): Record<FindingCategory, Finding[]> {
  const groups: Record<FindingCategory, Finding[]> = {
    frontend: [],
    backend: [],
    database: [],
    api: [],
    configuration: [],
    integration: [],
    build: [],
  };

  for (const f of findings) {
    const c = getFindingCategory(f);
    groups[c].push(f);
  }

  return groups;
}

/**
 * Count findings per category.
 */
export function countFindingsByCategory(findings: Finding[]): Record<FindingCategory, number> {
  const counts: Record<FindingCategory, number> = {
    frontend: 0,
    backend: 0,
    database: 0,
    api: 0,
    configuration: 0,
    integration: 0,
    build: 0,
  };

  for (const f of findings) {
    const c = getFindingCategory(f);
    counts[c] += 1;
  }

  return counts;
}
