import { useState, useEffect } from 'react';
import {
  FolderSearch,
  GitBranch,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Terminal,
  Copy,
  Check,
} from 'lucide-react';
import { validateGitHubRepo, getSampleProjects } from './api';
import type { GitHubValidateResponse, SampleProject } from './types';

function GithubIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  );
}

interface Props {
  onSelectProject: (
    projectPath: string,
    openapiPath?: string,
    autoDetectOpenapi?: boolean,
    isReadOnly?: boolean,
  ) => void;
  onCancel?: () => void;
  onClose?: () => void;
  currentPath?: string;
  backendConnected?: boolean;
}

const DEFAULT_SAMPLES: SampleProject[] = [
  {
    id: 'demo-project',
    name: 'Demo Project (Starter)',
    path: './fixtures/demo-project',
    description: 'Reference React + FastAPI project with intentional method and parameter drift.',
    stack: 'React / TS + FastAPI / Pydantic',
    has_openapi: false,
  },
  {
    id: 'ecommerce-app',
    name: 'Ecommerce Application',
    path: './fixtures/ecommerce-app',
    description: 'Multi-service retail scenario with cart method and path parameter mismatches.',
    stack: 'React + Axios + FastAPI',
    has_openapi: false,
  },
  {
    id: 'cloud-platform-portal',
    name: 'Cloud Platform Portal',
    path: './fixtures/cloud-platform-portal',
    description: 'Deployment orchestration portal with complex Pydantic request/response schemas.',
    stack: 'React + TypeScript + FastAPI',
    has_openapi: true,
  },
  {
    id: 'independent-telehealth-portal',
    name: 'Telehealth Portal',
    path: './fixtures/independent-telehealth-portal',
    description: 'Healthcare portal with Literal and Union type constraints across layers.',
    stack: 'React + TypeScript + FastAPI',
    has_openapi: true,
  },
  {
    id: 'unfamiliar-project-test',
    name: 'Unfamiliar Project Benchmark',
    path: './fixtures/unfamiliar-project-test',
    description: 'Complex synthetic project for testing unfamiliar codebases with zero prior schema hints.',
    stack: 'React + Vite + FastAPI',
    has_openapi: false,
  },
];

