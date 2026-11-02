import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Cloud,
  Code2,
  FileCode2,
  FolderGit2,
  FolderPlus,
  FolderSearch,
  GitBranch,
  GitFork,
  History,
  Info,
  Layers,
  Network,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  StopCircle,
  Wrench,
} from 'lucide-react';
import {
  ApiError,
  applyApprovedProposal,
  applyPatch,
  approveProposal,
  checkHealth,
  deleteScanHistory,
  explainFinding,
  generateAiAdvisoryProposal,
  generateDeterministicProposal,
  getScanHistory,
  listScanHistory,
  proposePatch,
  rejectProposal,
  rollbackPatch,
  rollbackTransaction,
  scanProject,
} from './api';
import { GraphView } from './GraphView';
import { HistoryView } from './HistoryView';
import { ProjectConnect } from './ProjectConnect';
import { CloudWorkspace } from './cloud/CloudWorkspace';
import { UserMenu } from './components/auth/UserMenu';
import { ChangeImpactView } from './components/ChangeImpactView';
import { VerificationView } from './components/VerificationView';
import { ThemeSelector } from './components/ThemeSelector';
import { ReleaseScorecard } from './components/ReleaseScorecard';
import { ShareableReportModal } from './components/ShareableReportModal';
import {
  CATEGORIES,
  CATEGORY_ORDER,
  getFindingCategory,
  countFindingsByCategory,
  type FindingCategory,
} from './categories';
import type {
  Finding,
  GraphNode,
  IntelligentRepairProposal,
  OpenApiDisagreement,
  PatchProposal,
  ProposalExecutionResult,
  RepairApplyResult,
  RepairExplanation,
  RollbackResult,
  ScanHistorySummary,
  ScanReport,
  RootCauseCandidate,
} from './types';

const DEMO_PATH = './fixtures/demo-project';
const UNFAMILIAR_PATH = './fixtures/unfamiliar-project-test';

type FilterType = 'all' | 'high' | 'medium' | 'schema';
type ViewMode = 'split' | 'graph' | 'list' | 'history' | 'cloud' | 'impact' | 'verify';
type PanelTab = 'details' | 'repair';

