import { useState, useEffect } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  RefreshCw,
  Info,
  Activity,
} from 'lucide-react';
import type { Finding, IndependentVerificationReport, ScanHistorySummary } from '../types';
import { verifyTransition, listScanHistory } from '../api';

interface VerificationViewProps {
  projectPath: string;
  currentFindings?: Finding[];
}

export function VerificationView({ projectPath, currentFindings }: VerificationViewProps) {
  const [report, setReport] = useState<IndependentVerificationReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [historyList, setHistoryList] = useState<ScanHistorySummary[]>([]);
  const [beforeScanId, setBeforeScanId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'resolved' | 'possible' | 'persisting' | 'regressions'>('resolved');

  async function loadScans() {
    try {
      const scans = await listScanHistory(50, projectPath);
      setHistoryList(scans);
      if (scans.length >= 2 && !beforeScanId) {
        setBeforeScanId(scans[1].scan_id);
      }
    } catch {
      // Ignored
    }
  }

  async function runVerification(scanIdToUse?: string) {
    if (!projectPath) return;
    setLoading(true);
    setError('');
    try {
      const bId = scanIdToUse || beforeScanId || undefined;
      const data = await verifyTransition(projectPath, {
        beforeScanId: bId || null,
        afterFindings: currentFindings || null,
      });
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadScans();
    void runVerification();
  }, [projectPath]);

  const verdictColor =
    report?.verdict === 'improved'
      ? '#34d399'
      : report?.verdict === 'regressed'
      ? '#f43f5e'
      : report?.verdict === 'mixed'
      ? '#fbbf24'
      : '#94a3b8';

  return (
    <div className="verification-view-container" style={{ padding: '24px 0', maxWidth: 1200, margin: '0 auto' }}>
      {/* Header & Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={22} style={{ color: '#00f0ff' }} /> Independent Verification Engine
          </h2>
          <p style={{ margin: '4px 0 0 0', color: '#94a3b8', fontSize: '0.85rem' }}>
            Rigorous static re-analysis comparing defect state before and after code changes
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {historyList.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', background: '#0f172a', border: '1px solid #334155', borderRadius: 6, padding: '4px 8px' }}>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8', marginRight: 6 }}>Compare with:</span>
              <select
                value={beforeScanId}
                onChange={(e) => {
                  setBeforeScanId(e.target.value);
                  void runVerification(e.target.value);
                }}
                style={{ background: 'transparent', border: 'none', color: '#f8fafc', fontSize: '0.82rem', outline: 'none' }}
              >
                <option value="" style={{ background: '#0f172a' }}>Latest vs Current</option>
                {historyList.map((s) => (
                  <option key={s.scan_id} value={s.scan_id} style={{ background: '#0f172a' }}>
                    {new Date(s.timestamp).toLocaleTimeString()} ({s.findings_count} defects)
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            className="btn-history-rescan"
            onClick={() => void runVerification()}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={14} className={loading ? 'spinner' : ''} />
            {loading ? 'Verifying...' : 'Re-verify State'}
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
          {/* Independence Guarantees Banner */}
          <div style={{ background: 'rgba(0, 240, 255, 0.05)', border: '1px solid rgba(0, 240, 255, 0.25)', borderRadius: 8, padding: '14px 18px', marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <ShieldCheck size={18} style={{ color: '#00f0ff' }} />
              <b style={{ color: '#00f0ff', fontSize: '0.92rem' }}>Independent Verification Guarantees</b>
            </div>
            <ul style={{ margin: 0, paddingLeft: 20, color: '#94a3b8', fontSize: '0.82rem', lineHeight: 1.5 }}>
              <li><b>Zero Trust in Claims:</b> Does not trust external assistant summaries, commit notes, or self-reported fixes without concrete static evidence.</li>
              <li><b>Zero Auto-Repairs:</b> Read-only verification engine; never alters user code or applies unapproved mutations.</li>
              <li><b>Conclusive Categorization:</b> Strictly separates verified static resolutions from heuristic or dynamic dismissals.</li>
            </ul>
          </div>

          {/* Verdict and Severity Trend Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginBottom: 24 }}>
            <div className="metric" style={{ borderColor: `${verdictColor}66` }}>
              <span>VERIFICATION VERDICT</span>
              <b style={{ color: verdictColor, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                {report.verdict === 'improved' ? <TrendingDown size={20} /> : report.verdict === 'regressed' ? <TrendingUp size={20} /> : <Activity size={20} />}
                {report.verdict}
              </b>
              <small>{report.summary}</small>
            </div>

            <div className="metric">
              <span>RISK SCORE DELTA</span>
              <b style={{ color: report.risk_delta < 0 ? '#34d399' : report.risk_delta > 0 ? '#f43f5e' : '#94a3b8' }}>
                {report.risk_delta > 0 ? `+${report.risk_delta}` : report.risk_delta}
              </b>
              <small>{report.risk_delta < 0 ? 'Defect risk reduced' : report.risk_delta > 0 ? 'Defect risk increased' : 'Net risk unchanged'}</small>
            </div>

            <div className="metric">
              <span>BEFORE DEFECTS</span>
              <b>{report.previous_findings_count}</b>
              <small>H: {report.before_severity.high} · M: {report.before_severity.medium} · L: {report.before_severity.low}</small>
            </div>

            <div className="metric">
              <span>POST-CHANGE DEFECTS</span>
              <b>{report.new_findings_count}</b>
              <small>H: {report.after_severity.high} · M: {report.after_severity.medium} · L: {report.after_severity.low}</small>
            </div>
          </div>

          {/* Filter Tabs */}
          <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid #1e293b', paddingBottom: 10, marginBottom: 20 }}>
            <button
              type="button"
              onClick={() => setActiveTab('resolved')}
              style={{
                background: activeTab === 'resolved' ? 'rgba(52, 211, 153, 0.15)' : 'transparent',
                color: activeTab === 'resolved' ? '#34d399' : '#94a3b8',
                border: `1px solid ${activeTab === 'resolved' ? 'rgba(52, 211, 153, 0.3)' : 'transparent'}`,
                padding: '6px 14px',
                borderRadius: 6,
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <CheckCircle2 size={15} /> Verified Resolved ({report.verified_resolved.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('possible')}
              style={{
                background: activeTab === 'possible' ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
                color: activeTab === 'possible' ? '#38bdf8' : '#94a3b8',
                border: `1px solid ${activeTab === 'possible' ? 'rgba(56, 189, 248, 0.3)' : 'transparent'}`,
                padding: '6px 14px',
                borderRadius: 6,
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Info size={15} /> Possibly Resolved ({report.possibly_resolved.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('persisting')}
              style={{
                background: activeTab === 'persisting' ? 'rgba(251, 191, 36, 0.15)' : 'transparent',
                color: activeTab === 'persisting' ? '#fbbf24' : '#94a3b8',
                border: `1px solid ${activeTab === 'persisting' ? 'rgba(251, 191, 36, 0.3)' : 'transparent'}`,
                padding: '6px 14px',
                borderRadius: 6,
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertTriangle size={15} /> Still Present ({report.still_present.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('regressions')}
              style={{
                background: activeTab === 'regressions' ? 'rgba(244, 63, 94, 0.15)' : 'transparent',
                color: activeTab === 'regressions' ? '#f43f5e' : '#94a3b8',
                border: `1px solid ${activeTab === 'regressions' ? 'rgba(244, 63, 94, 0.3)' : 'transparent'}`,
                padding: '6px 14px',
                borderRadius: 6,
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <ShieldAlert size={15} /> Regressions ({report.newly_introduced.length})
            </button>
          </div>

          {/* Tab Content */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {activeTab === 'resolved' && (
              <>
                {report.verified_resolved.length === 0 ? (
                  <div style={{ color: '#64748b', fontStyle: 'italic', padding: '16px 0' }}>No verified resolved defects in this comparison.</div>
                ) : (
                  report.verified_resolved.map((f, i) => (
                    <div key={i} style={{ background: '#0b1320', border: '1px solid rgba(52, 211, 153, 0.25)', borderRadius: 8, padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <b style={{ color: '#34d399', fontSize: '0.92rem' }}>[{f.rule_id}] {f.title}</b>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{f.file}:{f.line}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', color: '#cbd5e1' }}>{f.verification_note}</p>
                    </div>
                  ))
                )}
              </>
            )}

            {activeTab === 'possible' && (
              <>
                {report.possibly_resolved.length === 0 ? (
                  <div style={{ color: '#64748b', fontStyle: 'italic', padding: '16px 0' }}>No heuristic or possibly resolved defects in this comparison.</div>
                ) : (
                  report.possibly_resolved.map((f, i) => (
                    <div key={i} style={{ background: '#0b1320', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: 8, padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <b style={{ color: '#38bdf8', fontSize: '0.92rem' }}>[{f.rule_id}] {f.title}</b>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{f.file}:{f.line}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', color: '#cbd5e1' }}>{f.verification_note}</p>
                    </div>
                  ))
                )}
              </>
            )}

            {activeTab === 'persisting' && (
              <>
                {report.still_present.length === 0 ? (
                  <div style={{ color: '#64748b', fontStyle: 'italic', padding: '16px 0' }}>No persisting defects detected!</div>
                ) : (
                  report.still_present.map((f, i) => (
                    <div key={i} style={{ background: '#0b1320', border: '1px solid rgba(251, 191, 36, 0.25)', borderRadius: 8, padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <b style={{ color: '#fbbf24', fontSize: '0.92rem' }}>[{f.rule_id}] {f.title}</b>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{f.file}:{f.line}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', color: '#cbd5e1' }}>{f.verification_note}</p>
                    </div>
                  ))
                )}
              </>
            )}

            {activeTab === 'regressions' && (
              <>
                {report.newly_introduced.length === 0 ? (
                  <div style={{ color: '#34d399', fontStyle: 'italic', padding: '16px 0', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={16} /> Zero regressions detected! All changes preserved existing contracts.
                  </div>
                ) : (
                  report.newly_introduced.map((f, i) => (
                    <div key={i} style={{ background: '#0b1320', border: '1px solid rgba(244, 63, 94, 0.35)', borderRadius: 8, padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <b style={{ color: '#f43f5e', fontSize: '0.92rem' }}>[{f.rule_id}] {f.title}</b>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{f.file}:{f.line}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', color: '#cbd5e1' }}>{f.verification_note}</p>
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
