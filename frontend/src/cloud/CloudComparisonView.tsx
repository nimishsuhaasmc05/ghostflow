import { useState } from 'react';
import {
  ArrowLeft,
  GitCompare,
} from 'lucide-react';
import type { CloudComparison } from './types';
import type { Finding } from '../types';

interface CloudComparisonViewProps {
  comparison: CloudComparison;
  projectName: string;
  onBack: () => void;
}

export function CloudComparisonView({ comparison, projectName, onBack }: CloudComparisonViewProps) {
  const [activeTab, setActiveTab] = useState<'all' | 'resolved' | 'existing' | 'new'>('all');
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  const data = comparison.comparison_data;
  const resolved = data.resolved_findings || [];
  const existing = data.still_existing_findings || [];
  const newFindings = data.new_findings || [];

  const displayList: { finding: Finding; status: 'resolved' | 'existing' | 'new' }[] = [];
  if (activeTab === 'all' || activeTab === 'resolved') {
    resolved.forEach((f) => displayList.push({ finding: f, status: 'resolved' }));
  }
  if (activeTab === 'all' || activeTab === 'existing') {
    existing.forEach((f) => displayList.push({ finding: f, status: 'existing' }));
  }
  if (activeTab === 'all' || activeTab === 'new') {
    newFindings.forEach((f) => displayList.push({ finding: f, status: 'new' }));
  }

  return (
    <div className="cloud-workspace-container" style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <GitCompare className="text-primary" size={24} />
              <h1 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>Contract Drift Comparison</h1>
            </div>
            <div style={{ color: '#94a3b8', fontSize: '0.85rem', marginTop: '0.35rem' }}>
              Base: <code>{data.older_scan_id}</code> &rarr; Target: <code>{data.newer_scan_id}</code>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <div className="badge badge-success" style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}>
              {comparison.resolved_findings_count} Resolved
            </div>
            <div className="badge badge-warning" style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}>
              {comparison.unresolved_findings_count} Existing
            </div>
            <div className="badge badge-danger" style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}>
              {comparison.new_findings_count} New Drift
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', marginBottom: '1.5rem' }}>
        <button
          onClick={() => setActiveTab('all')}
          className={`tab-btn ${activeTab === 'all' ? 'active' : ''}`}
          style={{
            padding: '0.5rem 1rem',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'all' ? '2px solid var(--accent-lime)' : '2px solid transparent',
            color: activeTab === 'all' ? 'var(--accent-lime)' : 'var(--text-muted)',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          All ({resolved.length + existing.length + newFindings.length})
        </button>
        <button
          onClick={() => setActiveTab('resolved')}
          className={`tab-btn ${activeTab === 'resolved' ? 'active' : ''}`}
          style={{
            padding: '0.5rem 1rem',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'resolved' ? '2px solid #22c55e' : '2px solid transparent',
            color: activeTab === 'resolved' ? '#22c55e' : 'var(--text-muted)',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Resolved ({resolved.length})
        </button>
        <button
          onClick={() => setActiveTab('existing')}
          className={`tab-btn ${activeTab === 'existing' ? 'active' : ''}`}
          style={{
            padding: '0.5rem 1rem',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'existing' ? '2px solid #eab308' : '2px solid transparent',
            color: activeTab === 'existing' ? '#eab308' : 'var(--text-muted)',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Persistent ({existing.length})
        </button>
        <button
          onClick={() => setActiveTab('new')}
          className={`tab-btn ${activeTab === 'new' ? 'active' : ''}`}
          style={{
            padding: '0.5rem 1rem',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'new' ? '2px solid #ef4444' : '2px solid transparent',
            color: activeTab === 'new' ? '#ef4444' : 'var(--text-muted)',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Introduced ({newFindings.length})
        </button>
      </div>

      {/* Comparison List & Inspector */}
      {displayList.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', background: 'var(--bg-card)', borderRadius: '8px' }}>
          No findings in this category.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(340px, 1fr) minmax(380px, 1.4fr)', gap: '1.25rem' }}>
          {/* Findings List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '700px', overflowY: 'auto' }}>
            {displayList.map(({ finding, status }) => {
              const isSelected = selectedFinding?.id === finding.id;
              return (
                <div
                  key={`${status}-${finding.id}`}
                  onClick={() => setSelectedFinding(finding)}
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: '6px',
                    border: isSelected ? '1px solid var(--accent-lime)' : '1px solid var(--border-color)',
                    background: isSelected ? 'rgba(185, 243, 107, 0.08)' : 'var(--bg-card)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                    <code style={{ fontSize: '0.75rem', color: 'var(--accent-lime)' }}>{finding.rule_id}</code>
                    <span
                      className={`badge ${
                        status === 'resolved'
                          ? 'badge-success'
                          : status === 'new'
                          ? 'badge-danger'
                          : 'badge-warning'
                      }`}
                      style={{ fontSize: '0.65rem' }}
                    >
                      {status === 'resolved' ? 'Resolved' : status === 'new' ? 'Introduced' : 'Persistent'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
                    {finding.title}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {finding.message}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Finding Inspector */}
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
              <div style={{ marginBottom: '0.75rem' }}>
                <code style={{ fontSize: '0.8rem', color: 'var(--accent-lime)' }}>{selectedFinding.rule_id}</code>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 600, margin: '0.25rem 0', color: 'var(--text-primary)' }}>{selectedFinding.title}</h3>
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
                  <h4 style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 0.5rem' }}>Evidence</h4>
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
              Select a finding to inspect drift details
            </div>
          )}
        </div>
      )}
    </div>
  );
}
