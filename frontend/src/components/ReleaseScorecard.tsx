import { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Download,
  X,
  FileCheck,
} from 'lucide-react';
import type { Finding } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  findings: Finding[];
  projectPath: string;
  changeRiskLevel?: string;
  totalFiles?: number;
  routesCount?: number;
  callsCount?: number;
}

export function ReleaseScorecard({
  isOpen,
  onClose,
  findings,
  projectPath,
  changeRiskLevel = 'low',
  totalFiles = 0,
  routesCount = 0,
  callsCount = 0,
}: Props) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  // Criteria calculations
  const highSeverityFindings = findings.filter((f) => f.severity === 'high');
  const databaseFindings = findings.filter((f) => f.category === 'Database Schema' || f.rule_id.startsWith('DB'));
  const missingRoutes = findings.filter((f) => f.rule_id === 'API001');
  const brokenChains = findings.filter((f) => f.rule_id === 'DB007');

  const highPassed = highSeverityFindings.length === 0;
  const dbPassed = databaseFindings.length === 0;
  const routingPassed = missingRoutes.length === 0;
  const chainPassed = brokenChains.length === 0;
  const riskPassed = changeRiskLevel.toLowerCase() !== 'high';

  const totalChecks = 5;
  const passedChecks = [highPassed, dbPassed, routingPassed, chainPassed, riskPassed].filter(Boolean).length;
  const isReleaseReady = passedChecks === totalChecks;

  const scorePercentage = Math.round((passedChecks / totalChecks) * 100);

  const generateMarkdownCertificate = () => {
    return [
      `# GhostFlow v0.4.0 — Release Readiness Scorecard`,
      `**Project:** \`${projectPath || 'Current Workspace'}\``,
      `**Evaluated At:** ${new Date().toISOString()}`,
      `**Readiness Verdict:** ${isReleaseReady ? '✅ RELEASE READY (100% Pass)' : '❌ BLOCKED — ACTION REQUIRED'}`,
      `**Readiness Score:** ${scorePercentage}% (${passedChecks}/${totalChecks} gates passed)`,
      ``,
      `## Gate Checklist`,
      `- [${highPassed ? 'x' : ' '}] **Zero High-Severity Defects**: ${highSeverityFindings.length} found`,
      `- [${dbPassed ? 'x' : ' '}] **Database Schema Alignment**: ${databaseFindings.length} model/migration drift issues`,
      `- [${routingPassed ? 'x' : ' '}] **API Contract Completeness**: ${missingRoutes.length} missing backend routes (API001)`,
      `- [${chainPassed ? 'x' : ' '}] **Alembic Revision Integrity**: ${brokenChains.length} broken migration chains (DB007)`,
      `- [${riskPassed ? 'x' : ' '}] **Change Risk Threshold**: Rating is ${changeRiskLevel.toUpperCase()}`,
      ``,
      `## Workspace Inventory`,
      `- Total Scanned Files: ${totalFiles}`,
      `- Backend Routes: ${routesCount}`,
      `- Frontend Calls: ${callsCount}`,
      `- Total Contract Findings: ${findings.length}`,
      ``,
      `---`,
      `*Generated deterministically by GhostFlow Static Contract Intelligence*`,
    ].join('\n');
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(generateMarkdownCertificate());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const text = generateMarkdownCertificate();
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `GHOSTFLOW_RELEASE_SCORECARD_${Date.now()}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="scorecard-title">
      <div className="scorecard-modal" onClick={(e) => e.stopPropagation()}>
        <div className="scorecard-header">
          <div className="scorecard-header-left">
            <FileCheck size={20} className="scorecard-header-icon" />
            <div>
              <h3 id="scorecard-title">Release Readiness Scorecard</h3>
              <p className="scorecard-subtitle">Objective gate evaluation before production deployment or PR merge</p>
            </div>
          </div>
          <button type="button" className="scorecard-close-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>

        {/* Verdict Banner */}
        <div className={`scorecard-verdict-banner ${isReleaseReady ? 'verdict-ready' : 'verdict-blocked'}`}>
          <div className="verdict-banner-left">
            {isReleaseReady ? (
              <ShieldCheck size={36} className="verdict-icon-ready" />
            ) : (
              <ShieldAlert size={36} className="verdict-icon-blocked" />
            )}
            <div>
              <h2 className="verdict-title">{isReleaseReady ? 'RELEASE READY' : 'RELEASE BLOCKED'}</h2>
              <p className="verdict-desc">
                {isReleaseReady
                  ? 'All automated reliability and contract gates passed. Zero high-severity defects detected.'
                  : `${totalChecks - passedChecks} gate(s) failed. Resolve the highlighted defects before deployment.`}
              </p>
            </div>
          </div>
          <div className="verdict-badge-score">
            <span className="score-val">{scorePercentage}%</span>
            <span className="score-lbl">Quality Score</span>
          </div>
        </div>

        {/* Gate Checks List */}
        <div className="scorecard-gates-list">
          <div className={`gate-item ${highPassed ? 'gate-pass' : 'gate-fail'}`}>
            <div className="gate-icon">
              {highPassed ? <CheckCircle2 size={18} className="icon-pass" /> : <XCircle size={18} className="icon-fail" />}
            </div>
            <div className="gate-info">
              <span className="gate-name">Zero High-Severity Contract Defects</span>
              <span className="gate-detail">Requires 0 critical API or schema violations</span>
            </div>
            <span className="gate-status-pill">{highPassed ? 'PASSED (0)' : `FAILED (${highSeverityFindings.length})`}</span>
          </div>

          <div className={`gate-item ${dbPassed ? 'gate-pass' : 'gate-fail'}`}>
            <div className="gate-icon">
              {dbPassed ? <CheckCircle2 size={18} className="icon-pass" /> : <XCircle size={18} className="icon-fail" />}
            </div>
            <div className="gate-info">
              <span className="gate-name">Database Schema Alignment (SQLAlchemy / Alembic)</span>
              <span className="gate-detail">Requires models and migrations to be in sync</span>
            </div>
            <span className="gate-status-pill">{dbPassed ? 'PASSED (0)' : `FAILED (${databaseFindings.length})`}</span>
          </div>

          <div className={`gate-item ${routingPassed ? 'gate-pass' : 'gate-fail'}`}>
            <div className="gate-icon">
              {routingPassed ? <CheckCircle2 size={18} className="icon-pass" /> : <XCircle size={18} className="icon-fail" />}
            </div>
            <div className="gate-info">
              <span className="gate-name">Backend Route Coverage (API001)</span>
              <span className="gate-detail">Every frontend fetch/axios call must target an existing route</span>
            </div>
            <span className="gate-status-pill">{routingPassed ? 'PASSED (0)' : `FAILED (${missingRoutes.length})`}</span>
          </div>

          <div className={`gate-item ${chainPassed ? 'gate-pass' : 'gate-fail'}`}>
            <div className="gate-icon">
              {chainPassed ? <CheckCircle2 size={18} className="icon-pass" /> : <XCircle size={18} className="icon-fail" />}
            </div>
            <div className="gate-info">
              <span className="gate-name">Alembic Migration Revision Chain (DB007)</span>
              <span className="gate-detail">Requires unbroken revision history without orphaned parents</span>
            </div>
            <span className="gate-status-pill">{chainPassed ? 'PASSED (0)' : `FAILED (${brokenChains.length})`}</span>
          </div>

          <div className={`gate-item ${riskPassed ? 'gate-pass' : 'gate-fail'}`}>
            <div className="gate-icon">
              {riskPassed ? <CheckCircle2 size={18} className="icon-pass" /> : <AlertTriangle size={18} className="icon-warn" />}
            </div>
            <div className="gate-info">
              <span className="gate-name">Git Change Impact Risk Level</span>
              <span className="gate-detail">High risk requires manual verification before release</span>
            </div>
            <span className="gate-status-pill">{riskPassed ? `PASSED (${changeRiskLevel.toUpperCase()})` : `REVIEW (${changeRiskLevel.toUpperCase()})`}</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="scorecard-footer">
          <div className="scorecard-footer-left">
            <button type="button" className="btn-scorecard-action" onClick={handleCopy}>
              {copied ? <Check size={14} className="copied-icon" /> : <Copy size={14} />}
              <span>{copied ? 'Copied Markdown' : 'Copy Scorecard (Markdown)'}</span>
            </button>
            <button type="button" className="btn-scorecard-action" onClick={handleDownload}>
              <Download size={14} />
              <span>Download Certificate</span>
            </button>
          </div>
          <button type="button" className="btn-scorecard-done" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
