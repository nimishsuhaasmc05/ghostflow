import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  FolderPlus,
  FolderSearch,
  GitBranch,
  History,
  Network,
  Code2,
  RefreshCw,
  ShieldCheck,
  StopCircle,
} from 'lucide-react';

interface AppShellProps {
  onBack: () => void;
  viewMode: 'split' | 'graph' | 'list' | 'history';
  setViewMode: (mode: 'split' | 'graph' | 'list' | 'history') => void;
  projectPath: string;
  setProjectPath: (path: string) => void;
  openapiPath: string;
  setOpenapiPath: (path: string) => void;
  autoDetectOpenapi: boolean;
  setAutoDetectOpenapi: (autoDetect: boolean) => void;
  onRunScan: (path?: string) => void;
  loading: boolean;
  scanStage: string;
  scanElapsedSeconds: number;
  onCancelScan: () => void;
  backendHealth: 'connected' | 'disconnected' | 'checking';
  backendHealthMsg: string;
  onRetryHealth: () => void;
  onOpenConnectModal: () => void;
  isReadOnlyRepo: boolean;
  historyCount: number;
  demoPath: string;
  unfamiliarPath: string;
  error?: string;
  children: React.ReactNode;
}

export function AppShell({
  onBack,
  viewMode,
  setViewMode,
  projectPath,
  setProjectPath,
  openapiPath,
  setOpenapiPath,
  autoDetectOpenapi,
  setAutoDetectOpenapi,
  onRunScan,
  loading,
  scanStage,
  scanElapsedSeconds,
  onCancelScan,
  backendHealth,
  backendHealthMsg,
  onRetryHealth,
  onOpenConnectModal,
  isReadOnlyRepo,
  historyCount,
  demoPath,
  unfamiliarPath,
  error,
  children,
}: AppShellProps) {
  return (
    <div className="shell">
      {/* Primary Sidebar Rail */}
      <aside className="sidebar">
        <button className="brand brand-button" onClick={onBack} aria-label="Back to GhostFlow home">
          <div className="brand-icon"><GitBranch size={21} /></div>
          <div><b>ghostflow</b><span>LOCAL ANALYZER</span></div>
        </button>

        <div className="workspace-label">WORKSPACE</div>
        <button
          className={`nav brand-button ${viewMode === 'split' ? 'active' : ''}`}
          onClick={() => setViewMode('split')}
        >
          <Activity size={17} /> Overview
        </button>
        <button
          className={`nav brand-button ${viewMode === 'graph' ? 'active' : ''}`}
          onClick={() => setViewMode('graph')}
        >
          <Network size={17} /> Root-cause graph
        </button>
        <button
          className={`nav brand-button ${viewMode === 'list' ? 'active' : ''}`}
          onClick={() => setViewMode('list')}
        >
          <Code2 size={17} /> API contracts
        </button>
        <button
          className={`nav brand-button ${viewMode === 'history' ? 'active' : ''}`}
          onClick={() => setViewMode('history')}
        >
          <History size={17} /> Scan history
          {historyCount > 0 && <span className="history-badge">{historyCount}</span>}
        </button>

        <div className="sidebar-bottom">
          <div className="privacy-icon"><ShieldCheck size={18} /></div>
          <b>Local-first by design</b>
          <p>Analysis, repair proposals, and graph generation run entirely on your machine. Source code is never sent to a cloud or AI service.</p>
          <div className="local-status"><span /> Scanner UI</div>
        </div>
      </aside>

      {/* Main Workbench Area */}
      <main className="main">
        {/* Command Topbar */}
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> <b>{viewMode === 'history' ? 'Scan History' : viewMode === 'graph' ? 'Root-Cause Graph' : viewMode === 'list' ? 'API Contracts' : 'Overview'}</b>
          </div>

          <div className="topbar-actions">
            {isReadOnlyRepo && (
              <span className="badge-readonly" title="Remote or external repository analyzed in read-only sandbox">
                <ShieldCheck size={11} style={{ marginRight: 4 }} /> READ-ONLY SANDBOX
              </span>
            )}

            <button
              type="button"
              className="btn-connect-project"
              onClick={onOpenConnectModal}
              title="Connect a local project or GitHub repository"
            >
              <FolderPlus size={13} />
              <span>Connect Project</span>
            </button>

            <div
              className={`health-pill ${backendHealth}`}
              data-testid="backend-health-pill"
              title={backendHealthMsg || `Backend: ${backendHealth}`}
            >
              <span className={`health-dot ${backendHealth}`} />
              <b>Backend:</b>{' '}
              {backendHealth === 'connected'
                ? 'Connected'
                : backendHealth === 'disconnected'
                ? 'Disconnected'
                : 'Checking…'}
              {backendHealth === 'disconnected' && (
                <button
                  type="button"
                  className="health-retry-btn btn-health-retry"
                  onClick={onRetryHealth}
                  aria-label="Retry backend connection"
                >
                  <RefreshCw size={11} /> Retry
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Global Scan Input Bar (Persistent across scanner views) */}
        {viewMode !== 'history' && (
          <div className="scan-panel command-bar">
            <div className="scan-title">
              <div className="scan-icon"><FolderSearch size={19} /></div>
              <div>
                <b>Scan a local project</b>
                <span>Enter a directory path accessible to the local GhostFlow scanner API.</span>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onRunScan();
              }}
              className="scan-form"
            >
              <input
                value={projectPath}
                onChange={(e) => setProjectPath(e.target.value)}
                aria-label="Project path"
                placeholder="/path/to/your/project"
              />
              <button disabled={loading || !projectPath.trim()} type="submit">
                {loading ? (
                  <><span className="spinner" /> Scanning…</>
                ) : (
                  <><FolderSearch size={17} /> Run scan <ArrowUpRight size={16} /></>
                )}
              </button>
            </form>

            <div className="openapi-scan-options">
              <div className="openapi-input-row">
                <input
                  type="text"
                  className="openapi-path-input"
                  value={openapiPath}
                  onChange={(e) => setOpenapiPath(e.target.value)}
                  placeholder="Optional OpenAPI spec path (e.g. openapi.json)"
                  aria-label="OpenAPI specification path"
                />
                <label className="auto-detect-label">
                  <input
                    type="checkbox"
                    checked={autoDetectOpenapi}
                    onChange={(e) => setAutoDetectOpenapi(e.target.checked)}
                    aria-label="Auto-detect specification"
                  />
                  Auto-detect specification
                </label>
              </div>
            </div>

            <div className="command-bar-links">
              <button
                type="button"
                className="demo-link"
                style={{ color: '#00f0ff', borderColor: 'rgba(0, 240, 255, 0.35)' }}
                onClick={onOpenConnectModal}
              >
                <FolderPlus size={13} /> Connect / Browse Codebases <ArrowUpRight size={13} />
              </button>
              <button
                type="button"
                className="demo-link"
                onClick={() => {
                  setProjectPath(demoPath);
                  onRunScan(demoPath);
                }}
              >
                Run demo project <ArrowUpRight size={13} />
              </button>
              <button
                type="button"
                className="demo-link"
                onClick={() => {
                  setProjectPath(unfamiliarPath);
                  onRunScan(unfamiliarPath);
                }}
              >
                Run unfamiliar project test <ArrowUpRight size={13} />
              </button>
            </div>

            {loading && (
              <div className="scan-progress-strip" role="status" aria-label="Scan in progress">
                <div className="scan-progress-left">
                  <div className="scan-progress-spinner" />
                  <div className="scan-progress-text">
                    <b>
                      {scanStage === 'validating'
                        ? 'Validating repository...'
                        : scanStage === 'preparing'
                        ? 'Preparing isolated workspace...'
                        : scanStage === 'analyzing'
                        ? 'Scanning project...'
                        : scanStage === 'building'
                        ? 'Building findings graph...'
                        : 'Processing scan...'}
                    </b>
                    <span>Processing {projectPath} ({scanElapsedSeconds}s elapsed)</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-cancel-scan"
                  onClick={onCancelScan}
                  aria-label="Cancel scan"
                >
                  <StopCircle size={14} style={{ marginRight: 4 }} /> Cancel Scan
                </button>
              </div>
            )}

            {error && <div className="error"><AlertTriangle size={16} />{error}</div>}
          </div>
        )}

        {children}
      </main>
    </div>
  );
}
