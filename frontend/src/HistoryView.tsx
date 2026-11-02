import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  FolderSearch,
  GitCompare,
  History,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { compareScanHistory } from './api';
import type { Finding, ScanComparisonResult, ScanHistorySummary } from './types';
import { HealthTimeline } from './components/HealthTimeline';

export interface HistoryViewProps {
  historyList: ScanHistorySummary[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onOpenScan: (scanId: string) => void;
  onDeleteScan: (scanId: string) => void;
  deleteConfirmId: string | null;
  setDeleteConfirmId: (id: string | null) => void;
  onRunDemo: () => void;
  onCompareScans?: (olderId: string, newerId: string) => Promise<ScanComparisonResult>;
  onSwitchToCloud?: () => void;
}

export function HistoryView({
  historyList,
  loading,
  error,
  onRefresh,
  onOpenScan,
  onDeleteScan,
  deleteConfirmId,
  setDeleteConfirmId,
  onRunDemo,
  onCompareScans,
  onSwitchToCloud,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [storageFilter, setStorageFilter] = useState<'local' | 'cloud'>('local');

  // Comparison State
  const [olderScanId, setOlderScanId] = useState<string>(
    historyList.length > 1 ? historyList[1].scan_id : historyList[0]?.scan_id || ''
  );
  const [newerScanId, setNewerScanId] = useState<string>(historyList[0]?.scan_id || '');
  const [comparisonResult, setComparisonResult] = useState<ScanComparisonResult | null>(null);
  const [compLoading, setCompLoading] = useState(false);
  const [compError, setCompError] = useState('');
  const [compTab, setCompTab] = useState<'all' | 'resolved' | 'existing' | 'new'>('all');
  const [expandedFindingId, setExpandedFindingId] = useState<string | null>(null);

  const filtered = historyList.filter(
    (item) =>
      item.project_path.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.scan_id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  async function handleExecuteCompare() {
    if (!olderScanId || !newerScanId) return;
    setCompLoading(true);
    setCompError('');
    try {
      const compareFn = onCompareScans || compareScanHistory;
      const result = await compareFn(olderScanId, newerScanId);
      setComparisonResult(result);
      setCompTab('all');
      setExpandedFindingId(null);
    } catch (err) {
      setCompError(err instanceof Error ? err.message : 'Failed to compare scans');
    } finally {
      setCompLoading(false);
    }
  }

  // If a comparison result is active, render the Comparison Dashboard
  if (comparisonResult) {
    const {
      older_scan_id,
      older_timestamp,
      older_project_path,
      newer_scan_id,
      newer_timestamp,
      newer_project_path,
      different_projects,
      older_findings_count,
      newer_findings_count,
      resolved_count,
      still_existing_count,
      new_count,
      older_severity,
      newer_severity,
      resolved_findings,
      still_existing_findings,
      new_findings,
      identity_changes,
    } = comparisonResult;

    const netDelta = newer_findings_count - older_findings_count;
    const netDeltaText = netDelta > 0 ? `+${netDelta}` : `${netDelta}`;

    const displayedFindings: { finding: Finding; group: 'resolved' | 'existing' | 'new' }[] = [];
    if (compTab === 'all' || compTab === 'resolved') {
      resolved_findings.forEach((f) => displayedFindings.push({ finding: f, group: 'resolved' }));
    }
    if (compTab === 'all' || compTab === 'existing') {
      still_existing_findings.forEach((f) => displayedFindings.push({ finding: f, group: 'existing' }));
    }
    if (compTab === 'all' || compTab === 'new') {
      new_findings.forEach((f) => displayedFindings.push({ finding: f, group: 'new' }));
    }

    return (
      <div className="comparison-view" data-testid="comparison-view">
        <div className="comparison-topbar">
          <div>
            <h2>Historical Scan Comparison</h2>
            <p style={{ margin: '4px 0 0', fontSize: 11, color: '#8898aa' }}>
              Contract diff analysis between baseline and target scan archives
            </p>
          </div>
          <button
            className="btn-history-back"
            onClick={() => setComparisonResult(null)}
            aria-label="Back to history list"
          >
            <ArrowLeft size={14} /> Back to all scans
          </button>
        </div>

        {different_projects && (
          <div className="cross-project-banner" data-testid="cross-project-banner" role="status">
            <AlertTriangle size={18} />
            <div>
              <b>Cross-Project Comparison</b>
              <p style={{ margin: '3px 0 0' }}>
                Comparing scans from different project roots: <code>{older_project_path}</code> vs{' '}
                <code>{newer_project_path}</code>. Contract issues are normalized across client calls and server routes.
              </p>
            </div>
          </div>
        )}

        {/* Overview side cards */}
        <div className="comparison-overview-grid">
          <div className="compare-side-card older" data-testid="compare-baseline-card">
            <span className="compare-side-badge">BASELINE SCAN (OLDER)</span>
            <h4>{older_scan_id}</h4>
            <div className="compare-side-meta">
              <span>
                <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {new Date(older_timestamp).toLocaleString()}
              </span>
              <span>
                <FolderSearch size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {older_project_path}
              </span>
              <span className="count-badge">{older_findings_count} defects</span>
            </div>
          </div>

          <div className="compare-side-card newer" data-testid="compare-target-card">
            <span className="compare-side-badge">TARGET SCAN (NEWER)</span>
            <h4>{newer_scan_id}</h4>
            <div className="compare-side-meta">
              <span>
                <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {new Date(newer_timestamp).toLocaleString()}
              </span>
              <span>
                <FolderSearch size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {newer_project_path}
              </span>
              <span className="count-badge">{newer_findings_count} defects</span>
            </div>
          </div>
        </div>

        {/* Summary metric cards */}
        <div className="comparison-metrics">
          <div className="comp-metric resolved">
            <span>RESOLVED DEFECTS</span>
            <b>{resolved_count}</b>
            <small>Fixed in newer scan</small>
          </div>
          <div className="comp-metric existing">
            <span>STILL EXISTING</span>
            <b>{still_existing_count}</b>
            <small>Persist in newer scan</small>
          </div>
          <div className="comp-metric new">
            <span>NEW DEFECTS</span>
            <b>{new_count}</b>
            <small>Introduced regressions</small>
          </div>
          <div className="comp-metric net">
            <span>NET CHANGE</span>
            <b>{netDeltaText}</b>
            <small>
              {older_findings_count} → {newer_findings_count} defects
            </small>
          </div>
        </div>

        {/* Severity delta strip */}
        <div className="severity-delta-strip" data-testid="severity-deltas">
          <span style={{ fontSize: 10, color: '#8898aa', fontWeight: 600 }}>SEVERITY CHANGES:</span>
          <div className="severity-delta-item">
            <span>High:</span>
            <b>
              {older_severity.high} → {newer_severity.high} (
              {newer_severity.high - older_severity.high >= 0 ? '+' : ''}
              {newer_severity.high - older_severity.high})
            </b>
          </div>
          <div className="severity-delta-item">
            <span>Medium:</span>
            <b>
              {older_severity.medium} → {newer_severity.medium} (
              {newer_severity.medium - older_severity.medium >= 0 ? '+' : ''}
              {newer_severity.medium - older_severity.medium})
            </b>
          </div>
          <div className="severity-delta-item">
            <span>Low:</span>
            <b>
              {older_severity.low} → {newer_severity.low} (
              {newer_severity.low - older_severity.low >= 0 ? '+' : ''}
              {newer_severity.low - older_severity.low})
            </b>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="comparison-tabs" role="tablist" aria-label="Comparison category filter">
          <button
            role="tab"
            aria-selected={compTab === 'all'}
            className={`comp-tab ${compTab === 'all' ? 'active' : ''}`}
            onClick={() => setCompTab('all')}
          >
            All Changes <span className="comp-tab-badge">{resolved_count + still_existing_count + new_count}</span>
          </button>
          <button
            role="tab"
            aria-selected={compTab === 'resolved'}
            className={`comp-tab ${compTab === 'resolved' ? 'active' : ''}`}
            onClick={() => setCompTab('resolved')}
          >
            Resolved <span className="comp-tab-badge resolved">{resolved_count}</span>
          </button>
          <button
            role="tab"
            aria-selected={compTab === 'existing'}
            className={`comp-tab ${compTab === 'existing' ? 'active' : ''}`}
            onClick={() => setCompTab('existing')}
          >
            Still Existing <span className="comp-tab-badge existing">{still_existing_count}</span>
          </button>
          <button
            role="tab"
            aria-selected={compTab === 'new'}
            className={`comp-tab ${compTab === 'new' ? 'active' : ''}`}
            onClick={() => setCompTab('new')}
          >
            New <span className="comp-tab-badge new">{new_count}</span>
          </button>
        </div>

        {/* Finding List */}
        {displayedFindings.length === 0 ? (
          <div className="empty" data-testid="comp-empty-group">
            <Sparkles size={24} />
            <b>No findings in this category</b>
            <span>The selected category contains zero contract issues.</span>
          </div>
        ) : (
          <div className="history-list" data-testid="comparison-findings-list">
            {displayedFindings.map(({ finding, group }) => {
              const isExpanded = expandedFindingId === finding.id;
              const identityChange = identity_changes.find(
                (ic) => ic.new_id === finding.id || ic.old_id === finding.id
              );

              return (
                <div
                  key={`${group}-${finding.id}`}
                  className="comp-finding-card"
                  data-testid={`comp-finding-${finding.id}`}
                >
                  <div className="comp-finding-head">
                    <span className={`comp-group-pill ${group}`}>{group}</span>
                    <span className="count-badge">{finding.rule_id}</span>
                    <span className={`severity ${finding.severity}`}>{finding.severity}</span>
                    <span style={{ fontSize: 11, color: '#7e8f9f', fontFamily: 'DM Mono' }}>{finding.id}</span>
                    <button
                      className="btn-history-back"
                      style={{ marginLeft: 'auto', padding: '4px 8px', fontSize: 10 }}
                      onClick={() => setExpandedFindingId(isExpanded ? null : finding.id)}
                      aria-label={`${isExpanded ? 'Hide' : 'Inspect'} details for ${finding.id}`}
                    >
                      {isExpanded ? (
                        <>
                          Hide <ChevronUp size={12} />
                        </>
                      ) : (
                        <>
                          Details <ChevronDown size={12} />
                        </>
                      )}
                    </button>
                  </div>

                  <b style={{ fontSize: 13, color: '#e0ebf6' }}>{finding.title}</b>
                  <p style={{ margin: '2px 0 6px', fontSize: 11, color: '#8d9cae', lineHeight: 1.5 }}>
                    {finding.message}
                  </p>

                  {identityChange && (
                    <div className="comp-identity-change" data-testid="identity-change-note">
                      <Sparkles size={13} />
                      <div>
                        <b>Identity shift tracked:</b> {identityChange.reason}
                      </div>
                    </div>
                  )}

                  {isExpanded && (
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="recommendation">
                        <div className="guidance-title">
                          <Sparkles size={13} /> Recommendation
                        </div>
                        {finding.recommendation}
                      </div>

                      {finding.evidence.map((ev, i) => (
                        <div key={i} className="evidence">
                          <div className="evidence-top">
                            <span className={ev.role}>{ev.role} source</span>
                            <code>
                              {ev.file}:{ev.line}
                            </code>
                          </div>
                          <pre>{ev.source}</pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="history-view" data-testid="history-view">
      <div className="history-header">
        <div>
          <h2>Scan History & Archives</h2>
          <p>Local SQLite persistent archive of previous API contract scans and graph models</p>
        </div>
        <button
          className="btn-recheck"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh scan history"
        >
          <RefreshCw size={14} className={loading ? 'spinner' : ''} /> Refresh
        </button>
      </div>

      {/* Project Health Timeline */}
      <HealthTimeline
        historyList={filtered}
        onSelectScan={onOpenScan}
        onCompareScans={(older, newer) => {
          setOlderScanId(older);
          setNewerScanId(newer);
        }}
      />

      {/* Comparison Selector Bar */}
      {historyList.length >= 2 && (
        <div className="comparison-bar" data-testid="comparison-selector-bar">
          <div className="comparison-bar-title">
            <GitCompare size={16} />
            <span>Compare Historical Scans</span>
          </div>

          <div className="comparison-selects">
            <div className="comparison-select-group">
              <label htmlFor="compare-older-select">Baseline (Older):</label>
              <select
                id="compare-older-select"
                aria-label="Select baseline scan"
                className="comparison-select"
                value={olderScanId}
                onChange={(e) => setOlderScanId(e.target.value)}
              >
                {historyList.map((item) => (
                  <option key={item.scan_id} value={item.scan_id}>
                    {new Date(item.timestamp).toLocaleDateString()} · {item.scan_id.slice(-8)} ({item.findings_count} defects)
                  </option>
                ))}
              </select>
            </div>

            <div className="comparison-select-group">
              <label htmlFor="compare-newer-select">Target (Newer):</label>
              <select
                id="compare-newer-select"
                aria-label="Select target scan"
                className="comparison-select"
                value={newerScanId}
                onChange={(e) => setNewerScanId(e.target.value)}
              >
                {historyList.map((item) => (
                  <option key={item.scan_id} value={item.scan_id}>
                    {new Date(item.timestamp).toLocaleDateString()} · {item.scan_id.slice(-8)} ({item.findings_count} defects)
                  </option>
                ))}
              </select>
            </div>

            <button
              className="btn-compare-action"
              onClick={handleExecuteCompare}
              disabled={compLoading || !olderScanId || !newerScanId}
              aria-label="Compare selected scans"
            >
              <GitCompare size={14} className={compLoading ? 'spinner' : ''} />
              {compLoading ? 'Comparing…' : 'Compare Scans'}
            </button>
          </div>
        </div>
      )}

      <div className="history-storage-tabs">
        <button
          type="button"
          className={`history-tab-btn ${storageFilter === 'local' ? 'active' : ''}`}
          onClick={() => setStorageFilter('local')}
        >
          <FolderSearch size={14} /> Local Scans (Offline SQLite)
          <span className="history-count-badge">{historyList.length}</span>
        </button>
        <button
          type="button"
          className={`history-tab-btn ${storageFilter === 'cloud' ? 'active' : ''}`}
          onClick={() => {
            if (onSwitchToCloud) {
              onSwitchToCloud();
            } else {
              setStorageFilter('cloud');
            }
          }}
        >
          <Cloud size={14} /> Cloud Workspace Scans (PostgreSQL)
        </button>
      </div>

      <div className="history-search">
        <input
          type="text"
          placeholder="Filter history by project path or scan ID..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Filter scan history"
        />
      </div>

      {compError && (
        <div className="error" role="alert" data-testid="comparison-error">
          <AlertTriangle size={16} />
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>
              <b>Comparison Error:</b> {compError}
            </span>
            <button
              onClick={handleExecuteCompare}
              style={{
                background: 'none',
                border: 'none',
                textDecoration: 'underline',
                color: '#ffc1b6',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="error" role="alert">
          <AlertTriangle size={16} />
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>
              <b>Error loading history:</b> {error}
            </span>
            <button
              onClick={onRefresh}
              style={{
                background: 'none',
                border: 'none',
                textDecoration: 'underline',
                color: '#ffc1b6',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {loading && historyList.length === 0 ? (
        <div className="empty" data-testid="history-loading">
          <div className="spinner" />
          <b>Loading scan history...</b>
          <span>Connecting to local SQLite database</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty" data-testid="history-empty">
          <History size={32} />
          <b>{searchQuery ? 'No matching scan records' : 'No scan history recorded yet'}</b>
          <span>
            {searchQuery
              ? `No scans found matching "${searchQuery}".`
              : 'Every successful scan automatically persists to local history for instant retrieval.'}
          </span>
          {!searchQuery && (
            <button className="btn-apply" style={{ marginTop: 14 }} onClick={onRunDemo}>
              Run demo scan to start
            </button>
          )}
        </div>
      ) : (
        <div className="history-list" data-testid="history-list">
          {filtered.map((item) => {
            const hasDefects = item.findings_count > 0;
            const dateStr = new Date(item.timestamp).toLocaleString();
            return (
              <div
                key={item.scan_id}
                className="history-card"
                data-testid={`history-item-${item.scan_id}`}
              >
                <div className="history-card-main">
                  <div className="history-card-top">
                    <span className="history-timestamp">
                      <Clock size={13} /> {dateStr}
                    </span>
                    <span className="badge-local-storage">SQLite Local Storage</span>
                    <span className="history-id">{item.scan_id}</span>
                  </div>

                  <div className="history-project">
                    <FolderSearch size={14} />
                    <span>{item.project_path}</span>
                  </div>

                  <div className="history-card-stats">
                    <span className={`history-count-badge ${hasDefects ? 'has-defects' : 'clean'}`}>
                      {hasDefects ? `${item.findings_count} defects` : 'Clean contract'}
                    </span>
                    {item.high_count > 0 && (
                      <span className="severity high">{item.high_count} HIGH</span>
                    )}
                    {item.medium_count > 0 && (
                      <span className="severity medium">{item.medium_count} MEDIUM</span>
                    )}
                    {item.low_count > 0 && (
                      <span className="severity low">{item.low_count} LOW</span>
                    )}
                    <span className="history-stat-routes">
                      {item.frontend_calls} client calls · {item.backend_routes} server routes
                    </span>
                  </div>
                </div>

                <div className="history-card-actions">
                  <button
                    className="btn-open-archive"
                    onClick={() => onOpenScan(item.scan_id)}
                    aria-label={`Open scan ${item.scan_id}`}
                  >
                    <Archive size={14} /> Open archive
                  </button>

                  <button
                    className="btn-history-back"
                    style={{ padding: '7px 11px', fontSize: 10 }}
                    onClick={() => {
                      setOlderScanId(item.scan_id);
                      if (historyList.length > 0 && historyList[0].scan_id !== item.scan_id) {
                        setNewerScanId(historyList[0].scan_id);
                      }
                    }}
                    title="Set as baseline scan"
                    aria-label={`Set baseline ${item.scan_id}`}
                  >
                    <GitCompare size={13} />
                  </button>

                  {deleteConfirmId === item.scan_id ? (
                    <div className="history-delete-confirm">
                      <span>Delete?</span>
                      <button
                        className="btn-confirm-delete"
                        onClick={() => onDeleteScan(item.scan_id)}
                        aria-label="Confirm delete"
                      >
                        Yes
                      </button>
                      <button
                        className="btn-cancel-delete"
                        onClick={() => setDeleteConfirmId(null)}
                        aria-label="Cancel delete"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      className="btn-delete-entry"
                      onClick={() => setDeleteConfirmId(item.scan_id)}
                      title="Delete scan entry"
                      aria-label={`Delete scan ${item.scan_id}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
