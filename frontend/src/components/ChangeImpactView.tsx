import { useState, useEffect } from 'react';
import {
  GitBranch,
  GitCommit,
  AlertTriangle,
  ShieldAlert,
  FileCode,
  RefreshCw,
  Info,
} from 'lucide-react';
import type { ChangeImpactReport } from '../types';
import { getChangeImpact } from '../api';
import { RecommendedTests } from './RecommendedTests';

interface ChangeImpactViewProps {
  projectPath: string;
}

export function ChangeImpactView({ projectPath }: ChangeImpactViewProps) {
  const [report, setReport] = useState<ChangeImpactReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [baseRef, setBaseRef] = useState('');

  async function loadImpact(refToUse?: string) {
    if (!projectPath) return;
    setLoading(true);
    setError('');
    try {
      const data = await getChangeImpact(projectPath, refToUse || baseRef || undefined);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze change impact.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadImpact();
  }, [projectPath]);

  return (
    <div className="impact-view-container" style={{ padding: '24px 0', maxWidth: 1200, margin: '0 auto' }}>
      {/* Header & Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 10 }}>
            <GitBranch size={22} style={{ color: '#00f0ff' }} /> Git Change Impact Analysis
          </h2>
          <p style={{ margin: '4px 0 0 0', color: '#94a3b8', fontSize: '0.85rem' }}>
            Traces code modifications to routes, callers, schema models, and candidate propagation pathways
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div className="impact-input-wrap" style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-card, #0f172a)', border: '1px solid var(--border-color, #334155)', borderRadius: 6, padding: '4px 10px' }}>
            <GitCommit size={14} style={{ color: 'var(--text-muted, #94a3b8)', marginRight: 6 }} />
            <input
              type="text"
              placeholder="Base branch / ref (optional)"
              value={baseRef}
              onChange={(e) => setBaseRef(e.target.value)}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-primary, #f8fafc)', fontSize: '0.85rem', outline: 'none', width: 170 }}
            />
          </div>
          <button
            type="button"
            className="btn-history-rescan"
            onClick={() => void loadImpact()}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={14} className={loading ? 'spinner' : ''} />
            {loading ? 'Analyzing...' : 'Refresh Impact'}
          </button>
        </div>
      </div>

      {error && (
        <div className="error" style={{ marginBottom: 20 }}>
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {report && (
        <>
          {/* Git Status / Availability Banner */}
          {!report.git_available || !report.is_git_repo ? (
            <div style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)', borderRadius: 8, padding: 16, marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#fbbf24', fontWeight: 600, marginBottom: 4 }}>
                <Info size={18} /> Git Analysis Fallback Active
              </div>
              <div style={{ color: '#cbd5e1', fontSize: '0.9rem' }}>
                {report.risk_summary || 'Target project is not a Git repository or Git is not available in PATH.'}
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14, marginBottom: 24 }}>
              <div className="metric" style={{ borderColor: report.risk_level === 'high' ? 'rgba(244, 63, 94, 0.4)' : report.risk_level === 'medium' ? 'rgba(251, 191, 36, 0.4)' : 'rgba(52, 211, 153, 0.4)' }}>
                <span>OVERALL RISK LEVEL</span>
                <b style={{ color: report.risk_level === 'high' ? '#f43f5e' : report.risk_level === 'medium' ? '#fbbf24' : '#34d399', textTransform: 'uppercase' }}>
                  {report.risk_level} RISK
                </b>
                <small>{report.risk_summary}</small>
              </div>
              <div className="metric">
                <span>CHANGED FILES</span>
                <b>{report.changed_files.length}</b>
                <small>Branch: <code>{report.branch || 'HEAD'}</code></small>
              </div>
              <div className="metric">
                <span>AFFECTED ROUTES</span>
                <b>{report.affected_routes.length}</b>
                <small>Backend endpoints</small>
              </div>
              <div className="metric">
                <span>DOWNSTREAM CALLS</span>
                <b>{report.affected_calls.length}</b>
                <small>Frontend caller sites</small>
              </div>
            </div>
          )}

          {/* Uncertainty Guarantee Banner */}
          <div style={{ background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: 8, padding: '12px 16px', marginBottom: 24, display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <Info size={18} style={{ color: '#38bdf8', flexShrink: 0, marginTop: 2 }} />
            <div>
              <b style={{ color: '#38bdf8', fontSize: '0.88rem' }}>Static Impact Propagation Guarantee</b>
              <p style={{ margin: '4px 0 0 0', color: '#94a3b8', fontSize: '0.82rem' }}>
                {report.uncertainty_note}
              </p>
            </div>
          </div>

          {/* Candidate Contract Risks */}
          {report.broken_contract_risks.length > 0 && (
            <div style={{ marginBottom: 28 }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldAlert size={18} style={{ color: '#f43f5e' }} /> Candidate Contract Propagation Risks ({report.broken_contract_risks.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {report.broken_contract_risks.map((risk, idx) => (
                  <div key={idx} className="impact-risk-card" style={{ background: 'var(--bg-card, #0b1320)', border: '1px solid var(--border-color, #1e293b)', borderRadius: 8, padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <b style={{ fontSize: '0.95rem', color: 'var(--text-primary, #f1f5f9)' }}>{risk.title}</b>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        background: risk.risk_level === 'high' ? 'rgba(244, 63, 94, 0.15)' : 'rgba(251, 191, 36, 0.15)',
                        color: risk.risk_level === 'high' ? '#f43f5e' : '#fbbf24',
                        border: `1px solid ${risk.risk_level === 'high' ? 'rgba(244, 63, 94, 0.3)' : 'rgba(251, 191, 36, 0.3)'}`
                      }}>
                        {risk.risk_level} RISK
                      </span>
                    </div>
                    <p style={{ margin: '0 0 10px 0', color: 'var(--text-secondary, #cbd5e1)', fontSize: '0.86rem' }}>{risk.potential_impact}</p>
                    <div style={{ background: 'rgba(56, 189, 248, 0.08)', borderRadius: 6, padding: '8px 12px', fontSize: '0.8rem', color: 'var(--text-muted, #94a3b8)', fontStyle: 'italic', marginBottom: 10 }}>
                      ℹ️ {risk.uncertainty_note}
                    </div>
                    {risk.affected_endpoints.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted, #64748b)', fontWeight: 600 }}>AFFECTED ENDPOINTS:</span>
                        {risk.affected_endpoints.map((ep, i) => (
                          <code key={i} style={{ background: 'var(--code-bg, #1e293b)', color: '#0284c7', padding: '2px 6px', borderRadius: 4, fontSize: '0.75rem' }}>
                            {ep}
                          </code>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Changed Files Table */}
          <div style={{ marginBottom: 28 }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileCode size={18} style={{ color: '#00f0ff' }} /> Changed Files ({report.changed_files.length})
            </h3>
            {report.changed_files.length === 0 ? (
              <div style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.9rem', fontStyle: 'italic', padding: '12px 0' }}>
                No modified or uncommitted files detected in working directory.
              </div>
            ) : (
              <div className="impact-table-wrap" style={{ background: 'var(--bg-card, #0b1320)', border: '1px solid var(--border-color, #1e293b)', borderRadius: 8, overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-secondary, #0f172a)', borderBottom: '1px solid var(--border-color, #1e293b)', color: 'var(--text-muted, #94a3b8)' }}>
                      <th style={{ padding: '10px 14px' }}>Status</th>
                      <th style={{ padding: '10px 14px' }}>Path</th>
                      <th style={{ padding: '10px 14px' }}>Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.changed_files.map((cf, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-color, #1e293b)' }}>
                        <td style={{ padding: '10px 14px', width: 110 }}>
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: 4,
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            background: cf.status === 'modified' ? 'rgba(56, 189, 248, 0.15)' : cf.status === 'added' ? 'rgba(52, 211, 153, 0.15)' : cf.status === 'deleted' ? 'rgba(244, 63, 94, 0.15)' : 'rgba(148, 163, 184, 0.15)',
                            color: cf.status === 'modified' ? '#38bdf8' : cf.status === 'added' ? '#34d399' : cf.status === 'deleted' ? '#f43f5e' : '#94a3b8',
                          }}>
                            {cf.status}
                          </span>
                        </td>
                        <td style={{ padding: '10px 14px', color: '#f1f5f9', fontFamily: 'monospace' }}>
                          {cf.path}
                          {cf.old_path && <span style={{ color: '#64748b' }}> (was {cf.old_path})</span>}
                        </td>
                        <td style={{ padding: '10px 14px', width: 120 }}>
                          <span className={`badge-cat-${cf.role}`} style={{ padding: '2px 8px', borderRadius: 4, fontSize: '0.72rem', textTransform: 'capitalize' }}>
                            {cf.role}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Suggested Tests / Targeted Test Selection */}
          {report.suggested_tests.length > 0 && (
            <div style={{ marginBottom: 28 }}>
              <RecommendedTests
                suggestedTests={report.suggested_tests}
                changedFilesCount={report.changed_files.length}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
