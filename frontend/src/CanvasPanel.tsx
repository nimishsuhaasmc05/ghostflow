import {
  Activity,
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Code2,
  History,
  Network,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Split,
} from 'lucide-react';
import type { Finding, GraphNode, ScanReport } from './types';
import { GraphView } from './GraphView';

interface CanvasPanelProps {
  report: ScanReport | null;
  viewMode: 'split' | 'graph' | 'list' | 'history';
  setViewMode: (mode: 'split' | 'graph' | 'list' | 'history') => void;
  selectedFinding: Finding | null;
  selectedNode: GraphNode | null;
  onSelectNode: (node: GraphNode | null) => void;
  onSelectFinding: (finding: Finding | null) => void;
  highCount: number;
  mediumCount: number;
  isHistorical: boolean;
  activeScanId?: string;
  activeScanTimestamp?: string;
  onOpenHistoryList: () => void;
  onRunFreshScan: () => void;
  onScanDemo: () => void;
  loading: boolean;
}

export function CanvasPanel({
  report,
  viewMode,
  setViewMode,
  selectedFinding,
  selectedNode,
  onSelectNode,
  onSelectFinding,
  highCount,
  mediumCount,
  isHistorical,
  activeScanId,
  activeScanTimestamp,
  onOpenHistoryList,
  onRunFreshScan,
  onScanDemo,
  loading,
}: CanvasPanelProps) {
  if (!report) {
    return (
      <div className="canvas-panel empty-workbench">
        <div className="hero">
          <div>
            <div className="eyebrow"><span /> EVIDENCE-BACKED REPAIR ASSISTANT</div>
            <h1>Trace the failure<br /><em>through the graph.</em></h1>
            <p>Explore relationships across frontend calls, backend routes, and schemas. Inspect root-cause explanations and safely apply deterministic code patches with rollback verification.</p>
          </div>
          <div className="hero-art">
            <div className="core"><Network size={26} /></div>
            <div className="node node-a"><Code2 size={15} /></div>
            <div className="node node-b"><Activity size={15} /></div>
            <div className="node node-c"><ShieldAlert size={15} /></div>
          </div>
        </div>

        <div className="getting-started">
          <div className="getting-icon"><Network size={22} /></div>
          <div style={{ flex: 1 }}>
            <b>Your next step: run a scan</b>
            <p>Try the included demo to inspect how GhostFlow detects contract defects, traces failure paths in the graph, and safely generates verified repair proposals.</p>
            <button
              type="button"
              className="demo-link"
              onClick={onScanDemo}
              disabled={loading}
              style={{
                marginTop: 12,
                background: '#00f0ff',
                color: '#06080a',
                border: 'none',
                borderRadius: 6,
                padding: '8px 16px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Sparkles size={14} /> Scan Demo Project & Open Graph
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="canvas-panel" aria-label="Architecture Canvas Area">
      {/* Historical Archive Banner */}
      {isHistorical && (
        <div className="historical-banner" data-testid="historical-banner">
          <div className="historical-banner-left">
            <Archive size={18} className="historical-banner-icon" />
            <div>
              <div className="historical-banner-title">
                <b>Historical Scan Archive</b>
                <span className="historical-badge">READ-ONLY ARCHIVE</span>
              </div>
              <p className="historical-banner-meta">
                Captured on {new Date(activeScanTimestamp || report.timestamp || '').toLocaleString()} · Scan ID: <code>{activeScanId || report.scan_id || 'archived'}</code> · Project: <code>{report.project_path}</code>
              </p>
            </div>
          </div>
          <div className="historical-banner-actions">
            <button
              className="btn-history-back"
              onClick={onOpenHistoryList}
            >
              <History size={14} /> View all scans
            </button>
            <button
              className="btn-history-rescan"
              onClick={onRunFreshScan}
            >
              <RefreshCw size={14} /> Run fresh scan
            </button>
          </div>
        </div>
      )}

      {/* Canvas Controls & Status Bar */}
      <div className="section-heading">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <h2>Scan results</h2>
            <span
              className={`scan-mode-badge ${report.scan_mode === 'static_and_openapi' ? 'openapi' : 'static'}`}
              data-testid="scan-mode-badge"
            >
              {report.scan_mode === 'static_and_openapi' ? (
                <>
                  <BookOpen size={12} />
                  <span>Static + OpenAPI {report.openapi_info?.title ? `(${report.openapi_info.title})` : ''}</span>
                </>
              ) : (
                <>
                  <Code2 size={12} />
                  <span>Static Analysis Only</span>
                </>
              )}
            </span>
          </div>
          <p>Results from <code>{report.project_path}</code></p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="view-switcher" role="group" aria-label="View mode">
            <button
              className={`view-btn ${viewMode === 'split' ? 'active' : ''}`}
              onClick={() => setViewMode('split')}
            >
              <Split size={14} /> Split view
            </button>
            <button
              className={`view-btn ${viewMode === 'graph' ? 'active' : ''}`}
              onClick={() => setViewMode('graph')}
            >
              <Network size={14} /> Graph only
            </button>
            <button
              className={`view-btn ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
            >
              <Code2 size={14} /> Contracts only
            </button>
          </div>
          <div className="scanned-label">
            <CheckCircle2 size={13} /> SCANNED
          </div>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="metrics">
        <div className="metric">
          <span>FRONTEND CALLS</span>
          <b>{report.frontend_calls}</b>
          <small>Extracted via AST</small>
          <Code2 size={18} className="metric-icon" />
        </div>
        <div className="metric">
          <span>BACKEND ROUTES</span>
          <b>{report.backend_routes}</b>
          <small>FastAPI / Starlette</small>
          <Activity size={18} className="metric-icon" />
        </div>
        <div className="metric metric-danger">
          <span>HIGH DEFECTS</span>
          <b>{highCount}</b>
          <small>Breaking contract issues</small>
          <AlertTriangle size={18} className="metric-icon" />
        </div>
        <div className="metric metric-warn">
          <span>MEDIUM DEFECTS</span>
          <b>{mediumCount}</b>
          <small>Parameter / optionality mismatch</small>
          <ShieldAlert size={18} className="metric-icon" />
        </div>
      </div>

      {/* Graph Area (Rendered in Split and Graph-only views) */}
      {viewMode !== 'list' && (
        <GraphView
          graph={report.graph ?? { nodes: [], edges: [] }}
          selectedFinding={selectedFinding}
          selectedNode={selectedNode}
          onSelectNode={onSelectNode}
          onSelectFinding={onSelectFinding}
          findings={report.findings}
        />
      )}
    </div>
  );
}
