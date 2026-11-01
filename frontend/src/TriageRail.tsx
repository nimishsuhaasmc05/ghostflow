import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  Info,
  Search,
} from 'lucide-react';
import type { Finding, FindingCategory, OpenApiDisagreement, ScanReport } from './types';
import { CATEGORIES, CATEGORY_ORDER } from './categories';

interface TriageRailProps {
  report: ScanReport;
  filteredFindings: Finding[];
  selectedFinding: Finding | null;
  onSelectFinding: (finding: Finding) => void;
  selectedDisagreement: OpenApiDisagreement | null;
  onSelectDisagreement: (disagreement: OpenApiDisagreement) => void;
  categoryFilter: FindingCategory | 'all';
  setCategoryFilter: (cat: FindingCategory | 'all') => void;
  categoryCounts: Record<FindingCategory, number>;
  filter: 'all' | 'high' | 'medium';
  setFilter: (sev: 'all' | 'high' | 'medium') => void;
  findingGroup: 'source' | 'openapi';
  setFindingGroup: (group: 'source' | 'openapi') => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  highCount: number;
  mediumCount: number;
}

export function TriageRail({
  report,
  filteredFindings,
  selectedFinding,
  onSelectFinding,
  selectedDisagreement,
  onSelectDisagreement,
  categoryFilter,
  setCategoryFilter,
  categoryCounts,
  filter,
  setFilter,
  findingGroup,
  setFindingGroup,
  searchQuery,
  setSearchQuery,
  highCount,
  mediumCount,
}: TriageRailProps) {
  const hasOpenApi =
    report.scan_mode === 'static_and_openapi' ||
    Boolean(report.openapi_disagreements && report.openapi_disagreements.length > 0);

  return (
    <aside className="triage-rail" aria-label="Triage Rail">
      {/* 1. Category Breakdown Matrix */}
      <div className="triage-section">
        <div className="panel-heading">
          <div>
            <h2>Contract findings</h2>
            <p>Verified static mismatches across client & server</p>
          </div>
          <span className="count-badge">
            {findingGroup === 'source' ? filteredFindings.length : (report.openapi_disagreements?.length ?? 0)}
          </span>
        </div>

        <div className="category-matrix-strip" role="region" aria-label="Defects by category">
          {CATEGORY_ORDER.map((catKey) => {
            const meta = CATEGORIES[catKey];
            const count = categoryCounts[catKey];
            const isActive = categoryFilter === catKey;
            return (
              <button
                key={catKey}
                type="button"
                className={`category-card ${count > 0 ? 'has-findings' : ''} ${isActive ? 'active' : ''}`}
                style={{ '--cat-accent': meta.accentColor } as React.CSSProperties}
                onClick={() => setCategoryFilter(isActive ? 'all' : catKey)}
                aria-label={`${meta.label}: ${count} defects`}
              >
                <div className="category-card-top">
                  <span>{meta.shortLabel}</span>
                  <span style={{ color: meta.accentColor }}>●</span>
                </div>
                <div className="category-card-num">{count}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Source vs OpenAPI Tabs */}
      {hasOpenApi && (
        <div className="finding-group-tabs" role="tablist" aria-label="Finding groups">
          <button
            className={`group-tab-btn ${findingGroup === 'source' ? 'active' : ''}`}
            onClick={() => {
              setFindingGroup('source');
              if (filteredFindings.length > 0 && !selectedFinding) {
                onSelectFinding(filteredFindings[0]);
              }
            }}
          >
            <Code2 size={13} />
            <span>Source Code Findings</span>
            <span className="group-badge">{report.findings.length}</span>
          </button>
          <button
            className={`group-tab-btn ${findingGroup === 'openapi' ? 'active openapi' : ''}`}
            onClick={() => {
              setFindingGroup('openapi');
              if (report.openapi_disagreements && report.openapi_disagreements.length > 0 && !selectedDisagreement) {
                onSelectDisagreement(report.openapi_disagreements[0]);
              }
            }}
          >
            <BookOpen size={13} />
            <span>OpenAPI Disagreements</span>
            <span className="group-badge">{report.openapi_disagreements?.length ?? 0}</span>
          </button>
        </div>
      )}

      {/* 3. Search and Severity Filters */}
      <div className="triage-filters">
        <div className="triage-search-wrap">
          <Search size={14} className="search-icon" />
          <input
            type="text"
            className="triage-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search rules, routes, fields..."
            aria-label="Search findings"
          />
          {searchQuery && (
            <button
              type="button"
              className="btn-clear-search"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        <div className="filter-tabs" role="tablist" aria-label="Filter findings">
          <button
            className={`filter-tab ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All <span>{report.findings.length}</span>
          </button>
          <button
            className={`filter-tab ${filter === 'high' ? 'active' : ''}`}
            onClick={() => setFilter('high')}
          >
            High <span>{highCount}</span>
          </button>
          <button
            className={`filter-tab ${filter === 'medium' ? 'active' : ''}`}
            onClick={() => setFilter('medium')}
          >
            Medium <span>{mediumCount}</span>
          </button>
        </div>
      </div>

      {/* 4. Findings List */}
      <div className="triage-list-container">
        {findingGroup === 'openapi' ? (
          <div>
            <div className="openapi-notice-banner" data-testid="openapi-notice-banner">
              <Info size={16} />
              <div>
                <b>Secondary Specification Evidence:</b> Disagreements with <code>{report.openapi_info?.title || 'OpenAPI spec'}</code> (v{report.openapi_info?.version || 'unknown'}). OpenAPI files may lag implementation or represent future revisions. Automated code patches are disabled for specification disagreements to protect source integrity.
              </div>
            </div>

            {(!report.openapi_disagreements || report.openapi_disagreements.length === 0) ? (
              <div className="empty">
                <CheckCircle2 size={24} />
                <b>No specification disagreements</b>
                <span>All extracted frontend calls and backend routes match the OpenAPI specification.</span>
              </div>
            ) : (
              <div className="finding-list">
                {report.openapi_disagreements.map((d) => (
                  <button
                    key={d.id}
                    className={`finding ${selectedDisagreement?.id === d.id ? 'selected' : ''}`}
                    onClick={() => onSelectDisagreement(d)}
                  >
                    <div className={`finding-symbol ${d.severity}`}><BookOpen size={15} /></div>
                    <div className="finding-copy">
                      <div className="finding-meta">
                        <span>{d.rule_id}</span>
                        <span className="category-pill">{d.category}</span>
                        <span className={`severity ${d.severity}`}>{d.severity}</span>
                      </div>
                      <b>{d.title}</b>
                      <p>{d.message}</p>
                      <span className="confidence">{Math.round(d.confidence * 100)}% confidence</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div>
            {filteredFindings.length === 0 ? (
              <div className="empty">
                <CheckCircle2 size={24} />
                <b>No findings in this view</b>
                <span>All extracted contracts matched without defects.</span>
              </div>
            ) : (
              <div className="finding-list">
                {filteredFindings.map((f) => (
                  <button
                    key={f.id}
                    className={`finding ${selectedFinding?.id === f.id ? 'selected' : ''}`}
                    onClick={() => onSelectFinding(f)}
                  >
                    <div className={`finding-symbol ${f.severity}`}><AlertTriangle size={15} /></div>
                    <div className="finding-copy">
                      <div className="finding-meta">
                        <span>{f.rule_id}</span>
                        <span className="category-pill">{f.category || 'contract'}</span>
                        <span className={`severity ${f.severity}`}>{f.severity}</span>
                      </div>
                      <b>{f.title}</b>
                      <p>{f.message}</p>
                      <span className="confidence">{Math.round(f.confidence * 100)}% confidence</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