export function ProjectConnect({
  onSelectProject,
  onCancel,
  onClose,
  currentPath = './fixtures/demo-project',
  backendConnected = true,
}: Props) {
  const handleClose = onClose || onCancel;
  const [tab, setTab] = useState<'local' | 'github'>('local');

  // Local state
  const [localPath, setLocalPath] = useState(currentPath);
  const [openapiPath, setOpenapiPath] = useState('');
  const [autoDetectOpenapi, setAutoDetectOpenapi] = useState(true);
  const [samples, setSamples] = useState<SampleProject[]>(DEFAULT_SAMPLES);

  // GitHub state
  const [githubUrl, setGithubUrl] = useState('');
  const [githubLoading, setGithubLoading] = useState(false);
  const [githubResult, setGithubResult] = useState<GitHubValidateResponse | null>(null);
  const [githubError, setGithubError] = useState('');
  const [copiedClone, setCopiedClone] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const list = await getSampleProjects();
        if (list && list.length > 0) {
          setSamples(list);
        }
      } catch {
        // Fall back to default samples
      }
    })();
  }, []);

  async function handleValidateGitHub(e: React.FormEvent) {
    e.preventDefault();
    if (!githubUrl.trim()) return;

    setGithubLoading(true);
    setGithubError('');
    setGithubResult(null);

    try {
      const res = await validateGitHubRepo(githubUrl.trim());
      setGithubResult(res);
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : 'Failed to validate GitHub repository');
    } finally {
      setGithubLoading(false);
    }
  }

  function handleCopyClone(cmd: string) {
    navigator.clipboard.writeText(cmd);
    setCopiedClone(true);
    setTimeout(() => setCopiedClone(false), 2000);
  }

  return (
    <div className="project-connect-overlay" role="dialog" aria-label="Connect Project">
      <div className="project-connect-card">
        {/* Card Header */}
        <div className="connect-header">
          <div className="connect-brand-badge">
            <GitBranch size={16} className="accent-cyan-icon" />
            <span>GHOSTFLOW · PROJECT CONNECTION</span>
          </div>
          <h2>Connect a Codebase</h2>
          <p className="connect-subtitle">
            Analyze frontend and backend ASTs, map interactive dependency graphs, and verify contract integrity.
          </p>

          {/* Mode Switcher Tabs */}
          <div className="connect-tabs" role="tablist">
            <button
              role="tab"
              aria-selected={tab === 'local'}
              className={`connect-tab ${tab === 'local' ? 'active' : ''}`}
              onClick={() => setTab('local')}
            >
              <FolderSearch size={15} />
              <span>Local Project</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === 'github'}
              className={`connect-tab ${tab === 'github' ? 'active' : ''}`}
              onClick={() => setTab('github')}
            >
              <GithubIcon size={15} />
              <span>GitHub Repository</span>
              <span className="tab-pill">Read-Only</span>
            </button>
          </div>
        </div>

        {/* Card Body */}
        <div className="connect-body">
          {tab === 'local' ? (
            <div className="local-connect-view">
              {/* Presets Grid */}
              <div className="section-label">SELECT A BENCHMARK FIXTURE OR RECENT PROJECT</div>
              <div className="sample-presets-grid">
                {samples.map((sample) => {
                  const isSelected = localPath === sample.path;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      className={`preset-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => setLocalPath(sample.path)}
                    >
                      <div className="preset-card-top">
                        <span className="preset-name">{sample.name}</span>
                        {isSelected && <span className="preset-selected-dot" />}
                      </div>
                      <div className="preset-desc">{sample.description}</div>
                      <div className="preset-meta">
                        <code>{sample.path}</code>
                        <span className="preset-stack">{sample.stack}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Custom Path Input */}
              <div className="section-label" style={{ marginTop: 20 }}>
                OR ENTER CUSTOM LOCAL DIRECTORY PATH
              </div>
              <div className="path-input-group">
                <div className="path-input-wrapper">
                  <FolderSearch size={16} className="path-icon" />
                  <input
                    type="text"
                    value={localPath}
                    onChange={(e) => setLocalPath(e.target.value)}
                    placeholder="./path/to/fullstack-project"
                    className="connect-input"
                    aria-label="Project path"
                  />
                </div>
              </div>

              {/* OpenAPI Cross-Validation Options */}
              <div className="openapi-accordion">
                <div className="openapi-accordion-header">
                  <Layers size={14} className="accent-cyan-icon" />
                  <span>OpenAPI Cross-Validation (Optional)</span>
                </div>
                <div className="openapi-options-row">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={autoDetectOpenapi}
                      onChange={(e) => setAutoDetectOpenapi(e.target.checked)}
                    />
                    <span>Auto-detect openapi.json / swagger.yaml in project</span>
                  </label>
                  <input
                    type="text"
                    value={openapiPath}
                    onChange={(e) => setOpenapiPath(e.target.value)}
                    placeholder="Custom spec path (e.g. ./docs/openapi.json)"
                    className="connect-input-subtle"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="connect-actions">
                {handleClose && (
                  <button type="button" className="btn-secondary" onClick={handleClose}>
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() =>
                    onSelectProject(localPath.trim(), openapiPath.trim() || undefined, autoDetectOpenapi, false)
                  }
                  disabled={!localPath.trim()}
                >
                  <span>Launch Diagnostic Scan</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            <div className="github-connect-view">
              <div className="github-intro">
                <div className="github-intro-icon">
                  <GithubIcon size={24} />
                </div>
                <div>
                  <b>Public GitHub Repository Analysis</b>
                  <p>
                    Scan public repositories in an isolated, read-only sandbox. Source code is never executed,
                    and automated file patches are safely disabled.
                  </p>
                </div>
              </div>

              {!backendConnected && (
                <div className="github-error" style={{ marginBottom: 12 }}>
                  <AlertTriangle size={15} />
                  <span>Backend scanner is currently offline. Start the backend at 127.0.0.1:8000 to validate and scan repositories.</span>
                </div>
              )}

              <form onSubmit={handleValidateGitHub} className="github-form">
                <div className="section-label">GITHUB REPOSITORY URL</div>
                <div className="path-input-wrapper">
                  <GithubIcon size={16} className="path-icon" />
                  <input
                    type="text"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/owner/repository"
                    className="connect-input"
                    aria-label="GitHub repository URL"
                  />
                  <button
                    type="submit"
                    className="btn-validate"
                    disabled={githubLoading || !githubUrl.trim()}
                  >
                    {githubLoading ? 'Validating...' : 'Validate'}
                  </button>
                </div>
              </form>

              {/* Validation Result / Guidance */}
              {githubError && (
                <div className="connect-error-banner" role="alert">
                  <AlertTriangle size={16} />
                  <span>{githubError}</span>
                </div>
              )}

              {githubResult && (
                <div className="github-result-panel">
                  <div className="github-result-header">
                    <CheckCircle2 size={16} className="text-lime" />
                    <span><b>{githubResult.owner} / {githubResult.repo}</b> validated</span>
                    <span className="badge-readonly">READ-ONLY SANDBOX</span>
                  </div>
                  <p className="github-msg">{githubResult.message}</p>

                  <div className="github-actions-panel" style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() =>
                        onSelectProject(
                          githubResult.normalized_url || githubUrl.trim(),
                          openapiPath.trim() || undefined,
                          autoDetectOpenapi,
                          true
                        )
                      }
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      <ShieldCheck size={16} />
                      <span>Launch Secure Remote Scan</span>
                      <ArrowRight size={16} />
                    </button>

                    {githubResult.can_scan_immediately && githubResult.suggested_local_path && (
                      <div className="github-ready-box" style={{ marginTop: 4 }}>
                        <div className="ready-text">
                          <Check size={14} className="text-lime" />
                          <span>Matching workspace clone discovered at: <code>{githubResult.suggested_local_path}</code></span>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() =>
                            onSelectProject(githubResult.suggested_local_path!, undefined, true, true)
                          }
                          style={{ marginTop: 6 }}
                        >
                          <span>Scan Discovered Local Clone</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="github-clone-instructions" style={{ marginTop: 16 }}>
                    <div className="instructions-title">
                      <Terminal size={14} />
                      <span>Optional: Clone manually for offline analysis</span>
                    </div>
                    <div className="command-box">
                      <code>git clone {githubResult.normalized_url} ../external_repos/{githubResult.repo}</code>
                      <button
                        type="button"
                        className="btn-copy"
                        onClick={() =>
                          handleCopyClone(
                            `git clone ${githubResult.normalized_url} ../external_repos/${githubResult.repo}`
                          )
                        }
                        title="Copy clone command"
                      >
                        {copiedClone ? <Check size={14} className="text-lime" /> : <Copy size={14} />}
                      </button>
                    </div>
                    <p className="clone-note">
                      <ShieldCheck size={13} />
                      Remote scans run in an isolated shallow workspace without executing repository code.
                    </p>
                  </div>
                </div>
              )}

              {/* Sample GitHub Repositories for quick test */}
              <div className="sample-github-links">
                <span className="links-label">Try these real-world repositories evaluated in GhostFlow benchmark:</span>
                <div className="links-row">
                  <button
                    type="button"
                    className="btn-pill-link"
                    onClick={() => {
                      setGithubUrl('https://github.com/hcp-uw/react-fastapi-starter-template');
                    }}
                  >
                    hcp-uw/react-fastapi-starter-template
                  </button>
                  <button
                    type="button"
                    className="btn-pill-link"
                    onClick={() => {
                      setGithubUrl('https://github.com/Hardvan/FARM-FastAPI-React-MongoDB-Blog-App');
                    }}
                  >
                    Hardvan/FARM-FastAPI-React-MongoDB-Blog-App
                  </button>
                  <button
                    type="button"
                    className="btn-pill-link"
                    onClick={() => {
                      setGithubUrl('https://github.com/sajanv88/full_stack_fastapi_react_template');
                    }}
                  >
                    sajanv88/full_stack_fastapi_react_template
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Security Notice */}
        <div className="connect-footer">
          <ShieldCheck size={14} className="accent-cyan-icon" />
          <span>
            <b>Local-First Security Guarantee:</b> Source code analysis runs entirely on your local machine.
            Code is never uploaded to external servers or executed during analysis.
          </span>
        </div>
      </div>
    </div>
  );
}