export function DiffViewer({ diff, file }: { diff: string; file: string }) {
  const lines = diff.split('\n');
  return (
    <div className="diff-container">
      <div className="diff-header">
        <span><b>Target:</b> {file}</span>
        <span>Unified diff (git format)</span>
      </div>
      <div className="diff-body">
        {lines.map((line, idx) => {
          let type = 'ctx';
          if (line.startsWith('+++') || line.startsWith('---')) type = 'hunk';
          else if (line.startsWith('+')) type = 'add';
          else if (line.startsWith('-')) type = 'del';
          else if (line.startsWith('@@')) type = 'hunk';
          return (
            <div key={idx} className={`diff-line ${type}`}>
              {line || ' '}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function getPlainEnglishExplanation(ruleId: string, title: string) {
  switch (ruleId) {
    case 'API001':
      return {
        what: 'The frontend app is making an HTTP request to an endpoint address that does not exist in the backend router.',
        why: 'Usually occurs when an API path was renamed, removed, or has a typo (e.g., /api/user instead of /api/users).',
        impact: 'When users perform this action, their browser receives an HTTP 404 (Not Found) error and the UI will fail or hang.',
        fix: 'Update the frontend request URL to match the backend router path, or declare the missing route in FastAPI.',
      };
    case 'API002':
      return {
        what: 'The frontend is sending an HTTP method (e.g. GET/POST) that the backend route does not accept.',
        why: 'Common when refactoring a mutation route to POST while the frontend caller still dispatches a GET or PUT request.',
        impact: 'The backend immediately rejects the request with HTTP 405 (Method Not Allowed).',
        fix: 'Align the HTTP method in the frontend call with the @app decorator on the backend route.',
      };
    case 'API003':
      return {
        what: 'The backend endpoint expects a required query or path parameter that the frontend call does not provide.',
        why: 'A parameter was added to the backend route or omitted in the client query string / URL template.',
        impact: 'FastAPI validation fails and responds with HTTP 422 (Unprocessable Entity).',
        fix: 'Provide the required parameter in the frontend API call or give it a sensible default value in FastAPI.',
      };
    case 'API004':
      return {
        what: 'The frontend payload JSON structure has missing or mismatched fields compared to the backend Pydantic model.',
        why: 'Field names differ between TypeScript types and Python models (e.g., camelCase vs snake_case or renamed keys).',
        impact: 'Requests fail schema validation with HTTP 422, or essential fields arrive as null/undefined.',
        fix: 'Align the TypeScript request body interface with the Pydantic request schema.',
      };
    case 'DB001':
      return {
        what: 'A database model exists in Python code, but the table does not exist in any database migration.',
        why: 'A developer declared a new SQLAlchemy model class but forgot to generate or commit the Alembic migration.',
        impact: 'Queries to this model will crash the backend with an UndefinedTable database error at runtime.',
        fix: 'Run alembic revision --autogenerate to create the missing migration table.',
      };
    case 'DB002':
      return {
        what: 'A column declared on a SQLAlchemy model is missing from the database migration table.',
        why: 'A new field was added to the Python model without an accompanying op.add_column in migrations.',
        impact: 'Database queries selecting or inserting this model will fail with UndefinedColumn errors.',
        fix: 'Add the missing column in an Alembic migration script.',
      };
    case 'DB003':
      return {
        what: 'The column data type in the Python model conflicts with the data type in the database migration.',
        why: 'Type drift between Python declarations and SQL column definitions (e.g. Integer vs Text/String).',
        impact: 'May cause runtime type conversion errors, truncation, or database driver serialization crashes.',
        fix: 'Update either the SQLAlchemy column type or the migration definition to ensure consistent types.',
      };
    case 'DB007':
      return {
        what: 'The Alembic migration revision chain is broken or points to a non-existent down_revision.',
        why: 'Merge conflict resolutions or deleted migration files created disconnected heads or missing links.',
        impact: 'Database migrations cannot be applied in automated deployments (alembic upgrade head will fail).',
        fix: 'Fix the down_revision pointer in the migration script to correctly chain from the parent revision.',
      };
    default:
      return {
        what: `GhostFlow detected a verified contract inconsistency for rule ${ruleId}: ${title}.`,
        why: 'Static analysis observed a structural discrepancy between communicating components.',
        impact: 'Can lead to runtime errors, unhandled exceptions, or schema validation rejections.',
        fix: 'Inspect the verified source evidence below to reconcile the interface definitions.',
      };
  }
}

export function Dashboard({ onBack }: { onBack: () => void }) {
  const [projectPath, setProjectPath] = useState(DEMO_PATH);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);
  const [selectedRootCause, setSelectedRootCause] = useState<RootCauseCandidate | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const isMountedRef = useRef(true);

  // Backend Health Monitoring
  const [backendHealth, setBackendHealth] = useState<'checking' | 'connected' | 'disconnected'>('checking');
  const [backendHealthMsg, setBackendHealthMsg] = useState<string>('');

  // Project Connection & Multi-Category Dashboard State
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [isReadOnlyRepo, setIsReadOnlyRepo] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | FindingCategory>('all');
  const [scanStage, setScanStage] = useState<'idle' | 'validating' | 'preparing' | 'analyzing' | 'building' | 'completed'>('idle');
  const [scanElapsedSeconds, setScanElapsedSeconds] = useState(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (loading) {
      setScanElapsedSeconds(0);
      timer = setInterval(() => {
        setScanElapsedSeconds((s) => s + 1);
      }, 1000);
    } else {
      setScanElapsedSeconds(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [loading]);

  async function verifyBackendHealth() {
    setBackendHealth('checking');
    setBackendHealthMsg('');
    try {
      if (typeof checkHealth === 'function') {
        await checkHealth();
        if (isMountedRef.current) {
          setBackendHealth('connected');
        }
      } else if (isMountedRef.current) {
        setBackendHealth('connected');
      }
    } catch (err) {
      if (isMountedRef.current) {
        setBackendHealth('disconnected');
        setBackendHealthMsg(err instanceof Error ? err.message : 'Backend scanner offline');
      }
    }
  }

  // Scan History State
  const [historyList, setHistoryList] = useState<ScanHistorySummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isHistorical, setIsHistorical] = useState(false);
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const [activeScanTimestamp, setActiveScanTimestamp] = useState<string | null>(null);
  const [showScorecardModal, setShowScorecardModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showPlainEnglish, setShowPlainEnglish] = useState(false);

  // OpenAPI Validation State
  const [openapiPath, setOpenapiPath] = useState('');
  const [autoDetectOpenapi, setAutoDetectOpenapi] = useState(true);
  const [findingGroup, setFindingGroup] = useState<'source' | 'openapi'>('source');
  const [selectedDisagreement, setSelectedDisagreement] = useState<OpenApiDisagreement | null>(null);

  // Repair Assistant State
  const [panelTab, setPanelTab] = useState<PanelTab>('details');
  const [explanation, setExplanation] = useState<RepairExplanation | null>(null);
  const [proposal, setProposal] = useState<PatchProposal | null>(null);
  const [repairLoading, setRepairLoading] = useState(false);
  const [repairError, setRepairError] = useState('');
  const [applyLoading, setApplyLoading] = useState(false);
  const [applyResult, setApplyResult] = useState<RepairApplyResult | null>(null);
  const [rollbackLoading, setRollbackLoading] = useState(false);
  const [rollbackResult, setRollbackResult] = useState<RollbackResult | null>(null);
  const [lastBackupId, setLastBackupId] = useState<string | null>(null);

  // AI Advisory & Multi-File Proposal State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [activeProposal, setActiveProposal] = useState<IntelligentRepairProposal | null>(null);
  const [proposalLoading, setProposalLoading] = useState(false);
  const [proposalError, setProposalError] = useState('');
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [approvalError, setApprovalError] = useState('');
  const [applyProposalLoading, setApplyProposalLoading] = useState(false);
  const [executionResult, setExecutionResult] = useState<ProposalExecutionResult | null>(null);
  const [txRollbackLoading, setTxRollbackLoading] = useState(false);
  const [optInExternalAi, setOptInExternalAi] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReasonText, setRejectReasonText] = useState('');

  async function handleGenerateDeterministicProposal(targetId?: string) {
    const tid = targetId || selectedFinding?.id;
    if (!tid) return;
    setProposalLoading(true);
    setProposalError('');
    setApprovalError('');
    setExecutionResult(null);
    try {
      const res = await generateDeterministicProposal(projectPath, tid);
      setActiveProposal(res);
    } catch (e) {
      setProposalError(e instanceof Error ? e.message : 'Failed to generate deterministic repair proposal');
    } finally {
      setProposalLoading(false);
    }
  }

  async function handleGenerateAiAdvisory(targetId?: string) {
    const tid = targetId || selectedFinding?.id;
    if (!tid) return;
    setAiLoading(true);
    setAiError('');
    setApprovalError('');
    setExecutionResult(null);
    try {
      const res = await generateAiAdvisoryProposal(projectPath, tid, optInExternalAi);
      setActiveProposal(res);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : 'Failed to generate AI advisory proposal');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleApproveActiveProposal() {
    if (!activeProposal) return;
    setApprovalLoading(true);
    setApprovalError('');
    try {
      const res = await approveProposal(activeProposal.proposal_id, projectPath);
      setActiveProposal(res);
    } catch (e) {
      setApprovalError(e instanceof Error ? e.message : 'Failed to approve proposal');
    } finally {
      setApprovalLoading(false);
    }
  }

  async function handleRejectActiveProposal() {
    if (!activeProposal) return;
    setApprovalLoading(true);
    setApprovalError('');
    try {
      const res = await rejectProposal(activeProposal.proposal_id, projectPath, rejectReasonText);
      setActiveProposal(res);
      setShowRejectForm(false);
      setRejectReasonText('');
    } catch (e) {
      setApprovalError(e instanceof Error ? e.message : 'Failed to reject proposal');
    } finally {
      setApprovalLoading(false);
    }
  }

  async function handleApplyActiveProposal() {
    if (!activeProposal) return;
    setApplyProposalLoading(true);
    setApprovalError('');
    try {
      const res = await applyApprovedProposal(activeProposal.proposal_id, projectPath);
      setExecutionResult(res);
      setActiveProposal((prev) => (prev ? { ...prev, approval_state: 'applied' } : null));
      void runScan(projectPath, openapiPath, autoDetectOpenapi, isReadOnlyRepo);
    } catch (e) {
      setApprovalError(e instanceof Error ? e.message : 'Failed to apply repair proposal');
    } finally {
      setApplyProposalLoading(false);
    }
  }

  async function handleRollbackProposalTransaction(txId: string) {
    setTxRollbackLoading(true);
    setApprovalError('');
    try {
      const res = await rollbackTransaction(txId, projectPath);
      setExecutionResult(res);
      void runScan(projectPath, openapiPath, autoDetectOpenapi, isReadOnlyRepo);
    } catch (e) {
      setApprovalError(e instanceof Error ? e.message : 'Failed to rollback repair transaction');
    } finally {
      setTxRollbackLoading(false);
    }
  }

  async function loadHistoryList() {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const items = await listScanHistory();
      if (isMountedRef.current) {
        setHistoryList(items);
      }
    } catch (err) {
      if (isMountedRef.current) {
        setHistoryError(err instanceof Error ? err.message : 'Failed to query scan history');
      }
    } finally {
      if (isMountedRef.current) {
        setHistoryLoading(false);
      }
    }
  }

  useEffect(() => {
    isMountedRef.current = true;
    void verifyBackendHealth();
    void loadHistoryList();
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  async function handleOpenHistoryScan(scanId: string) {
    setLoading(true);
    setError('');
    try {
      const detail = await getScanHistory(scanId);
      setReport(detail.report);
      setProjectPath(detail.project_path);
      setIsHistorical(true);
      setActiveScanId(detail.scan_id);
      setActiveScanTimestamp(detail.timestamp);
      setViewMode('split');
      setFindingGroup('source');
      setSelectedDisagreement(null);
      if (detail.report.findings.length > 0) {
        handleSelectFinding(detail.report.findings[0]);
      } else {
        setSelectedFinding(null);
        setExplanation(null);
        setProposal(null);
        if (detail.report.openapi_disagreements && detail.report.openapi_disagreements.length > 0) {
          setSelectedDisagreement(detail.report.openapi_disagreements[0]);
          setFindingGroup('openapi');
        }
      }
      setSelectedNode(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load historical scan');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteHistoryScan(scanId: string) {
    try {
      await deleteScanHistory(scanId);
      setHistoryList((prev) => prev.filter((item) => item.scan_id !== scanId));
      setDeleteConfirmId(null);
      if (activeScanId === scanId && isHistorical) {
        setIsHistorical(false);
      }
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Failed to delete scan entry');
    }
  }

  async function loadRepairData(finding: Finding, path = projectPath) {
    setRepairLoading(true);
    setRepairError('');
    try {
      const [expl, prop] = await Promise.all([
        explainFinding(path, finding),
        proposePatch(path, finding),
      ]);
      setExplanation(expl);
      setProposal(prop);
    } catch (e) {
      setRepairError(e instanceof Error ? e.message : 'Failed to generate repair proposal');
    } finally {
      setRepairLoading(false);
    }
  }

  function handleSelectFinding(f: Finding) {
    setSelectedFinding(f);
    setSelectedDisagreement(null);
    setSelectedNode(null);
    setApplyResult(null);
    setRollbackResult(null);
    setAiError('');
    setActiveProposal(null);
    setProposalError('');
    setApprovalError('');
    setExecutionResult(null);
    setShowRejectForm(false);
    setRejectReasonText('');
    void loadRepairData(f);
  }

  function cancelScan() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setLoading(false);
    setScanStage('idle');
    setError('Scan was cancelled.');
  }

  async function runScan(
    path = projectPath,
    customOpenapiPath = openapiPath,
    customAutoDetect = autoDetectOpenapi,
    isReadOnly = isReadOnlyRepo
  ) {
    const isRemote = path.trim().startsWith('https://github.com/');
    setLoading(true);
    setScanStage(isRemote ? 'validating' : 'validating');
    setError('');
    setIsHistorical(false);
    setIsReadOnlyRepo(isReadOnly || isRemote);
    setSelectedDisagreement(null);
    abortControllerRef.current = new AbortController();

    try {
      if (isRemote) {
        setScanStage('preparing');
      } else {
        setScanStage('analyzing');
      }
      const result = (customOpenapiPath.trim() || !customAutoDetect)
        ? await scanProject(path, customOpenapiPath.trim() || undefined, customAutoDetect)
        : await scanProject(path);
      setScanStage('building');
      setBackendHealth('connected');
      setReport(result);
      setActiveScanId(result.scan_id ?? null);
      setActiveScanTimestamp(result.timestamp ?? null);
      setFindingGroup('source');
      setScanStage('completed');
      if (result.findings.length > 0) {
        handleSelectFinding(result.findings[0]);
      } else {
        setSelectedFinding(null);
        setExplanation(null);
        setProposal(null);
        if (result.openapi_disagreements && result.openapi_disagreements.length > 0) {
          setSelectedDisagreement(result.openapi_disagreements[0]);
          setFindingGroup('openapi');
        }
      }
      setSelectedNode(null);
      void loadHistoryList();
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        setError('Scan was cancelled.');
        setScanStage('idle');
        return;
      }
      const msg = e instanceof Error ? e.message : 'Unknown scan error';
      setError(msg);
      setScanStage('idle');
      if (
        (typeof ApiError === 'function' && e instanceof ApiError && (e.isOffline || e.isTimeout)) ||
        msg.includes('unavailable') ||
        msg.includes('unreachable') ||
        msg.includes('Failed to fetch') ||
        msg.includes('timed out')
      ) {
        setBackendHealth('disconnected');
        setBackendHealthMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  }


  async function handleApplyPatch() {
    if (!proposal || !report) return;
    setApplyLoading(true);
    setRepairError('');
    try {
      const res = await applyPatch(projectPath, proposal, report.findings);
      setApplyResult(res);
      setRollbackResult(null);
      if (res.backup_id) {
        setLastBackupId(res.backup_id);
      }
      if (res.verification) {
        // Update report with the fresh verified scan findings
        setReport({
          ...report,
          findings: res.verification.new_findings,
        });
        // If current finding was resolved, select next or keep
        const stillExists = res.verification.new_findings.find((f) => f.id === selectedFinding?.id);
        if (stillExists) {
          setSelectedFinding(stillExists);
        }
      }
    } catch (e) {
      setRepairError(e instanceof Error ? e.message : 'Failed to apply patch');
    } finally {
      setApplyLoading(false);
    }
  }

  async function handleRollbackPatch() {
    const backupId = applyResult?.backup_id || lastBackupId;
    if (!backupId || !report) return;
    setRollbackLoading(true);
    setRepairError('');
    try {
      const res = await rollbackPatch(projectPath, backupId, report.findings);
      setRollbackResult(res);
      setApplyResult(null);
      if (res.verification) {
        setReport({
          ...report,
          findings: res.verification.new_findings,
        });
        if (selectedFinding) {
          void loadRepairData(selectedFinding);
        }
      }
    } catch (e) {
      setRepairError(e instanceof Error ? e.message : 'Failed to rollback patch');
    } finally {
      setRollbackLoading(false);
    }
  }

  const highCount = report?.findings.filter((f) => f.severity === 'high').length ?? 0;
  const mediumCount = report?.findings.filter((f) => f.severity === 'medium').length ?? 0;
  const schemaCount = report?.findings.filter((f) => f.category?.includes('Schema')).length ?? 0;

  const categoryCounts = useMemo(() => {
    return report ? countFindingsByCategory(report.findings) : {
      frontend: 0,
      backend: 0,
      database: 0,
      api: 0,
      configuration: 0,
      integration: 0,
      build: 0,
    };
  }, [report]);

  const [searchQuery, setSearchQuery] = useState('');
  const [hideSymptoms, setHideSymptoms] = useState(false);

  const symptomCount = useMemo(() => {
    return report?.findings.filter((f) => f.is_symptom).length ?? 0;
  }, [report]);

  const filteredFindings = useMemo(() => {
    return (report?.findings ?? []).filter((f) => {
      // 1. Severity filter
      if (filter === 'high' && f.severity !== 'high') return false;
      if (filter === 'medium' && f.severity !== 'medium') return false;
      if (filter === 'schema' && !f.category?.includes('Schema')) return false;

      // 2. Category filter
      if (categoryFilter !== 'all') {
        const cat = getFindingCategory(f);
        if (cat !== categoryFilter) return false;
      }

      // 3. Root-cause isolation filter
      if (selectedRootCause && !selectedRootCause.finding_ids.includes(f.id)) {
        return false;
      }

      // 4. Suppressed symptom filter
      if (hideSymptoms && f.is_symptom && !selectedRootCause) {
        return false;
      }

      // 5. Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesTitle = f.title.toLowerCase().includes(q);
        const matchesRule = f.rule_id.toLowerCase().includes(q);
        const matchesMsg = f.message.toLowerCase().includes(q);
        const matchesEvidence = f.evidence.some(
          (ev) =>
            ev.source.toLowerCase().includes(q) || ev.file.toLowerCase().includes(q)
        );
        if (!matchesTitle && !matchesRule && !matchesMsg && !matchesEvidence) {
          return false;
        }
      }

      return true;
    });
  }, [report, filter, categoryFilter, selectedRootCause, searchQuery]);

  return (
    <div className="shell">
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
          className={`nav brand-button ${viewMode === 'impact' ? 'active' : ''}`}
          onClick={() => setViewMode('impact')}
        >
          <GitBranch size={17} /> Change Impact
        </button>
        <button
          className={`nav brand-button ${viewMode === 'verify' ? 'active' : ''}`}
          onClick={() => setViewMode('verify')}
        >
          <ShieldCheck size={17} /> Verification
        </button>
        <button
          className={`nav brand-button ${viewMode === 'history' ? 'active' : ''}`}
          onClick={() => {
            setViewMode('history');
            void loadHistoryList();
          }}
        >
          <History size={17} /> Scan history
          {historyList.length > 0 && <span className="history-badge">{historyList.length}</span>}
        </button>
        <button
          className={`nav brand-button ${viewMode === 'cloud' ? 'active' : ''}`}
          onClick={() => setViewMode('cloud')}
        >
          <Cloud size={17} /> Cloud Workspace
        </button>

        <div className="sidebar-bottom">
          <div className="privacy-icon"><ShieldCheck size={18} /></div>
          <b>Local-first by design</b>
          <p>Analysis, repair proposals, and graph generation run entirely on your machine. Source code is never sent to a cloud or AI service.</p>
          <div className="local-status"><span /> Scanner UI</div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> <b>{viewMode === 'cloud' ? 'Cloud Workspace' : viewMode === 'history' ? 'Scan History' : viewMode === 'graph' ? 'Root-Cause Graph' : viewMode === 'list' ? 'API Contracts' : viewMode === 'impact' ? 'Change Impact' : viewMode === 'verify' ? 'Independent Verification' : 'Overview'}</b>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ThemeSelector />

            <button
              type="button"
              className="btn-scorecard-action"
              onClick={() => setShowScorecardModal(true)}
              title="View Release Readiness Scorecard"
              style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 6, background: '#131b26', border: '1px solid #263345', color: '#e2e8f0', fontSize: '0.78rem', cursor: 'pointer' }}
            >
              <ShieldCheck size={13} style={{ color: '#4ade80' }} />
              <span>Scorecard</span>
            </button>

            <button
              type="button"
              className="btn-share-action"
              onClick={() => setShowShareModal(true)}
              title="Export & Share Diagnostic Report"
              style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 6, background: '#131b26', border: '1px solid #263345', color: '#e2e8f0', fontSize: '0.78rem', cursor: 'pointer' }}
            >
              <Sparkles size={13} style={{ color: '#00f0ff' }} />
              <span>Share Report</span>
            </button>

            <UserMenu />
            {isReadOnlyRepo && (
              <span className="badge-readonly" title="Remote or external repository analyzed in read-only sandbox">
                <ShieldCheck size={11} style={{ marginRight: 4 }} /> READ-ONLY SANDBOX
              </span>
            )}
            <button
              type="button"
              className="btn-connect-project"
              onClick={() => setShowConnectModal(true)}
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
                  className="health-retry-btn"
                  onClick={() => void verifyBackendHealth()}
                  aria-label="Retry backend connection"
                >
                  <RefreshCw size={11} /> Retry
                </button>
              )}
            </div>
            <div className="local-pill"><span /> LOCAL ENVIRONMENT</div>
          </div>
        </header>

        <section className="content">
          {viewMode === 'cloud' ? (
            <CloudWorkspace onBackToLocal={() => setViewMode('split')} />
          ) : viewMode === 'history' ? (
            <HistoryView
              historyList={historyList}
              loading={historyLoading}
              error={historyError}
              onRefresh={() => void loadHistoryList()}
              onOpenScan={(scanId) => void handleOpenHistoryScan(scanId)}
              onDeleteScan={(scanId) => void handleDeleteHistoryScan(scanId)}
              deleteConfirmId={deleteConfirmId}
              setDeleteConfirmId={setDeleteConfirmId}
              onRunDemo={() => {
                setProjectPath(DEMO_PATH);
                setViewMode('split');
                void runScan(DEMO_PATH);
              }}
              onSwitchToCloud={() => setViewMode('cloud')}
            />
          ) : viewMode === 'impact' ? (
            <ChangeImpactView projectPath={projectPath} />
          ) : viewMode === 'verify' ? (
            <VerificationView projectPath={projectPath} currentFindings={report?.findings} />
          ) : (
            <>
              {report && (
                <div className="compact-project-bar">
                  <div className="compact-project-info">
                    <FolderGit2 size={16} style={{ color: 'var(--accent-lime)' }} />
                    <span className="compact-project-label">Active Project:</span>
                    <code className="compact-project-path">{projectPath}</code>
                    <span
                      className={`scan-mode-badge ${report.scan_mode === 'static_and_openapi' ? 'openapi' : 'static'}`}
                      data-testid="compact-scan-mode-badge"
                    >
                      {report.scan_mode === 'static_and_openapi' ? (
                        <>
                          <BookOpen size={12} />
                          <span>Static + OpenAPI</span>
                        </>
                      ) : (
                        <>
                          <Code2 size={12} />
                          <span>Static Analysis</span>
                        </>
                      )}
                    </span>
                    {isReadOnlyRepo && (
                      <span className="badge-readonly" title="Remote or external repository analyzed in read-only sandbox">
                        <ShieldCheck size={11} style={{ marginRight: 4 }} /> READ-ONLY
                      </span>
                    )}
                    {Boolean(report.monorepo_structure?.is_monorepo) && (
                      <span className="badge-monorepo" title="Multi-root monorepo structure discovered">
                        <Layers size={12} />
                        <span>Monorepo ({(report.monorepo_structure?.roots_count as number) || 0} roots)</span>
                      </span>
                    )}
                  </div>
                  <div className="compact-project-stats">
                    <span className="compact-stat-pill"><b>{report.findings.length}</b> findings</span>
                    <span className="compact-stat-pill"><b>{report.frontend_calls}</b> calls</span>
                    <span className="compact-stat-pill"><b>{report.backend_routes}</b> routes</span>
                    <button
                      type="button"
                      className="btn-compact-rescan"
                      onClick={() => void runScan()}
                      disabled={loading}
                      title="Run fresh scan on active project"
                    >
                      <RefreshCw size={12} className={loading ? 'spin' : ''} /> Rescan
                    </button>
                  </div>
                </div>
              )}
              <div className={`hero ${report ? 'hero-compact' : ''}`}>
            <div>
              <div className="eyebrow"><span /> EVIDENCE-BACKED REPAIR ASSISTANT</div>
              <h1>Trace the failure<br /><em>through the graph.</em></h1>
              <p>Explore relationships across frontend calls, backend routes, and schemas. Inspect root-cause explanations and safely apply deterministic code patches with rollback verification.</p>
            </div>
            {!report && (
              <div className="hero-art">
                <div className="core"><GitBranch size={26} /></div>
                <div className="node node-a"><Code2 size={15} /></div>
                <div className="node node-b"><Wrench size={15} /></div>
                <div className="node node-c"><ShieldAlert size={15} /></div>
              </div>
            )}
          </div>

          <div className="scan-panel">
            <div className="scan-title">
              <div className="scan-icon"><FolderSearch size={19} /></div>
              <div>
                <b>Scan a local project</b>
                <span>Enter a directory path accessible to the local GhostFlow scanner API.</span>
              </div>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); void runScan(); }} className="scan-form">
              <input
                value={projectPath}
                onChange={(e) => setProjectPath(e.target.value)}
                aria-label="Project path"
                placeholder="/path/to/your/project"
              />
              <button disabled={loading || !projectPath.trim()}>
                {loading ? <><span className="spinner" /> Scanning…</> : <><FolderSearch size={17} /> Run scan <ArrowUpRight size={16} /></>}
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
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="demo-link"
                style={{ color: '#00f0ff', borderColor: 'rgba(0, 240, 255, 0.35)' }}
                onClick={() => setShowConnectModal(true)}
              >
                <FolderPlus size={13} /> Connect / Browse Codebases <ArrowUpRight size={13} />
              </button>
              <button className="demo-link" onClick={() => { setProjectPath(DEMO_PATH); void runScan(DEMO_PATH); }}>
                Run demo project <ArrowUpRight size={13} />
              </button>
              <button className="demo-link" onClick={() => { setProjectPath(UNFAMILIAR_PATH); void runScan(UNFAMILIAR_PATH); }}>
                Run unfamiliar project test <ArrowUpRight size={13} />
              </button>
            </div>
            {loading && (
              <div className="scan-progress-strip" role="status" aria-label="Scan in progress" style={{ marginTop: 16 }}>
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
                  onClick={cancelScan}
                  aria-label="Cancel scan"
                >
                  <StopCircle size={14} style={{ marginRight: 4 }} /> Cancel Scan
                </button>
              </div>
            )}
            {error && <div className="error"><AlertTriangle size={16} />{error}</div>}
          </div>

          {report ? (
            <>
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
                      onClick={() => {
                        setViewMode('history');
                        void loadHistoryList();
                      }}
                    >
                      <History size={14} /> View all scans
                    </button>
                    <button
                      className="btn-history-rescan"
                      onClick={() => void runScan(report.project_path)}
                    >
                      <RefreshCw size={14} /> Run fresh scan
                    </button>
                  </div>
                </div>
              )}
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
                    <button
                      className={`view-btn ${(viewMode as ViewMode) === 'impact' ? 'active' : ''}`}
                      onClick={() => setViewMode('impact')}
                    >
                      <GitBranch size={14} /> Change Impact
                    </button>
                    <button
                      className={`view-btn ${(viewMode as ViewMode) === 'verify' ? 'active' : ''}`}
                      onClick={() => setViewMode('verify')}
                    >
                      <ShieldCheck size={14} /> Verification
                    </button>
                  </div>
                  <div className="scanned-label">
                    <CheckCircle2 size={13} /> SCANNED
                  </div>
                </div>
              </div>

              {/* Metrics */}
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

              {/* Multi-Category Dashboard Matrix */}
              <div className="category-matrix-strip" role="region" aria-label="Defects by category">
                {CATEGORY_ORDER.map((catKey) => {
                  const meta = CATEGORIES[catKey];
                  const count = categoryCounts[catKey];
                  const isActive = categoryFilter === catKey;
                  return (
                    <button
                      key={catKey}
                      type="button"
                      className={`category-card ${count > 0 ? 'has-findings' : ''} ${isActive ? 'active' : ''}`}
                      style={{ '--cat-accent': meta.accentColor } as React.CSSProperties}
                      onClick={() => setCategoryFilter(isActive ? 'all' : catKey)}
                      aria-label={`${meta.label}: ${count} defects`}
                    >
                      <div className="category-card-top">
                        <span>{meta.shortLabel}</span>
                        <span style={{ color: meta.accentColor }}>●</span>
                      </div>
                      <div className="category-card-num">{count}</div>
                    </button>
                  );
                })}
              </div>

              {/* Root-Cause Intelligence Matrix (Phase 4) */}
              {report.root_causes && report.root_causes.length > 0 && (
                <div className="rc-matrix-section" role="region" aria-label="Root-cause intelligence candidates">
                  <div className="rc-matrix-header">
                    <div className="rc-matrix-title-group">
                      <h3>
                        <Sparkles size={16} style={{ color: '#f43f5e' }} />
                        Root-Cause Candidates
                      </h3>
                      <span className="rc-order-badge">{report.root_causes.length} identified</span>
                      <span className="rc-matrix-subtitle">
                        Deterministic causal groupings identifying shared origins of defects
                      </span>
                    </div>
                    {selectedRootCause && (
                      <button
                        type="button"
                        className="rc-clear-filter-btn"
                        onClick={() => setSelectedRootCause(null)}
                      >
                        <RotateCcw size={12} /> Clear Filter
                      </button>
                    )}
                  </div>

                  <div className="rc-matrix-cards">
                    {report.root_causes.map((rc) => {
                      const isSelected = selectedRootCause?.id === rc.id;
                      const stateClass =
                        rc.state === 'CONFIRMED' ? 'badge-confirmed' : rc.state === 'LIKELY' ? 'badge-likely' : 'badge-possible';
                      return (
                        <div
                          key={rc.id}
                          role="button"
                          tabIndex={0}
                          className={`rc-card ${isSelected ? 'active' : ''}`}
                          onClick={() => {
                            if (isSelected) {
                              setSelectedRootCause(null);
                            } else {
                              setSelectedRootCause(rc);
                              if (rc.finding_ids.length > 0) {
                                const firstFinding = report.findings.find((f) => f.id === rc.finding_ids[0]);
                                if (firstFinding) handleSelectFinding(firstFinding);
                              }
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              setSelectedRootCause(isSelected ? null : rc);
                            }
                          }}
                        >
                          <div className="rc-card-top">
                            <span className="rc-order-badge">#{rc.suggested_order}</span>
                            <span className={`rc-state-badge ${stateClass}`}>{rc.state}</span>
                          </div>
                          <div className="rc-card-title">{rc.title}</div>
                          <div className="rc-card-desc">{rc.description}</div>
                          <div className="rc-card-action">
                            <b>Action:</b> {rc.recommended_action}
                          </div>
                          <div className="rc-card-impact">
                            <span>{rc.impact_summary}</span>
                            <span>•</span>
                            <span>{Math.round(rc.confidence * 100)}% conf</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Interactive Dependency Graph View (Visible in split & graph modes) */}
              {viewMode !== 'list' && (
                <GraphView
                  graph={report.graph ?? { nodes: [], edges: [] }}
                  selectedFinding={selectedFinding}
                  selectedRootCause={selectedRootCause}
                  selectedNode={selectedNode}
                  onSelectNode={(node) => {
                    setSelectedNode(node);
                    setPanelTab('details');
                    if (node?.type === 'root_cause' && node.metadata?.root_cause_id) {
                      const matchedRc = report.root_causes?.find((r) => r.id === node.metadata.root_cause_id);
                      if (matchedRc) setSelectedRootCause(matchedRc);
                    } else if (node?.metadata?.finding_id) {
                      const matched = report.findings.find((f) => f.id === node.metadata.finding_id);
                      if (matched) {
                        handleSelectFinding(matched);
                      }
                    }
                  }}
                  onSelectFinding={(f) => {
                    if (f) {
                      handleSelectFinding(f);
                    } else {
                      setSelectedFinding(null);
                    }
                  }}
                  onSelectRootCause={setSelectedRootCause}
                  findings={report.findings}
                />
              )}

              {/* Main Results Grid */}
              <div className="results-grid">
                {/* Findings List Column */}
                {viewMode !== 'graph' && (
                  <section className="findings-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Contract findings</h2>
                        <p>Verified static mismatches across client & server</p>
                      </div>
                      <span className="count-badge">
                        {findingGroup === 'source' ? filteredFindings.length : (report.openapi_disagreements?.length ?? 0)}
                      </span>
                    </div>

                    {selectedRootCause && (
                      <div className="rc-active-banner">
                        <div className="rc-active-banner-info">
                          <Sparkles size={16} style={{ color: '#f43f5e' }} />
                          <span>
                            Isolating Root Cause: <b>{selectedRootCause.title}</b> ({selectedRootCause.finding_ids.length} linked issues)
                          </span>
                        </div>
                        <button
                          type="button"
                          className="rc-clear-filter-btn"
                          onClick={() => setSelectedRootCause(null)}
                        >
                          Show All
                        </button>
                      </div>
                    )}

                    <div className="findings-search-row">
                      <Search size={14} className="findings-search-icon" />
                      <input
                        type="text"
                        className="findings-search-input"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter findings by rule, route, or message..."
                        aria-label="Filter findings"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          className="btn-clear-search"
                          onClick={() => setSearchQuery('')}
                          aria-label="Clear search"
                        >
                          ×
                        </button>
                      )}
                    </div>

                    {(report.scan_mode === 'static_and_openapi' || (report.openapi_disagreements && report.openapi_disagreements.length > 0)) && (
                      <div className="finding-group-tabs" role="tablist" aria-label="Finding groups">
                        <button
                          className={`group-tab-btn ${findingGroup === 'source' ? 'active' : ''}`}
                          onClick={() => {
                            setFindingGroup('source');
                            if (filteredFindings.length > 0 && !selectedFinding) {
                              handleSelectFinding(filteredFindings[0]);
                            }
                          }}
                        >
                          <Code2 size={14} />
                          <span>Source Code Findings</span>
                          <span className="group-badge">{report.findings.length}</span>
                        </button>
                        <button
                          className={`group-tab-btn ${findingGroup === 'openapi' ? 'active openapi' : ''}`}
                          onClick={() => {
                            setFindingGroup('openapi');
                            setSelectedFinding(null);
                            setSelectedNode(null);
                            if (report.openapi_disagreements && report.openapi_disagreements.length > 0 && !selectedDisagreement) {
                              setSelectedDisagreement(report.openapi_disagreements[0]);
                            }
                          }}
                        >
                          <BookOpen size={14} />
                          <span>OpenAPI Disagreements</span>
                          <span className="group-badge">{report.openapi_disagreements?.length ?? 0}</span>
                        </button>
                      </div>
                    )}

                    {findingGroup === 'openapi' ? (
                      <div>
                        <div className="openapi-notice-banner" data-testid="openapi-notice-banner">
                          <Info size={16} />
                          <div>
                            <b>Secondary Specification Evidence:</b> Disagreements with <code>{report.openapi_info?.title || 'OpenAPI spec'}</code> (v{report.openapi_info?.version || 'unknown'}). OpenAPI files may lag implementation or represent future revisions. Automated code patches are disabled for specification disagreements to protect source integrity.
                          </div>
                        </div>

                        {(!report.openapi_disagreements || report.openapi_disagreements.length === 0) ? (
                          <div className="empty">
                            <CheckCircle2 size={28} />
                            <b>No specification disagreements</b>
                            <span>All extracted frontend calls and backend routes match the OpenAPI specification.</span>
                          </div>
                        ) : (
                          <div className="finding-list">
                            {report.openapi_disagreements.map((d) => (
                              <button
                                key={d.id}
                                className={`finding ${selectedDisagreement?.id === d.id ? 'selected' : ''}`}
                                onClick={() => {
                                  setSelectedDisagreement(d);
                                  setSelectedFinding(null);
                                  setSelectedNode(null);
                                }}
                              >
                                <div className={`finding-symbol ${d.severity}`}><BookOpen size={17} /></div>
                                <div className="finding-copy">
                                  <div className="finding-meta">
                                    <span>{d.rule_id}</span>
                                    <span className="category-pill">{d.category}</span>
                                    <span className={`severity ${d.severity}`}>{d.severity}</span>
                                  </div>
                                  <b>{d.title}</b>
                                  <p>{d.message}</p>
                                  <span className="confidence">{Math.round(d.confidence * 100)}% confidence</span>
                                </div>
                                <ArrowUpRight size={16} className="finding-arrow" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="unified-filter-toolbar">
                          <div className="toolbar-row">
                            <div className="category-filter-bar" role="group" aria-label="Filter by category">
                              <button
                                type="button"
                                className={`cat-filter-btn ${categoryFilter === 'all' ? 'active' : ''}`}
                                onClick={() => setCategoryFilter('all')}
                              >
                                All Categories <span className="cat-filter-count">{report.findings.length}</span>
                              </button>
                              {CATEGORY_ORDER.map((catKey) => {
                                const meta = CATEGORIES[catKey];
                                const count = categoryCounts[catKey];
                                return (
                                  <button
                                    key={catKey}
                                    type="button"
                                    className={`cat-filter-btn ${categoryFilter === catKey ? 'active' : ''}`}
                                    onClick={() => setCategoryFilter(catKey)}
                                  >
                                    {meta.shortLabel} <span className="cat-filter-count">{count}</span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="filter-tabs" role="tablist" aria-label="Filter findings">
                              <button
                                className={`filter-tab ${filter === 'all' ? 'active' : ''}`}
                                onClick={() => setFilter('all')}
                              >
                                All <span>{report.findings.length}</span>
                              </button>
                              <button
                                className={`filter-tab ${filter === 'high' ? 'active' : ''}`}
                                onClick={() => setFilter('high')}
                              >
                                High <span>{highCount}</span>
                              </button>
                              <button
                                className={`filter-tab ${filter === 'medium' ? 'active' : ''}`}
                                onClick={() => setFilter('medium')}
                              >
                                Medium <span>{mediumCount}</span>
                              </button>
                              <button
                                className={`filter-tab ${filter === 'schema' ? 'active' : ''}`}
                                onClick={() => setFilter('schema')}
                              >
                                Schema <span>{schemaCount}</span>
                              </button>
                              {symptomCount > 0 && !selectedRootCause && (
                                <button
                                  type="button"
                                  className={`symptom-toggle-btn ${hideSymptoms ? 'active' : ''}`}
                                  onClick={() => setHideSymptoms(!hideSymptoms)}
                                  title={hideSymptoms ? 'Show all findings including secondary symptoms' : 'Hide secondary symptoms grouped under root causes'}
                                >
                                  <GitFork size={13} />
                                  <span>{hideSymptoms ? `Show ${symptomCount} Symptoms` : `Hide ${symptomCount} Symptoms`}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {filteredFindings.length === 0 ? (
                          <div className="empty">
                            <CheckCircle2 size={28} />
                            <b>No findings in this view</b>
                            <span>{report.findings.length === 0 ? 'All extracted contracts matched without defects.' : 'No issues match the selected filter.'}</span>
                          </div>
                        ) : (
                          <div className="finding-list">
                            {filteredFindings.map((f) => {
                              const cat = getFindingCategory(f);
                              const catMeta = CATEGORIES[cat];
                              return (
                                <button
                                  key={f.id}
                                  className={`finding ${selectedFinding?.id === f.id && !selectedNode ? 'selected' : ''}`}
                                  onClick={() => handleSelectFinding(f)}
                                >
                                  <div className={`finding-symbol ${f.severity}`}><AlertTriangle size={17} /></div>
                                  <div className="finding-copy">
                                    <div className="finding-meta">
                                      <span>{f.rule_id}</span>
                                      <span className={`category-pill badge-cat-${cat}`}>{catMeta.shortLabel}</span>
                                      <span className={`severity ${f.severity}`}>{f.severity}</span>
                                      {f.is_symptom && (
                                        <span className="badge-symptom" title={f.suppression_reason || 'Grouped under root cause'}>
                                          ↳ Symptom
                                        </span>
                                      )}
                                    </div>
                                    <b>{f.title}</b>
                                    <p>{f.message}</p>
                                    <span className="confidence">{Math.round(f.confidence * 100)}% confidence</span>
                                  </div>
                                  <ArrowUpRight size={16} className="finding-arrow" />
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </section>
                )}

                {/* Evidence, Node Inspection & Repair Assistant Detail Panel */}
                <section className="detail-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>
                        {selectedNode
                          ? 'Node inspection'
                          : findingGroup === 'openapi' && selectedDisagreement
                          ? selectedDisagreement.title
                          : selectedFinding
                          ? selectedFinding.title
                          : 'Details'}
                      </h2>
                      <p>
                        {selectedNode
                          ? 'Metadata and verified source evidence'
                          : findingGroup === 'openapi' && selectedDisagreement
                          ? 'Inspect specification disagreement details and evidence'
                          : selectedFinding
                          ? 'Inspect failure path or view proposed repair'
                          : 'Select an issue to begin'}
                      </p>
                    </div>
                    {findingGroup === 'openapi' && selectedDisagreement ? <BookOpen size={18} /> : <FileCode2 size={18} />}
                  </div>

                  {/* Panel Mode Switcher (Failure Path vs Repair Assistant) */}
                  {!selectedNode && findingGroup === 'source' && selectedFinding && (
                    <div className="panel-tabs">
                      <button
                        className={`panel-tab ${panelTab === 'details' ? 'active' : ''}`}
                        onClick={() => setPanelTab('details')}
                      >
                        <FileCode2 size={15} /> Failure path & details
                      </button>
                      <button
                        className={`panel-tab ${panelTab === 'repair' ? 'active' : ''}`}
                        onClick={() => setPanelTab('repair')}
                      >
                        <Wrench size={15} /> Safe Repair Assistant
                        {proposal && (
                          <span className={`repair-badge ${proposal.validation_status}`}>
                            {proposal.can_autofix ? 'Fix available' : 'Guidance'}
                          </span>
                        )}
                      </button>
                    </div>
                  )}

                  {selectedNode ? (
                    <div className="detail-content">
                      <div className="finding-meta">
                        <span className="category-pill" style={{ textTransform: 'uppercase' }}>
                          {selectedNode.type.replace('_', ' ')}
                        </span>
                        <span className={`severity ${selectedNode.role === 'frontend' ? 'low' : selectedNode.role === 'backend' ? 'medium' : 'high'}`}>
                          {selectedNode.role}
                        </span>
                      </div>
                      <h3>{selectedNode.label}</h3>
                      {selectedNode.sublabel && <p style={{ color: '#8899ac', fontFamily: 'DM Mono', fontSize: 11 }}>{selectedNode.sublabel}</p>}

                      {/* Node Metadata Cards */}
                      <div className="node-meta-grid">
                        {Boolean(selectedNode.file) && (
                          <div className="node-meta-item">
                            <div className="node-meta-label">Location</div>
                            <div className="node-meta-val">{selectedNode.file}:{selectedNode.line}</div>
                          </div>
                        )}
                        {Boolean(selectedNode.metadata.method) && (
                          <div className="node-meta-item">
                            <div className="node-meta-label">Method</div>
                            <div className="node-meta-val">{String(selectedNode.metadata.method)}</div>
                          </div>
                        )}
                        {Boolean(selectedNode.metadata.request_type || selectedNode.metadata.request_model) && (
                          <div className="node-meta-item">
                            <div className="node-meta-label">Request Model</div>
                            <div className="node-meta-val">{String(selectedNode.metadata.request_type || selectedNode.metadata.request_model)}</div>
                          </div>
                        )}
                        {Boolean(selectedNode.metadata.response_type || selectedNode.metadata.response_model) && (
                          <div className="node-meta-item">
                            <div className="node-meta-label">Response Model</div>
                            <div className="node-meta-val">{String(selectedNode.metadata.response_type || selectedNode.metadata.response_model)}</div>
                          </div>
                        )}
                      </div>

                      {Boolean(selectedNode.source) && (
                        <>
                          <div className="detail-label">VERIFIED SOURCE CODE</div>
                          <div className="evidence">
                            <div className="evidence-top">
                              <span className={selectedNode.role === 'backend' ? 'backend' : 'frontend'}>{selectedNode.role}</span>
                              <code>{selectedNode.file}:{selectedNode.line}</code>
                            </div>
                            <pre>{selectedNode.source}</pre>
                          </div>
                        </>
                      )}

                      <button
                        className="demo-link"
                        style={{ marginTop: 14 }}
                        onClick={() => setSelectedNode(null)}
                      >
                        ← Return to finding failure path
                      </button>
                    </div>
                  ) : findingGroup === 'openapi' && selectedDisagreement ? (
                    <div className="detail-content" data-testid="disagreement-detail">
                      <div className="finding-meta">
                        <span className={`severity ${selectedDisagreement.severity}`}>{selectedDisagreement.severity} severity</span>
                        <span className="category-pill">{selectedDisagreement.category}</span>
                        <span className="confidence">{selectedDisagreement.rule_id}</span>
                      </div>
                      <h3>{selectedDisagreement.title}</h3>
                      <p>{selectedDisagreement.message}</p>

                      <div className="uncertainty-box">
                        <AlertTriangle size={15} />
                        <div>
                          <b>Specification Uncertainty:</b> {selectedDisagreement.uncertainty_note}
                        </div>
                      </div>

                      {selectedDisagreement.details && Object.keys(selectedDisagreement.details).length > 0 && (
                        <div className="schema-diff-box" style={{ marginTop: 14 }}>
                          <div className="schema-diff-header">
                            <BookOpen size={14} /> SPECIFICATION CONTRACT DETAILS
                          </div>
                          <div className="schema-diff-grid">
                            {Boolean(selectedDisagreement.details.field) && (
                              <div className="schema-diff-item">
                                <div className="schema-diff-label">Field</div>
                                <div className="schema-diff-val">{String(selectedDisagreement.details.field)}</div>
                              </div>
                            )}
                            {Boolean(selectedDisagreement.details.parameter) && (
                              <div className="schema-diff-item">
                                <div className="schema-diff-label">Parameter</div>
                                <div className="schema-diff-val">{String(selectedDisagreement.details.parameter)}</div>
                              </div>
                            )}
                            {Boolean(selectedDisagreement.details.frontend_type) && (
                              <div className="schema-diff-item">
                                <div className="schema-diff-label">Frontend Type</div>
                                <div className="schema-diff-val actual">{String(selectedDisagreement.details.frontend_type)}</div>
                              </div>
                            )}
                            {Boolean(selectedDisagreement.details.backend_type) && (
                              <div className="schema-diff-item">
                                <div className="schema-diff-label">Backend Type</div>
                                <div className="schema-diff-val actual">{String(selectedDisagreement.details.backend_type)}</div>
                              </div>
                            )}
                            {Boolean(selectedDisagreement.details.spec_type) && (
                              <div className="schema-diff-item">
                                <div className="schema-diff-label">Spec Type</div>
                                <div className="schema-diff-val expected">{String(selectedDisagreement.details.spec_type)}</div>
                              </div>
                            )}
                            {Boolean(selectedDisagreement.details.expected_type) && (
                              <div className="schema-diff-item">
                                <div className="schema-diff-label">Expected Type</div>
                                <div className="schema-diff-val expected">{String(selectedDisagreement.details.expected_type)}</div>
                              </div>
                            )}
                            {Boolean(selectedDisagreement.details.openapi_path) && (
                              <div className="schema-diff-item">
                                <div className="schema-diff-label">OpenAPI Path</div>
                                <div className="schema-diff-val">{String(selectedDisagreement.details.openapi_path)}</div>
                              </div>
                            )}
                            {Boolean(selectedDisagreement.details.method) && (
                              <div className="schema-diff-item">
                                <div className="schema-diff-label">Method</div>
                                <div className="schema-diff-val">{String(selectedDisagreement.details.method)}</div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="detail-label">RECOMMENDED ACTION</div>
                      <div className="recommendation">{selectedDisagreement.recommendation}</div>

                      <div className="detail-label">CONTRACT EVIDENCE ({selectedDisagreement.evidence.length})</div>
                      {selectedDisagreement.evidence.map((ev, i) => (
                        <div className="evidence" key={`${ev.file}-${ev.line}-${i}`}>
                          <div className="evidence-top">
                            <span className={ev.role}>{ev.role}</span>
                            <code>{ev.file}:{ev.line}</code>
                          </div>
                          <pre>{ev.source}</pre>
                        </div>
                      ))}

                      <div className="confidence-row">
                        <span>Confidence (secondary evidence)</span>
                        <b>{Math.round(selectedDisagreement.confidence * 100)}%</b>
                      </div>
                      <div className="confidence-track">
                        <span style={{ width: `${selectedDisagreement.confidence * 100}%` }} />
                      </div>
                      <p className="confidence-note">
                        Deterministic confidence based on OpenAPI schema comparison. Automated code patch generation is withheld for specification disagreements to avoid corrupting verified code from out-of-sync specs.
                      </p>
                    </div>
                  ) : selectedFinding ? (
                    panelTab === 'repair' ? (
                      /* Evidence-Backed Repair Assistant View */
                      <div className="detail-content">
                        {repairLoading ? (
                          <div className="empty">
                            <span className="spinner" style={{ width: 22, height: 22 }} />
                            <b>Generating evidence-backed explanation and patch...</b>
                            <span>Running static AST analysis across project files</span>
                          </div>
                        ) : repairError ? (
                          <div className="repair-box">
                            <div className="error"><AlertTriangle size={16} />{repairError}</div>
                            <button
                              className="btn-recheck"
                              onClick={() => selectedFinding && void loadRepairData(selectedFinding)}
                            >
                              <RefreshCw size={14} /> Retry repair analysis
                            </button>
                          </div>
                        ) : (
                          <div className="repair-box">
                            {/* Verification Result Banner (After Apply or Rollback) */}
                            {applyResult?.verification && (
                              <div className="verification-box">
                                <div className="verification-header">
                                  <b><CheckCircle2 size={16} /> Static scan verification report</b>
                                  <span className="res-pill resolved">✓ Applied</span>
                                </div>
                                <div className="verification-stats">
                                  <span className="res-pill resolved">
                                    Resolved: {applyResult.verification.resolved_finding_ids.length}
                                  </span>
                                  <span className="res-pill unchanged">
                                    Still Existing: {applyResult.verification.still_existing_finding_ids?.length ?? applyResult.verification.unchanged_finding_ids.length}
                                  </span>
                                  {applyResult.verification.introduced_finding_ids.length > 0 && (
                                    <span className="res-pill introduced">
                                      New: {applyResult.verification.introduced_finding_ids.length}
                                    </span>
                                  )}
                                  {applyResult.verification.identity_changes && applyResult.verification.identity_changes.length > 0 && (
                                    <span className="res-pill unchanged" style={{ borderColor: '#6688aa', color: '#90b4d4' }}>
                                      Identity Preserved: {applyResult.verification.identity_changes.length}
                                    </span>
                                  )}
                                </div>

                                {applyResult.verification.resolved_finding_ids.length > 0 && (
                                  <p className="verification-note" style={{ color: '#b9f36b' }}>
                                    ✓ Resolved finding: {applyResult.verification.resolved_finding_ids.join(', ')}
                                  </p>
                                )}

                                {(applyResult.verification.still_existing_finding_ids?.length ?? 0) > 0 && (
                                  <p className="verification-note" style={{ color: '#f5be76', marginTop: 4 }}>
                                    ⚠ Remaining defect(s) still active: {(applyResult.verification.still_existing_finding_ids || []).join(', ')}. Contract is partially repaired; subsequent mismatches must be resolved.
                                  </p>
                                )}

                                {applyResult.verification.identity_changes && applyResult.verification.identity_changes.length > 0 && (
                                  <div style={{ marginTop: 8, padding: '6px 10px', background: '#0e1722', borderRadius: 4, border: '1px solid #1e2c3d' }}>
                                    <span style={{ fontSize: 10, color: '#90b4d4', fontWeight: 600 }}>IDENTITY CONTINUITY:</span>
                                    {applyResult.verification.identity_changes.map((ic, i) => (
                                      <p key={i} style={{ fontSize: 11, color: '#c5d1df', margin: '4px 0 0', lineHeight: 1.4 }}>
                                        • [{ic.rule_id}] Preserved continuity from old finding <code>{ic.old_id}</code> to <code>{ic.new_id}</code>: {ic.reason}
                                      </p>
                                    ))}
                                  </div>
                                )}

                                <div className="repair-actions" style={{ marginTop: 12 }}>
                                  <button
                                    className="btn-rollback"
                                    onClick={handleRollbackPatch}
                                    disabled={rollbackLoading}
                                  >
                                    <RotateCcw size={14} /> {rollbackLoading ? 'Rolling back…' : 'Roll back patch'}
                                  </button>
                                  {applyResult.backup_id && (
                                    <span style={{ font: '9px DM Mono', color: '#8899ac' }}>
                                      Backup: {applyResult.backup_id}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}

                            {rollbackResult?.verification && (
                              <div className="verification-box" style={{ borderColor: '#664426', background: '#1c140e' }}>
                                <div className="verification-header">
                                  <b style={{ color: '#f5be76' }}><RotateCcw size={16} /> Rollback completed</b>
                                  <span className="res-pill unchanged">Restored</span>
                                </div>
                                <p className="verification-note" style={{ color: '#c9b29e' }}>
                                  Target file restored from local backup. Fresh static scan confirmed findings state restored.
                                </p>
                              </div>
                            )}

                            {/* Root-Cause Explanation Card */}
                            {explanation && (
                              <div className="repair-card">
                                <div className="repair-card-title">
                                  <span><Sparkles size={16} style={{ color: '#b9f36b' }} /> Root-cause explanation</span>
                                  <span className={`repair-status-pill ${explanation.can_autofix ? 'valid' : 'ambiguous'}`}>
                                    {explanation.can_autofix ? 'Deterministic fix' : 'Architectural guidance'}
                                  </span>
                                </div>
                                <p style={{ color: '#c5d1df', fontSize: 12, margin: '6px 0 12px', lineHeight: 1.6 }}>
                                  {explanation.mismatch_summary}
                                </p>

                                <div className="behavior-grid">
                                  <div className="behavior-item expected">
                                    <div className="behavior-label">Expected behavior</div>
                                    <div className="behavior-text">{explanation.expected_behavior}</div>
                                  </div>
                                  <div className="behavior-item actual">
                                    <div className="behavior-label">Actual behavior</div>
                                    <div className="behavior-text">{explanation.actual_behavior}</div>
                                  </div>
                                </div>

                                <div className="detail-label" style={{ marginTop: 12 }}>WHY THIS REMEDIATION WORKS</div>
                                <div className="recommendation" style={{ background: '#131b24', borderColor: '#233446' }}>
                                  {explanation.why_correction_works}
                                </div>
                              </div>
                            )}

                            {/* Proposed Patch & Unified Diff Preview */}
                            {proposal && proposal.can_autofix && proposal.validation_status === 'valid' ? (
                              <div className="repair-card">
                                <div className="repair-card-title">
                                  <span><Wrench size={16} style={{ color: '#b9f36b' }} /> Proposed patch preview</span>
                                  <span className="repair-status-pill valid">Ready to apply</span>
                                </div>

                                <div style={{ font: '10px DM Mono', color: '#8899ac', marginBottom: 8 }}>
                                  Target: <code>{proposal.file}:{proposal.start_line}-{proposal.end_line}</code>
                                </div>

                                <DiffViewer diff={proposal.diff} file={proposal.file} />

                                <div className="safety-note">
                                  <ShieldCheck size={16} />
                                  <div>
                                    <b>Safety guarantee:</b> Code is never executed. Files are never modified automatically. GhostFlow requires explicit approval and creates a restorable backup before applying any change.
                                  </div>
                                </div>

                                <div className="repair-actions">
                                  <button
                                    className="btn-apply"
                                    onClick={handleApplyPatch}
                                    disabled={applyLoading || isReadOnlyRepo}
                                    title={isReadOnlyRepo ? 'Automatic patch repair is disabled for read-only sandboxed repositories.' : undefined}
                                  >
                                    <CheckCircle2 size={15} />
                                    {applyLoading
                                      ? 'Applying & re-scanning…'
                                      : isReadOnlyRepo
                                      ? 'Read-Only (Repairs Disabled)'
                                      : 'Approve & apply patch'}
                                  </button>
                                  <button
                                    className="btn-recheck"
                                    onClick={() => selectedFinding && void loadRepairData(selectedFinding)}
                                  >
                                    <RefreshCw size={13} /> Re-check
                                  </button>
                                </div>
                              </div>
                            ) : proposal && proposal.validation_status === 'ambiguous' ? (
                              <div className="guidance-box">
                                <div className="guidance-title">
                                  <AlertTriangle size={16} /> Automatic patch withheld (Architectural defect)
                                </div>
                                <p style={{ margin: '0 0 10px', fontSize: 11 }}>
                                  {proposal.explanation}
                                </p>
                                <p style={{ margin: 0, fontSize: 10, color: '#b4a292' }}>
                                  GhostFlow adheres to strict safety principles: when multiple valid resolutions exist (such as creating a new backend route or deleting a duplicated handler), code is not fabricated without developer intent.
                                </p>
                              </div>
                            ) : proposal && proposal.validation_status === 'stale' ? (
                              <div className="error">
                                <AlertTriangle size={16} />
                                <div>
                                  <b>Stale source file:</b> The file content has changed since this proposal was generated. Please run a fresh scan to update.
                                </div>
                              </div>
                            ) : null}

                            {/* Intelligent Coordinated Repair & AI Advisory Layer */}
                            <div className="repair-card" style={{ marginTop: 16, border: '1px solid #4a2870', background: '#130d1e' }} data-testid="ai-advisory-card">
                              <div className="repair-card-title">
                                <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#e9d5ff' }}>
                                  <Sparkles size={16} style={{ color: '#c084fc' }} /> Intelligent Repair & Advisory
                                </span>
                                {activeProposal ? (
                                  <span className={`repair-status-pill ${activeProposal.approval_state}`} style={{ textTransform: 'uppercase', fontSize: 10 }}>
                                    {activeProposal.approval_state.replace('_', ' ')}
                                  </span>
                                ) : (
                                  <span className="repair-status-pill" style={{ background: '#2e1065', color: '#e9d5ff', border: '1px solid #7e22ce' }}>
                                    Multi-File & Root-Cause
                                  </span>
                                )}
                              </div>

                              {!activeProposal && !aiLoading && !proposalLoading && (
                                <div style={{ padding: '8px 0' }}>
                                  <p style={{ color: '#94a3b8', fontSize: 12, margin: '4px 0 12px', lineHeight: 1.5 }}>
                                    Generate an evidence-grounded repair proposal for this finding or root cause. Choose deterministic fix for verified contract mismatches or AI advisory for architectural review.
                                  </p>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                                    <button
                                      className="btn-apply"
                                      onClick={() => handleGenerateDeterministicProposal()}
                                      disabled={proposalLoading || isReadOnlyRepo}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        background: '#1d4ed8',
                                        borderColor: '#2563eb',
                                        cursor: isReadOnlyRepo ? 'not-allowed' : 'pointer',
                                      }}
                                    >
                                      <Wrench size={14} /> Deterministic Coordinated Fix
                                    </button>
                                    <button
                                      className="btn-apply"
                                      onClick={() => handleGenerateAiAdvisory()}
                                      disabled={aiLoading || isReadOnlyRepo}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        background: '#6b21a8',
                                        borderColor: '#9333ea',
                                        cursor: isReadOnlyRepo ? 'not-allowed' : 'pointer',
                                      }}
                                    >
                                      <Sparkles size={14} /> Explain with AI (Advisory)
                                    </button>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#cbd5e1', cursor: 'pointer', marginLeft: 4 }}>
                                      <input
                                        type="checkbox"
                                        checked={optInExternalAi}
                                        onChange={(e) => setOptInExternalAi(e.target.checked)}
                                      />
                                      Opt-in to external AI (credentials scrubbed)
                                    </label>
                                  </div>
                                  {isReadOnlyRepo && (
                                    <span style={{ fontSize: 11, color: '#94a3b8', display: 'block', marginTop: 6 }}>
                                      (Disabled for read-only sandboxed repositories)
                                    </span>
                                  )}
                                </div>
                              )}

                              {(aiLoading || proposalLoading) && (
                                <div className="empty" style={{ padding: '16px 0' }}>
                                  <span className="spinner" style={{ width: 20, height: 20 }} />
                                  <b style={{ color: '#e9d5ff' }}>
                                    {proposalLoading ? 'Generating deterministic multi-file proposal...' : 'Analyzing root-cause evidence with AI safety filter...'}
                                  </b>
                                  <span style={{ color: '#a855f7' }}>Verifying AST syntax & bounding file access</span>
                                </div>
                              )}

                              {(aiError || proposalError) && (
                                <div className="error" style={{ marginTop: 8 }}>
                                  <AlertTriangle size={15} /> {aiError || proposalError}
                                  <button
                                    className="btn-recheck"
                                    onClick={() => handleGenerateAiAdvisory()}
                                    style={{ marginLeft: 8 }}
                                  >
                                    <RefreshCw size={12} /> Retry
                                  </button>
                                </div>
                              )}

                              {approvalError && (
                                <div className="error" style={{ marginTop: 8 }}>
                                  <AlertTriangle size={15} /> {approvalError}
                                </div>
                              )}

                              {activeProposal && (
                                <div className="ai-proposal-content" style={{ marginTop: 12 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                    <span style={{ fontSize: 10, fontFamily: 'DM Mono', color: '#c084fc' }}>
                                      Proposal ID: {activeProposal.proposal_id.slice(0, 16)}… ({activeProposal.proposal_origin})
                                    </span>
                                    <div style={{ display: 'flex', gap: 6 }}>
                                      <button
                                        className="btn-recheck"
                                        onClick={() => handleGenerateAiAdvisory()}
                                        disabled={aiLoading || proposalLoading}
                                        style={{ fontSize: 11, padding: '3px 8px' }}
                                      >
                                        <RefreshCw size={11} /> Re-analyze
                                      </button>
                                    </div>
                                  </div>

                                  <div style={{ color: '#e2e8f0', fontSize: 12, marginBottom: 8, lineHeight: 1.6 }}>
                                    <b style={{ color: '#e9d5ff' }}>Summary:</b> {activeProposal.summary}
                                  </div>

                                  {activeProposal.detailed_explanation && (
                                    <div style={{ color: '#cbd5e1', fontSize: 12, marginBottom: 8, lineHeight: 1.6 }}>
                                      <b style={{ color: '#e9d5ff' }}>Explanation:</b> {activeProposal.detailed_explanation}
                                    </div>
                                  )}

                                  {activeProposal.expected_result && (
                                    <div style={{ color: '#86efac', fontSize: 11, marginBottom: 8 }}>
                                      <b>Expected Outcome:</b> {activeProposal.expected_result}
                                    </div>
                                  )}

                                  {activeProposal.ai_advisory && (
                                    <>
                                      <div style={{ color: '#cbd5e1', fontSize: 12, marginBottom: 12, lineHeight: 1.6 }}>
                                        <b style={{ color: '#e9d5ff' }}>Root cause:</b> {activeProposal.ai_advisory.root_cause_explanation}
                                      </div>

                                      {/* Tripartite Analysis */}
                                      <div className="detail-label" style={{ marginTop: 12, color: '#c084fc' }}>TRIPARTITE ANALYSIS</div>
                                      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8, margin: '8px 0 14px' }}>
                                        {/* Confirmed Evidence */}
                                        <div style={{ background: '#0a1d13', border: '1px solid #166534', borderRadius: 6, padding: '8px 10px' }}>
                                          <div style={{ color: '#4ade80', fontSize: 11, fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <CheckCircle2 size={13} /> Confirmed Evidence ({activeProposal.ai_advisory.analysis.confirmed_evidence.length})
                                          </div>
                                          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, color: '#bbf7d0', lineHeight: 1.5 }}>
                                            {activeProposal.ai_advisory.analysis.confirmed_evidence.map((item, idx) => (
                                              <li key={idx}>{item}</li>
                                            ))}
                                          </ul>
                                        </div>

                                        {/* AI Inferences */}
                                        <div style={{ background: '#1e112a', border: '1px solid #6b21a8', borderRadius: 6, padding: '8px 10px' }}>
                                          <div style={{ color: '#c084fc', fontSize: 11, fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <Sparkles size={13} /> AI Inferences ({activeProposal.ai_advisory.analysis.ai_inferences.length})
                                          </div>
                                          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, color: '#e9d5ff', lineHeight: 1.5 }}>
                                            {activeProposal.ai_advisory.analysis.ai_inferences.map((item, idx) => (
                                              <li key={idx}>{item}</li>
                                            ))}
                                          </ul>
                                        </div>

                                        {/* Unknown Information */}
                                        <div style={{ background: '#241a0b', border: '1px solid #854d0e', borderRadius: 6, padding: '8px 10px' }}>
                                          <div style={{ color: '#facc15', fontSize: 11, fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <Info size={13} /> Unknown Information ({activeProposal.ai_advisory.analysis.unknown_information.length})
                                          </div>
                                          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, color: '#fef08a', lineHeight: 1.5 }}>
                                            {activeProposal.ai_advisory.analysis.unknown_information.map((item, idx) => (
                                              <li key={idx}>{item}</li>
                                            ))}
                                          </ul>
                                        </div>
                                      </div>

                                      {/* Confidence Score */}
                                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', background: '#181226', padding: '8px 10px', borderRadius: 6, marginBottom: 12 }}>
                                        <div>
                                          <span style={{ fontSize: 10, color: '#a855f7', textTransform: 'uppercase', fontWeight: 700 }}>Confidence:</span>{' '}
                                          <span style={{ fontSize: 12, fontWeight: 700, color: activeProposal.ai_advisory.confidence_score >= 0.7 ? '#4ade80' : '#facc15' }}>
                                            {Math.round(activeProposal.ai_advisory.confidence_score * 100)}%
                                          </span>
                                        </div>
                                        <div style={{ fontSize: 11, color: '#94a3b8' }}>
                                          {activeProposal.ai_advisory.confidence_explanation}
                                        </div>
                                      </div>
                                    </>
                                  )}

                                  {/* Multi-File Diffs */}
                                  {activeProposal.affected_files && activeProposal.affected_files.length > 0 && (
                                    <div style={{ marginTop: 12 }}>
                                      <div className="detail-label" style={{ color: '#c084fc' }}>
                                        PROPOSED CHANGES ({activeProposal.affected_files.length} FILE{activeProposal.affected_files.length !== 1 ? 'S' : ''})
                                      </div>
                                      {activeProposal.affected_files.map((file) => (
                                        <div key={file.rel_path} style={{ marginBottom: 10 }}>
                                          <div style={{ font: '10px DM Mono', color: '#94a3b8', marginBottom: 4 }}>
                                            File: <code>{file.rel_path}</code> ({file.hunks.length} hunk{file.hunks.length !== 1 ? 's' : ''})
                                          </div>
                                          <DiffViewer diff={file.diff} file={file.rel_path} />
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Execution Result & Verification Report */}
                                  {executionResult && (
                                    <div style={{
                                      marginTop: 12,
                                      padding: 10,
                                      borderRadius: 6,
                                      background: executionResult.success ? '#062d18' : '#331010',
                                      border: executionResult.success ? '1px solid #16a34a' : '1px solid #dc2626',
                                    }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12, color: executionResult.success ? '#4ade80' : '#f87171' }}>
                                        {executionResult.success ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                                        Transaction State: {executionResult.state.toUpperCase()}
                                      </div>
                                      {executionResult.verification && (
                                        <div style={{ marginTop: 6, fontSize: 11, color: '#e2e8f0', lineHeight: 1.5 }}>
                                          <div><b>Verification:</b> {executionResult.verification.message}</div>
                                          <div>Resolved Findings: {executionResult.verification.resolved_finding_ids.join(', ') || 'None'}</div>
                                          {executionResult.verification.still_existing_finding_ids.length > 0 && (
                                            <div style={{ color: '#facc15' }}>Still Existing: {executionResult.verification.still_existing_finding_ids.join(', ')}</div>
                                          )}
                                          {executionResult.verification.introduced_finding_ids.length > 0 && (
                                            <div style={{ color: '#f87171' }}>Introduced Regressions: {executionResult.verification.introduced_finding_ids.join(', ')}</div>
                                          )}
                                        </div>
                                      )}
                                      {executionResult.restored_files && executionResult.restored_files.length > 0 && (
                                        <div style={{ marginTop: 4, fontSize: 11, color: '#fdba74' }}>
                                          Restored files: {executionResult.restored_files.join(', ')}
                                        </div>
                                      )}
                                      {executionResult.error_message && (
                                        <div style={{ marginTop: 4, fontSize: 11, color: '#f87171' }}>
                                          Error: {executionResult.error_message}
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* Developer Approval & Lifecycle Controls */}
                                  <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid #332047' }}>
                                    {activeProposal.approval_state === 'pending_review' && (
                                      <div>
                                        <div style={{ fontSize: 11, color: '#cbd5e1', marginBottom: 8 }}>
                                          Developer review required. Explicit approval verifies hashes and signs proposal server-side.
                                        </div>
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <button
                                            className="btn-apply"
                                            onClick={handleApproveActiveProposal}
                                            disabled={approvalLoading || isReadOnlyRepo}
                                            style={{ background: '#16a34a', borderColor: '#22c55e' }}
                                          >
                                            <CheckCircle2 size={14} /> Approve Repair Proposal
                                          </button>
                                          <button
                                            className="btn-recheck"
                                            onClick={() => setShowRejectForm(!showRejectForm)}
                                            disabled={approvalLoading}
                                          >
                                            <AlertTriangle size={13} /> Reject Proposal
                                          </button>
                                        </div>
                                        {showRejectForm && (
                                          <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                                            <input
                                              type="text"
                                              placeholder="Reason for rejection (optional)"
                                              value={rejectReasonText}
                                              onChange={(e) => setRejectReasonText(e.target.value)}
                                              style={{ flex: 1, padding: '4px 8px', fontSize: 11, borderRadius: 4, background: '#1e293b', color: '#fff', border: '1px solid #475569' }}
                                            />
                                            <button
                                              className="btn-recheck"
                                              onClick={handleRejectActiveProposal}
                                              disabled={approvalLoading}
                                              style={{ color: '#f87171', borderColor: '#dc2626' }}
                                            >
                                              Confirm Reject
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {activeProposal.approval_state === 'approved' && (
                                      <div>
                                        <div style={{
                                          padding: '8px 10px',
                                          background: '#042f1a',
                                          border: '1px solid #16a34a',
                                          borderRadius: 4,
                                          marginBottom: 8,
                                          fontSize: 11,
                                          color: '#86efac',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 6,
                                        }}>
                                          <ShieldCheck size={16} />
                                          <b>Proposal Approved:</b> Developer approved. Ready to apply to project files in a transactional execution.
                                        </div>
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <button
                                            className="btn-apply"
                                            onClick={handleApplyActiveProposal}
                                            disabled={applyProposalLoading || isReadOnlyRepo}
                                            style={{ background: '#2563eb', borderColor: '#3b82f6' }}
                                          >
                                            <Wrench size={14} />
                                            {applyProposalLoading ? 'Executing transaction & verifying…' : 'Apply Multi-File Repair'}
                                          </button>
                                          <button
                                            className="btn-recheck"
                                            onClick={() => setShowRejectForm(!showRejectForm)}
                                            disabled={applyProposalLoading}
                                          >
                                            Cancel / Reject
                                          </button>
                                        </div>
                                        {showRejectForm && (
                                          <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                                            <input
                                              type="text"
                                              placeholder="Reason for cancelling approval"
                                              value={rejectReasonText}
                                              onChange={(e) => setRejectReasonText(e.target.value)}
                                              style={{ flex: 1, padding: '4px 8px', fontSize: 11, borderRadius: 4, background: '#1e293b', color: '#fff', border: '1px solid #475569' }}
                                            />
                                            <button
                                              className="btn-recheck"
                                              onClick={handleRejectActiveProposal}
                                              disabled={applyProposalLoading}
                                              style={{ color: '#f87171', borderColor: '#dc2626' }}
                                            >
                                              Confirm Rejection
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {activeProposal.approval_state === 'applied' && (
                                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                                        <span style={{ fontSize: 11, color: '#86efac', display: 'flex', alignItems: 'center', gap: 4 }}>
                                          <CheckCircle2 size={14} /> Applied transactionally.
                                        </span>
                                        <button
                                          className="btn-recheck"
                                          onClick={() => handleRollbackProposalTransaction(executionResult?.transaction_id || activeProposal.proposal_id)}
                                          disabled={txRollbackLoading || isReadOnlyRepo}
                                          style={{ color: '#f97316', borderColor: '#ea580c' }}
                                        >
                                          <RotateCcw size={13} />
                                          {txRollbackLoading ? 'Rolling back…' : '1-Click Rollback Transaction'}
                                        </button>
                                      </div>
                                    )}

                                    {activeProposal.approval_state === 'rejected' && (
                                      <div style={{ fontSize: 11, color: '#f87171' }}>
                                        This repair proposal was rejected.
                                      </div>
                                    )}

                                    {activeProposal.approval_state === 'stale' && (
                                      <div style={{ fontSize: 11, color: '#facc15' }}>
                                        This proposal is stale because files on disk were modified. Please re-generate.
                                      </div>
                                    )}

                                    {activeProposal.approval_state === 'expired' && (
                                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                                        This proposal has expired. Please re-generate.
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* Failure Path & Details View (Original) */
                      <div className="detail-content">
                        <div className="finding-meta">
                          <span className={`severity ${selectedFinding.severity}`}>{selectedFinding.severity} severity</span>
                          {selectedFinding.category && <span className="category-pill">{selectedFinding.category}</span>}
                          <span className="confidence">{selectedFinding.rule_id}</span>
                        </div>
                        <h3>{selectedFinding.title}</h3>
                        <p>{selectedFinding.message}</p>

                        {/* Plain English Beginner Explanation Toggle & Card */}
                        <div className="plain-english-section" style={{ margin: '12px 0' }}>
                          <button
                            type="button"
                            className="btn-plain-english-toggle"
                            onClick={() => setShowPlainEnglish(!showPlainEnglish)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '5px 10px',
                              borderRadius: 6,
                              background: showPlainEnglish ? 'rgba(0, 240, 255, 0.15)' : '#131b26',
                              border: '1px solid',
                              borderColor: showPlainEnglish ? '#00f0ff' : '#263345',
                              color: showPlainEnglish ? '#00f0ff' : '#94a3b8',
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                            }}
                          >
                            <BookOpen size={13} />
                            <span>{showPlainEnglish ? 'Hide Beginner Explanation' : 'Plain-English Breakdown'}</span>
                          </button>

                          {showPlainEnglish && (() => {
                            const exp = getPlainEnglishExplanation(selectedFinding.rule_id, selectedFinding.title);
                            return (
                              <div
                                className="plain-english-card"
                                data-testid="plain-english-card"
                                style={{
                                  marginTop: 8,
                                  padding: 12,
                                  background: '#0d1520',
                                  border: '1px solid #1e293b',
                                  borderRadius: 8,
                                  fontSize: '0.8rem',
                                  color: '#cbd5e1',
                                }}
                              >
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
                                  <div>
                                    <b style={{ color: '#38bdf8' }}>What this means:</b>
                                    <div style={{ marginTop: 2 }}>{exp.what}</div>
                                  </div>
                                  <div>
                                    <b style={{ color: '#fbbf24' }}>Why it happened:</b>
                                    <div style={{ marginTop: 2 }}>{exp.why}</div>
                                  </div>
                                  <div>
                                    <b style={{ color: '#f87171' }}>Runtime impact:</b>
                                    <div style={{ marginTop: 2 }}>{exp.impact}</div>
                                  </div>
                                  <div>
                                    <b style={{ color: '#4ade80' }}>How to fix:</b>
                                    <div style={{ marginTop: 2 }}>{exp.fix}</div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {selectedFinding.is_symptom && (
                          <div className="symptom-info-banner" data-testid="symptom-info-banner">
                            <Info size={15} style={{ flexShrink: 0, marginTop: 2, color: '#38bdf8' }} />
                            <div>
                              <b>Cascading Symptom:</b> {selectedFinding.suppression_reason || 'This issue is a dependent symptom of a higher-level root cause.'}
                              {Boolean(selectedFinding.parent_root_cause_id) && (
                                <button
                                  type="button"
                                  className="symptom-parent-link"
                                  onClick={() => {
                                    const rc = report.root_causes?.find((r) => r.id === selectedFinding.parent_root_cause_id);
                                    if (rc) setSelectedRootCause(rc);
                                  }}
                                >
                                  ↳ View Parent Root Cause
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {selectedFinding.details && (
                          <div className="schema-diff-box">
                            <div className="schema-diff-header">
                              <Sparkles size={14} /> CONTRACT DETAILS
                            </div>
                            <div className="schema-diff-grid">
                              {Boolean(selectedFinding.details.field) && (
                                <div className="schema-diff-item">
                                  <div className="schema-diff-label">Field</div>
                                  <div className="schema-diff-val">{String(selectedFinding.details.field)}</div>
                                </div>
                              )}
                              {Boolean(selectedFinding.details.parameter) && (
                                <div className="schema-diff-item">
                                  <div className="schema-diff-label">Parameter</div>
                                  <div className="schema-diff-val">{String(selectedFinding.details.parameter)}</div>
                                </div>
                              )}
                              {Boolean(selectedFinding.details.frontend_type) && (
                                <div className="schema-diff-item">
                                  <div className="schema-diff-label">Frontend Type</div>
                                  <div className="schema-diff-val actual">{String(selectedFinding.details.frontend_type)}</div>
                                </div>
                              )}
                              {Boolean(selectedFinding.details.backend_type) && (
                                <div className="schema-diff-item">
                                  <div className="schema-diff-label">Backend Type</div>
                                  <div className="schema-diff-val expected">{String(selectedFinding.details.backend_type)}</div>
                                </div>
                              )}
                              {Boolean(selectedFinding.details.expected_type) && (
                                <div className="schema-diff-item">
                                  <div className="schema-diff-label">Expected Type</div>
                                  <div className="schema-diff-val expected">{String(selectedFinding.details.expected_type)}</div>
                                </div>
                              )}
                              {Boolean(selectedFinding.details.model) && (
                                <div className="schema-diff-item">
                                  <div className="schema-diff-label">Backend Model</div>
                                  <div className="schema-diff-val">{String(selectedFinding.details.model)}</div>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="detail-label">RECOMMENDED ACTION</div>
                        <div className="recommendation">{selectedFinding.recommendation}</div>

                        <div className="detail-label">SOURCE EVIDENCE ({selectedFinding.evidence.length})</div>
                        {selectedFinding.evidence.map((ev, i) => (
                          <div className="evidence" key={`${ev.file}-${ev.line}-${i}`}>
                            <div className="evidence-top">
                              <span className={ev.role}>{ev.role}</span>
                              <code>{ev.file}:{ev.line}</code>
                            </div>
                            <pre>{ev.source}</pre>
                          </div>
                        ))}

                        <div className="confidence-row">
                          <span>Detection confidence</span>
                          <b>{Math.round(selectedFinding.confidence * 100)}%</b>
                        </div>
                        <div className="confidence-track">
                          <span style={{ width: `${selectedFinding.confidence * 100}%` }} />
                        </div>
                        <p className="confidence-note">
                          Deterministic confidence based on AST parsing and static cross-layer type resolution.
                        </p>

                        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                          <button
                            className="btn-apply"
                            onClick={() => setPanelTab('repair')}
                          >
                            <Wrench size={15} /> Open Repair Assistant & proposed patch
                          </button>
                          <button
                            className="btn-apply"
                            style={{ background: '#6b21a8', borderColor: '#9333ea' }}
                            onClick={() => {
                              setPanelTab('repair');
                              void handleGenerateAiAdvisory();
                            }}
                          >
                            <Sparkles size={14} /> Explain with AI
                          </button>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="empty">
                      <Code2 size={28} />
                      <b>Select a node or finding</b>
                      <span>Click on any node in the graph or an issue from the list to reveal its verified failure path, source evidence, and safe repair proposal.</span>
                    </div>
                  )}
                </section>
              </div>

              <div className="footer-note">
                <ShieldCheck size={16} />
                <span>
                  Static analysis & safe repair only. All scans, diff generations, and patch proposals run strictly locally on your machine. Scanned code is never executed. Unsupported dynamic expressions or ambiguous routes are safely explained rather than fabricated.
                </span>
              </div>
            </>
          ) : (
            <div className="getting-started">
              <div className="getting-icon"><GitBranch size={20} /></div>
              <div>
                <b>Your next step: run a scan</b>
                <p>Try the included demo to inspect how GhostFlow detects contract defects, traces failure paths in the graph, and safely generates verified repair proposals.</p>
              </div>
            </div>
          )}
        </>
      )}
    </section>
      </main>

      {showConnectModal && (
        <ProjectConnect
          currentPath={projectPath}
          onSelectProject={(selectedPath, customOpenapi, customAutoDetect, isReadOnly) => {
            setProjectPath(selectedPath);
            if (customOpenapi !== undefined) setOpenapiPath(customOpenapi);
            if (customAutoDetect !== undefined) setAutoDetectOpenapi(customAutoDetect);
            setIsReadOnlyRepo(Boolean(isReadOnly));
            setShowConnectModal(false);
            void runScan(selectedPath, customOpenapi, customAutoDetect, Boolean(isReadOnly));
          }}
          onClose={() => setShowConnectModal(false)}
        />
      )}

      {/* Release Readiness Scorecard Modal */}
      <ReleaseScorecard
        isOpen={showScorecardModal}
        onClose={() => setShowScorecardModal(false)}
        findings={report?.findings || []}
        projectPath={projectPath}
        routesCount={report?.backend_routes || 0}
        callsCount={report?.frontend_calls || 0}
      />

      {/* Shareable Report Modal */}
      <ShareableReportModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        findings={report?.findings || []}
        projectPath={projectPath}
        routesCount={report?.backend_routes || 0}
        callsCount={report?.frontend_calls || 0}
      />
    </div>
  );
}

export default Dashboard;
