import { useState } from 'react';
import {
  FolderGit2,
  Plus,
  Search,
  ExternalLink,
  Clock,
  Activity,
  Trash2,
  AlertCircle,
  RefreshCw,
  FolderOpen,
} from 'lucide-react';
import type { CloudProject } from './types';

interface ProjectListProps {
  projects: CloudProject[];
  loading: boolean;
  error: string | null;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (payload: {
    name: string;
    description?: string;
    repository_url?: string;
    default_openapi_path?: string;
  }) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onRefresh: () => void;
}

export function ProjectList({
  projects,
  loading,
  error,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onRefresh,
}: ProjectListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createRepoUrl, setCreateRepoUrl] = useState('');
  const [createOpenApiPath, setCreateOpenApiPath] = useState('');
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const filtered = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (p.repository_url && p.repository_url.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!createName.trim()) {
      setCreateError('Project name is required.');
      return;
    }
    setCreateSubmitting(true);
    setCreateError(null);
    try {
      await onCreateProject({
        name: createName.trim(),
        description: createDesc.trim() || undefined,
        repository_url: createRepoUrl.trim() || undefined,
        default_openapi_path: createOpenApiPath.trim() || undefined,
      });
      setShowCreateModal(false);
      setCreateName('');
      setCreateDesc('');
      setCreateRepoUrl('');
      setCreateOpenApiPath('');
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setCreateSubmitting(false);
    }
  }

  return (
    <div className="cloud-workspace-container" style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      {/* Header bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FolderGit2 className="text-primary" size={28} />
            Cloud Projects
          </h1>
          <p style={{ color: 'var(--text-muted, #94a3b8)', margin: '0.25rem 0 0', fontSize: '0.9rem' }}>
            Manage and run isolated scans across your connected software repositories.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            onClick={onRefresh}
            className="btn btn-secondary"
            title="Refresh project list"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            Refresh
          </button>
          <button
            onClick={() => {
              setCreateError(null);
              setShowCreateModal(true);
            }}
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Plus size={16} />
            New Project
          </button>
        </div>
      </div>

      {/* Search box */}
      <div style={{ marginBottom: '1.5rem', position: 'relative' }}>
        <Search
          size={16}
          style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
        />
        <input
          type="text"
          placeholder="Filter projects by name or repository URL..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="form-input"
          style={{ width: '100%', paddingLeft: '2.5rem', borderRadius: '8px' }}
        />
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Projects Grid */}
      {loading && projects.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
          <RefreshCw size={24} className="spin" style={{ marginBottom: '0.5rem' }} />
          <div>Loading your cloud workspace...</div>
        </div>
      ) : filtered.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '4rem 2rem',
            background: 'var(--card-bg, #0f172a)',
            borderRadius: '12px',
            border: '1px dashed #334155',
          }}
        >
          <FolderOpen size={48} style={{ color: '#64748b', marginBottom: '1rem' }} />
          <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>
            {searchQuery ? 'No matching projects found' : 'No cloud projects yet'}
          </h3>
          <p style={{ color: '#94a3b8', maxWidth: '420px', margin: '0 auto 1.5rem', fontSize: '0.9rem' }}>
            {searchQuery
              ? 'Try modifying your filter query to match project names or repository URLs.'
              : 'Connect your public GitHub repositories to perform contract drift analysis, save results, and track API health.'}
          </p>
          {!searchQuery && (
            <button
              onClick={() => setShowCreateModal(true)}
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Plus size={16} />
              Create First Project
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.25rem' }}>
          {filtered.map((proj) => (
            <div
              key={proj.id}
              className="card cloud-project-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '1.25rem',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-card)',
                transition: 'all 0.15s ease',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                  <h3
                    onClick={() => onSelectProject(proj.id)}
                    style={{
                      fontSize: '1.1rem',
                      fontWeight: 600,
                      margin: 0,
                      cursor: 'pointer',
                      color: 'var(--text-primary)',
                    }}
                    className="hover-underline"
                  >
                    {proj.name}
                  </h3>
                  <span
                    className={`badge ${proj.is_remote ? 'badge-primary' : 'badge-neutral'}`}
                    style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem' }}
                  >
                    {proj.is_remote ? 'GitHub' : 'Local'}
                  </span>
                </div>

                {proj.description && (
                  <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: '0 0 1rem', lineHeight: 1.4 }}>
                    {proj.description}
                  </p>
                )}

                {proj.repository_url && (
                  <div style={{ fontSize: '0.8rem', color: '#38bdf8', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <ExternalLink size={13} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {proj.repository_url}
                    </span>
                  </div>
                )}
              </div>

              <div style={{ borderTop: '1px solid #1e293b', paddingTop: '0.75rem', marginTop: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.75rem' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Activity size={13} />
                    {proj.scans_count} {proj.scans_count === 1 ? 'scan' : 'scans'}
                  </span>
                  {proj.last_scan_at && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Clock size={13} />
                      {new Date(proj.last_scan_at).toLocaleDateString()}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button
                    onClick={() => onSelectProject(proj.id)}
                    className="btn btn-sm btn-primary"
                    style={{ flex: 1, marginRight: '0.5rem' }}
                  >
                    Open Project
                  </button>
                  {deleteConfirmId === proj.id ? (
                    <div style={{ display: 'flex', gap: '0.3rem' }}>
                      <button
                        onClick={() => {
                          onDeleteProject(proj.id);
                          setDeleteConfirmId(null);
                        }}
                        className="btn btn-sm btn-danger"
                      >
                        Confirm
                      </button>
                      <button
                        onClick={() => setDeleteConfirmId(null)}
                        className="btn btn-sm btn-secondary"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeleteConfirmId(proj.id)}
                      className="btn btn-sm btn-secondary"
                      title="Delete project"
                      style={{ color: '#ef4444' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Project Modal */}
      {showCreateModal && (
        <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div
            className="modal-content"
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '12px',
              padding: '1.75rem',
              maxWidth: '500px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.5)',
            }}
          >
            <h2 style={{ fontSize: '1.3rem', fontWeight: 600, marginTop: 0, marginBottom: '1rem' }}>
              Create Cloud Project
            </h2>

            {createError && (
              <div className="alert alert-error" style={{ marginBottom: '1rem', fontSize: '0.85rem' }}>
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.4rem', color: '#cbd5e1' }}>
                  Project Name <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Payments Gateway"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  className="form-input"
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.4rem', color: '#cbd5e1' }}>
                  GitHub Repository URL
                </label>
                <input
                  type="url"
                  placeholder="https://github.com/owner/repository"
                  value={createRepoUrl}
                  onChange={(e) => setCreateRepoUrl(e.target.value)}
                  className="form-input"
                  style={{ width: '100%' }}
                />
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Must be a public GitHub repository. Scans execute inside an isolated sandbox.
                </span>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.4rem', color: '#cbd5e1' }}>
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Brief summary of service contract role..."
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.4rem', color: '#cbd5e1' }}>
                  OpenAPI Spec Path (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. openapi.json or docs/swagger.yaml"
                  value={createOpenApiPath}
                  onChange={(e) => setCreateOpenApiPath(e.target.value)}
                  className="form-input"
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  disabled={createSubmitting}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  {createSubmitting ? <RefreshCw size={14} className="spin" /> : <Plus size={14} />}
                  {createSubmitting ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
