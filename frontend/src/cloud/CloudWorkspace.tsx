import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  createCloudComparison,
  createCloudProject,
  deleteCloudProject,
  deleteCloudScan,
  getCloudProject,
  getCloudScan,
  listCloudProjects,
  listProjectScans,
  triggerCloudScan,
} from './api';
import { CloudComparisonView } from './CloudComparisonView';
import { ProjectDetail } from './ProjectDetail';
import { ProjectList } from './ProjectList';
import { ScanDetailView } from './ScanDetailView';
import type { CloudComparison, CloudProject, CloudScanDetail, CloudScanSummary } from './types';
import { Lock, LogIn } from 'lucide-react';

interface CloudWorkspaceProps {
  onBackToLocal: () => void;
}

export function CloudWorkspace({ onBackToLocal }: CloudWorkspaceProps) {
  const { user, session, openAuthModal } = useAuth();
  const token = session?.access_token;

  // View state
  const [view, setView] = useState<'projects' | 'project-detail' | 'scan-detail' | 'comparison'>('projects');
  const [projects, setProjects] = useState<CloudProject[]>([]);
  const [selectedProject, setSelectedProject] = useState<CloudProject | null>(null);
  const [projectScans, setProjectScans] = useState<CloudScanSummary[]>([]);
  const [selectedScan, setSelectedScan] = useState<CloudScanDetail | null>(null);
  const [activeComparison, setActiveComparison] = useState<CloudComparison | null>(null);

  // Loading & error states
  const [loading, setLoading] = useState(false);
  const [scanInProgress, setScanInProgress] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch project list
  const loadProjects = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await listCloudProjects(token);
      setProjects(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load projects');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      loadProjects();
    }
  }, [token, loadProjects]);

  // Open a project detail view
  async function handleSelectProject(projectId: string) {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [proj, scans] = await Promise.all([
        getCloudProject(token, projectId),
        listProjectScans(token, projectId),
      ]);
      setSelectedProject(proj);
      setProjectScans(scans);
      setView('project-detail');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load project details');
    } finally {
      setLoading(false);
    }
  }

  // Create project
  async function handleCreateProject(payload: {
    name: string;
    description?: string;
    repository_url?: string;
    default_openapi_path?: string;
  }) {
    if (!token) return;
    await createCloudProject(token, payload);
    await loadProjects();
  }

  // Delete project
  async function handleDeleteProject(projectId: string) {
    if (!token) return;
    try {
      await deleteCloudProject(token, projectId);
      await loadProjects();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete project');
    }
  }

  // Trigger scan
  async function handleRunScan(options?: { openapi_path?: string; auto_detect_openapi?: boolean }) {
    if (!token || !selectedProject) return;
    setScanInProgress(true);
    setError(null);
    try {
      const detail = await triggerCloudScan(token, selectedProject.id, options);
      // Refresh scan list
      const updatedScans = await listProjectScans(token, selectedProject.id);
      setProjectScans(updatedScans);
      // Navigate to scan detail
      setSelectedScan(detail);
      setView('scan-detail');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Scan execution failed');
    } finally {
      setScanInProgress(false);
    }
  }

  // View scan detail
  async function handleSelectScan(scanId: string) {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const scanDetail = await getCloudScan(token, scanId);
      setSelectedScan(scanDetail);
      setView('scan-detail');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load scan details');
    } finally {
      setLoading(false);
    }
  }

  // Delete scan
  async function handleDeleteScan(scanId: string) {
    if (!token || !selectedProject) return;
    try {
      await deleteCloudScan(token, scanId);
      const updatedScans = await listProjectScans(token, selectedProject.id);
      setProjectScans(updatedScans);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete scan');
    }
  }

  // Compare scans
  async function handleCompareScans(baseScanId: string, targetScanId: string) {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const comp = await createCloudComparison(token, baseScanId, targetScanId);
      setActiveComparison(comp);
      setView('comparison');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to compare scans');
    } finally {
      setLoading(false);
    }
  }

  // If unauthenticated, show sign-in prompt
  if (!user || !token) {
    return (
      <div
        className="cloud-workspace-container"
        style={{
          padding: '4rem 2rem',
          maxWidth: '600px',
          margin: '0 auto',
          textAlign: 'center',
          color: 'var(--text-primary)',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            background: 'var(--accent-lime-dim)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.5rem',
            color: 'var(--accent-lime)',
          }}
        >
          <Lock size={32} />
        </div>
        <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: '0 0 0.5rem', color: 'var(--text-primary)' }}>Cloud Workspace</h2>
        <p style={{ color: 'var(--text-muted)', margin: '0 0 1.75rem', lineHeight: 1.5 }}>
          Sign in or register with Supabase Auth to create cloud projects, scan public GitHub repositories, track historical contract drift, and share across devices.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
          <button onClick={() => openAuthModal('signin')} className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <LogIn size={15} /> Sign In
          </button>
          <button onClick={onBackToLocal} className="btn btn-secondary">
            Continue Local Only
          </button>
        </div>
      </div>
    );
  }

  // Render active view
  if (view === 'projects' || !selectedProject) {
    return (
      <ProjectList
        projects={projects}
        loading={loading}
        error={error}
        onSelectProject={handleSelectProject}
        onCreateProject={handleCreateProject}
        onDeleteProject={handleDeleteProject}
        onRefresh={loadProjects}
      />
    );
  }

  if (view === 'project-detail') {
    return (
      <ProjectDetail
        project={selectedProject}
        scans={projectScans}
        loading={loading}
        scanInProgress={scanInProgress}
        error={error}
        onBack={() => {
          setView('projects');
          setSelectedProject(null);
          loadProjects();
        }}
        onRunScan={handleRunScan}
        onSelectScan={handleSelectScan}
        onDeleteScan={handleDeleteScan}
        onCompareScans={handleCompareScans}
        onRefresh={() => handleSelectProject(selectedProject.id)}
      />
    );
  }

  if (view === 'scan-detail' && selectedScan) {
    return (
      <ScanDetailView
        scan={selectedScan}
        projectName={selectedProject.name}
        onBack={() => setView('project-detail')}
      />
    );
  }

  if (view === 'comparison' && activeComparison) {
    return (
      <CloudComparisonView
        comparison={activeComparison}
        projectName={selectedProject.name}
        onBack={() => setView('project-detail')}
      />
    );
  }

  return null;
}
