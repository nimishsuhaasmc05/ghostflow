import { useState } from 'react';
import {
  ArrowLeft,
  Play,
  GitCompare,
  ExternalLink,
  Trash2,
  RefreshCw,
  AlertCircle,
  Clock,
} from 'lucide-react';
import type { CloudProject, CloudScanSummary } from './types';

interface ProjectDetailProps {
  project: CloudProject;
  scans: CloudScanSummary[];
  loading: boolean;
  scanInProgress: boolean;
  error: string | null;
  onBack: () => void;
  onRunScan: (options?: { openapi_path?: string; auto_detect_openapi?: boolean }) => Promise<void>;
  onSelectScan: (scanId: string) => void;
  onDeleteScan: (scanId: string) => Promise<void>;
  onCompareScans: (baseScanId: string, targetScanId: string) => void;
  onRefresh: () => void;
}

export function ProjectDetail({
  project,
  scans,
  loading,
  scanInProgress,
  error,
  onBack,
  onRunScan,
  onSelectScan,
  onDeleteScan,
  onCompareScans,
  onRefresh,
}: ProjectDetailProps) {
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [deleteConfirmScanId, setDeleteConfirmScanId] = useState<string | null>(null);
  const [showScanOptions, setShowScanOptions] = useState(false);
  const [customOpenApiPath, setCustomOpenApiPath] = useState(project.default_openapi_path || '');
  const [autoDetectOpenApi, setAutoDetectOpenApi] = useState(true);

  function toggleCompareSelection(scanId: string) {
    if (selectedForCompare.includes(scanId)) {
      setSelectedForCompare(selectedForCompare.filter((id) => id !== scanId));
    } else {
      if (selectedForCompare.length >= 2) {
        // Keep the latest selected, replace the second
        setSelectedForCompare([selectedForCompare[1], scanId]);
      } else {
        setSelectedForCompare([...selectedForCompare, scanId]);
      }
    }
  }

  function handleTriggerScan() {
    onRunScan({
      openapi_path: customOpenApiPath.trim() || undefined,
      auto_detect_openapi: autoDetectOpenApi,
    });
    setShowScanOptions(false);
  }

  return (
    <div className="cloud-workspace-container" style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      {/* Back button & Title bar */}
      <div style={{ marginBottom: '1.5rem' }}>
        <button
          onClick={onBack}
          className="btn btn-secondary btn-sm"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', marginBottom: '1rem' }}
        >
          <ArrowLeft size={14} /> Back to Projects
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <h1 style={{ fontSize: '1.8rem', fontWeight: 700, margin: 0 }}>{project.name}</h1>
              <span className={`badge ${project.is_remote ? 'badge-primary' : 'badge-neutral'}`}>
                {project.is_remote ? 'GitHub' : 'Local'}
              </span>
            </div>
            {project.description && (
              <p style={{ color: '#94a3b8', margin: '0.4rem 0 0', fontSize: '0.95rem' }}>{project.description}</p>
            )}
            {project.repository_url && (
              <a
                href={project.repository_url}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  color: 'var(--accent-blue)',
                  fontSize: '0.85rem',
                  marginTop: '0.4rem',
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={13} /> {project.repository_url}
              </a>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            {selectedForCompare.length === 2 && (
              <button
                onClick={() => onCompareScans(selectedForCompare[0], selectedForCompare[1])}
                className="btn btn-secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', borderColor: 'var(--accent-lime)', color: 'var(--accent-lime)' }}
              >
                <GitCompare size={15} />
                Compare (2 selected)
              </button>
            )}

            <button onClick={onRefresh} className="btn btn-secondary" title="Refresh scans">
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>

            <button
              onClick={() => setShowScanOptions(!showScanOptions)}
              disabled={scanInProgress}
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              {scanInProgress ? <RefreshCw size={15} className="spin" /> : <Play size={15} />}
              {scanInProgress ? 'Scanning...' : 'Run Scan'}
            </button>
          </div>
        </div>
      </div>

      {/* Scan Options Drawer/Modal */}
      {showScanOptions && (
        <div
          className="card"
          style={{
            marginBottom: '1.5rem',
            padding: '1.25rem',
            borderRadius: '10px',
            border: '1px solid #38bdf8',
            background: '#091e3a',
          }}
        >
          <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.95rem', fontWeight: 600 }}>Configure Scan Options</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
            <div style={{ flex: 1, minWidth: '250px' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.3rem' }}>
                OpenAPI Spec Path (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. openapi.json"
                value={customOpenApiPath}
                onChange={(e) => setCustomOpenApiPath(e.target.value)}
                className="form-input"
                style={{ width: '100%', fontSize: '0.85rem' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.2rem' }}>
              <input
                type="checkbox"
                id="autoDetectCheck"
                checked={autoDetectOpenApi}
                onChange={(e) => setAutoDetectOpenApi(e.target.checked)}
              />
              <label htmlFor="autoDetectCheck" style={{ fontSize: '0.85rem', color: '#cbd5e1', cursor: 'pointer' }}>
                Auto-detect conventional OpenAPI paths
              </label>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button onClick={() => setShowScanOptions(false)} className="btn btn-sm btn-secondary">
              Cancel
            </button>
            <button onClick={handleTriggerScan} className="btn btn-sm btn-primary">
              Start Isolated Scan
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {scanInProgress && (
        <div
          className="card"
          style={{
            marginBottom: '1.5rem',
            padding: '1.5rem',
            borderRadius: '10px',
            border: '1px solid #334155',
            background: 'var(--card-bg, #0f172a)',
            textAlign: 'center',
          }}
        >
          <RefreshCw size={28} className="spin text-primary" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ fontSize: '1.1rem', margin: '0 0 0.25rem' }}>Executing Isolated Contract Scan</h3>
          <p style={{ color: '#94a3b8', fontSize: '0.85rem', margin: 0 }}>
            Shallow cloning repository into an isolated sandbox, extracting frontend API calls, FastAPI routes, and verifying schema drift...
          </p>
        </div>
      )}

      {/* Scans List */}
      <div style={{ marginTop: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 600, margin: 0 }}>Historical Scans ({scans.length})</h2>
          {scans.length > 1 && (
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Select any 2 scans to run contract drift comparison
            </span>
          )}
        </div>

        {scans.length === 0 && !loading && !scanInProgress ? (
          <div
            style={{
              textAlign: 'center',
              padding: '3rem 2rem',
              background: 'var(--card-bg, #0f172a)',
              borderRadius: '10px',
              border: '1px dashed #334155',
            }}
          >
            <Clock size={40} style={{ color: '#64748b', marginBottom: '0.75rem' }} />
            <h3 style={{ fontSize: '1.1rem', margin: '0 0 0.5rem' }}>No scans recorded yet</h3>
            <p style={{ color: '#94a3b8', fontSize: '0.85rem', maxWidth: '380px', margin: '0 auto 1.25rem' }}>
              Run your first scan to analyze API contract mismatches, frontend calls, and root causes for this project.
            </p>
            <button onClick={() => onRunScan()} className="btn btn-primary btn-sm">
              Run Scan Now
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {scans.map((s) => {
              const isSelected = selectedForCompare.includes(s.id);
              return (
                <div
                  key={s.id}
                  className="card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '1rem 1.25rem',
                    borderRadius: '8px',
                    border: isSelected ? '1px solid #38bdf8' : '1px solid #1e293b',
                    background: isSelected ? 'rgba(56, 189, 248, 0.05)' : 'var(--card-bg, #0f172a)',
                    flexWrap: 'wrap',
                    gap: '1rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: 1, minWidth: '240px' }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleCompareSelection(s.id)}
                      title="Select for comparison"
                      style={{ cursor: 'pointer' }}
                    />

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span
                          onClick={() => onSelectScan(s.id)}
                          style={{ fontWeight: 600, color: '#f8fafc', cursor: 'pointer' }}
                          className="hover-underline"
                        >
                          {s.scan_id}
                        </span>
                        <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>
                          {s.status}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.2rem', display: 'flex', gap: '1rem' }}>
                        <span>{new Date(s.created_at).toLocaleString()}</span>
                        {s.duration_ms && <span>{(s.duration_ms / 1000).toFixed(1)}s</span>}
                      </div>
                    </div>
                  </div>

                  {/* Metrics Badges */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: '0.35rem', fontSize: '0.75rem' }}>
                      <span className="badge badge-danger">{s.high_count} High</span>
                      <span className="badge badge-warning">{s.medium_count} Med</span>
                      <span className="badge badge-info">{s.low_count} Low</span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.8rem', color: '#64748b' }}>
                      <span>{s.frontend_calls} calls</span>
                      <span>{s.backend_routes} routes</span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <button onClick={() => onSelectScan(s.id)} className="btn btn-sm btn-secondary">
                        View Details
                      </button>

                      {deleteConfirmScanId === s.id ? (
                        <div style={{ display: 'flex', gap: '0.25rem' }}>
                          <button
                            onClick={() => {
                              onDeleteScan(s.id);
                              setDeleteConfirmScanId(null);
                            }}
                            className="btn btn-sm btn-danger"
                          >
                            Confirm
                          </button>
                          <button onClick={() => setDeleteConfirmScanId(null)} className="btn btn-sm btn-secondary">
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setDeleteConfirmScanId(s.id)}
                          className="btn btn-sm btn-secondary"
                          title="Delete scan"
                          style={{ color: '#ef4444' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
