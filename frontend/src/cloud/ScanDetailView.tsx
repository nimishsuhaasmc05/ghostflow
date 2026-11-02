import { useState } from 'react';
import {
  ArrowLeft,
  Layers,
  Network,
  Sparkles,
} from 'lucide-react';
import type { CloudScanDetail } from './types';
import type { Finding } from '../types';
import { GraphView } from '../GraphView';

interface ScanDetailViewProps {
  scan: CloudScanDetail;
  projectName: string;
  onBack: () => void;
}

export function ScanDetailView({ scan, projectName, onBack }: ScanDetailViewProps) {
  const [activeTab, setActiveTab] = useState<'findings' | 'root_causes' | 'graph'>('findings');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(
    scan.findings.length > 0 ? scan.findings[0] : null
  );
  const [searchQuery, setSearchQuery] = useState('');

  const filteredFindings = scan.findings.filter((f) => {
    const matchesSev = severityFilter === 'all' || f.severity === severityFilter;
    const matchesQuery =
      f.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.rule_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.message.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesSev && matchesQuery;
  });

  return (
    <div className="cloud-workspace-container" style={{ padding: '2rem', maxWidth: '1300px', margin: '0 auto' }}>
      {/* Header bar */}
      <div style={{ marginBottom: '1.5rem' }}>
        <button
          onClick={onBack}
          className="btn btn-secondary btn-sm"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.75rem' }}
        >
          <ArrowLeft size={14} /> Back to {projectName}
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <h1 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>Scan: {scan.scan_id}</h1>
              <span className="badge badge-neutral">{scan.status}</span>
              {scan.scanner_version && (
                <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>
                  v{scan.scanner_version}
                </span>
              )}
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '0.35rem', display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
              <span>Target: <code>{scan.project_path}</code></span>
              <span>Executed: {new Date(scan.created_at).toLocaleString()}</span>
              {scan.duration_ms && <span>Duration: {(scan.duration_ms / 1000).toFixed(1)}s</span>}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <span className="badge badge-danger" style={{ fontSize: '0.8rem', padding: '0.3rem 0.6rem' }}>
              {scan.high_count} High
            </span>
            <span className="badge badge-warning" style={{ fontSize: '0.8rem', padding: '0.3rem 0.6rem' }}>
              {scan.medium_count} Med
            </span>
            <span className="badge badge-info" style={{ fontSize: '0.8rem', padding: '0.3rem 0.6rem' }}>
              {scan.low_count} Low
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', marginBottom: '1.5rem' }}>
        <button
          onClick={() => setActiveTab('findings')}
          className={`tab-btn ${activeTab === 'findings' ? 'active' : ''}`}
          style={{
            padding: '0.6rem 1rem',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'findings' ? '2px solid var(--accent-lime)' : '2px solid transparent',
            color: activeTab === 'findings' ? 'var(--accent-lime)' : 'var(--text-muted)',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <Layers size={15} />
          Findings ({scan.findings.length})
        </button>

        <button
          onClick={() => setActiveTab('root_causes')}
          className={`tab-btn ${activeTab === 'root_causes' ? 'active' : ''}`}
          style={{
            padding: '0.6rem 1rem',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'root_causes' ? '2px solid var(--accent-lime)' : '2px solid transparent',
            color: activeTab === 'root_causes' ? 'var(--accent-lime)' : 'var(--text-muted)',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <Sparkles size={15} />
          Root Causes ({scan.root_causes.length})
        </button>

        <button
          onClick={() => setActiveTab('graph')}
          className={`tab-btn ${activeTab === 'graph' ? 'active' : ''}`}
          style={{
            padding: '0.6rem 1rem',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'graph' ? '2px solid var(--accent-lime)' : '2px solid transparent',
            color: activeTab === 'graph' ? 'var(--accent-lime)' : 'var(--text-muted)',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <Network size={15} />
          Dependency Graph {scan.graph && scan.graph.nodes ? `(${scan.graph.nodes.length})` : ''}
        </button>
      </div>

      {/* Tab 1: Findings Split View */}
      {activeTab === 'findings' && (
        <div>
          {/* Filter Bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              {(['all', 'high', 'medium', 'low'] as const).map((sev) => (
                <button
                  key={sev}
                  onClick={() => setSeverityFilter(sev)}
                  className={`btn btn-sm ${severityFilter === sev ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ textTransform: 'capitalize' }}
                >
                  {sev}
                </button>
              ))}
            </div>

            <input
              type="text"
              placeholder="Filter findings..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="form-input"
              style={{ width: '240px', padding: '0.35rem 0.75rem', fontSize: '0.85rem' }}
            />
          </div>

          {filteredFindings.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', background: 'var(--bg-card)', borderRadius: '8px' }}>
              No findings match your filter criteria.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) minmax(380px, 1.4fr)', gap: '1.25rem' }}>
              {/* Findings List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '700px', overflowY: 'auto' }}>
                {filteredFindings.map((f) => {
                  const isSelected = selectedFinding?.id === f.id;
                  return (
                    <div
                      key={f.id}
                      onClick={() => setSelectedFinding(f)}
                      style={{
                        padding: '0.85rem 1rem',
                        borderRadius: '6px',
                        border: isSelected ? '1px solid var(--accent-lime)' : '1px solid var(--border-color)',
                        background: isSelected ? 'rgba(185, 243, 107, 0.08)' : 'var(--bg-card)',
                        cursor: 'pointer',
                        transition: 'border-color 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                        <code style={{ fontSize: '0.75rem', color: 'var(--accent-lime)' }}>{f.rule_id}</code>
                        <span
                          className={`badge ${
                            f.severity === 'high'
                              ? 'badge-danger'
                              : f.severity === 'medium'
                              ? 'badge-warning'
                              : 'badge-info'
                          }`}
                          style={{ fontSize: '0.65rem' }}
                        >
                          {f.severity}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
                        {f.title}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {f.message}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Inspector Panel */}
              {selectedFinding ? (
                <div
                  className="card"
                  style={{
                    padding: '1.5rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-card)',
                    maxHeight: '700px',
                    overflowY: 'auto',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                    <div>
                      <code style={{ fontSize: '0.8rem', color: 'var(--accent-lime)' }}>{selectedFinding.rule_id}</code>
                      <h3 style={{ fontSize: '1.15rem', fontWeight: 600, margin: '0.25rem 0', color: 'var(--text-primary)' }}>
                        {selectedFinding.title}
                      </h3>
                    </div>
                    <span
                      className={`badge ${
                        selectedFinding.severity === 'high'
                          ? 'badge-danger'
                          : selectedFinding.severity === 'medium'
                          ? 'badge-warning'
                          : 'badge-info'
                      }`}
                    >
                      {selectedFinding.severity} ({(selectedFinding.confidence * 100).toFixed(0)}% conf)
                    </span>
                  </div>

                  <div style={{ marginBottom: '1rem' }}>
                    <h4 style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 0.35rem' }}>Description</h4>
                    <p style={{ fontSize: '0.9rem', color: 'var(--text-primary)', margin: 0, lineHeight: 1.5 }}>
                      {selectedFinding.message}
                    </p>
                  </div>

                  <div style={{ marginBottom: '1.25rem' }}>
                    <h4 style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 0.35rem' }}>Recommendation</h4>
                    <p style={{ fontSize: '0.9rem', color: 'var(--accent-lime)', margin: 0, lineHeight: 1.5 }}>
                      {selectedFinding.recommendation}
                    </p>
                  </div>

                  {selectedFinding.evidence && selectedFinding.evidence.length > 0 && (
                    <div>
                      <h4 style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 0.5rem' }}>Evidence Snippets</h4>
                      {selectedFinding.evidence.map((ev, idx) => (
                        <div
                          key={idx}
                          style={{
                            marginBottom: '0.75rem',
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '6px',
                            overflow: 'hidden',
                          }}
                        >
                          <div style={{ padding: '0.4rem 0.75rem', background: 'rgba(255,255,255,0.03)', borderBottom: '1px solid var(--border-color)', fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                            <span><b>Role:</b> {ev.role}</span>
                            <span>{ev.file}:{ev.line}</span>
                          </div>
                          <pre style={{ margin: 0, padding: '0.75rem', fontSize: '0.8rem', color: 'var(--accent-lime)', overflowX: 'auto', fontFamily: 'monospace' }}>
                            {ev.source}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Select a finding to inspect contract drift evidence
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Root Causes */}
      {activeTab === 'root_causes' && (
        <div>
          {scan.root_causes.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', background: 'var(--bg-card)', borderRadius: '8px' }}>
              No root causes identified for this scan run.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {scan.root_causes.map((rc) => (
                <div
                  key={rc.id}
                  className="card"
                  style={{
                    padding: '1.25rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-card)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span className="badge badge-primary">{rc.state}</span>
                      <h3 style={{ fontSize: '1.1rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)' }}>{rc.title}</h3>
                    </div>
                    <span className="badge badge-neutral">Order: #{rc.suggested_order}</span>
                  </div>

                  <p style={{ fontSize: '0.9rem', color: 'var(--text-primary)', margin: '0.5rem 0', lineHeight: 1.5 }}>
                    {rc.description}
                  </p>

                  <div style={{ marginTop: '0.75rem', padding: '0.75rem', background: 'var(--bg-subtle)', borderRadius: '6px', borderLeft: '3px solid var(--accent-lime)' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>Recommended Action</div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--accent-lime)' }}>{rc.recommended_action}</div>
                  </div>

                  {rc.finding_ids && rc.finding_ids.length > 0 && (
                    <div style={{ marginTop: '0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Explains {rc.finding_ids.length} downstream finding(s): {rc.finding_ids.join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Graph */}
      {activeTab === 'graph' && (
        <div style={{ height: '650px', background: 'var(--bg-card)', borderRadius: '10px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
          {scan.graph && scan.graph.nodes.length > 0 ? (
            <GraphView
              graph={{
                nodes: scan.graph.nodes.map((n) => ({
                  id: String(n.id),
                  type: (n.type as any) || 'frontend_call',
                  label: String(n.label || n.id),
                  role: (n.role as any) || 'shared',
                  metadata: n.metadata || {},
                  position: n.position || { x: 0, y: 0 },
                })),
                edges: scan.graph.edges.map((e) => ({
                  id: String(e.id),
                  source: String(e.source),
                  target: String(e.target),
                  type: (e.type as any) || 'calls_route',
                  is_mismatch: Boolean(e.is_mismatch),
                  metadata: e.metadata || {},
                })),
              }}
              selectedNode={null}
              selectedFinding={selectedFinding}
              selectedRootCause={null}
              onSelectNode={() => {}}
              onSelectFinding={(f) => setSelectedFinding(f)}
              findings={scan.findings}
            />
          ) : (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#94a3b8' }}>
              No dependency graph data available for this scan.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
