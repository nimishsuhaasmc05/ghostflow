import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  FileCode2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type {
  Finding,
  GraphNode,
  OpenApiDisagreement,
  PatchProposal,
  RepairApplyResult,
  RepairExplanation,
  RollbackResult,
} from './types';
import { DiffViewer } from './App';

interface InspectorPanelProps {
  selectedFinding: Finding | null;
  selectedNode: GraphNode | null;
  onClearSelectedNode: () => void;
  selectedDisagreement: OpenApiDisagreement | null;
  findingGroup: 'source' | 'openapi';
  panelTab: 'details' | 'repair';
  setPanelTab: (tab: 'details' | 'repair') => void;
  explanation: RepairExplanation | null;
  proposal: PatchProposal | null;
  repairLoading: boolean;
  repairError: string;
  onRetryRepair: () => void;
  onApplyPatch: () => void;
  applyLoading: boolean;
  applyResult: RepairApplyResult | null;
  onRollbackPatch: () => void;
  rollbackLoading: boolean;
  rollbackResult: RollbackResult | null;
  isReadOnlyRepo: boolean;
}

export function InspectorPanel({
  selectedFinding,
  selectedNode,
  onClearSelectedNode,
  selectedDisagreement,
  findingGroup,
  panelTab,
  setPanelTab,
  explanation,
  proposal,
  repairLoading,
  repairError,
  onRetryRepair,
  onApplyPatch,
  applyLoading,
  applyResult,
  onRollbackPatch,
  rollbackLoading,
  rollbackResult,
  isReadOnlyRepo,
}: InspectorPanelProps) {
  return (
    <section className="detail-panel" aria-label="Inspector and Repair Workbench">
      {/* Panel Header */}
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

      {/* Mode Switcher Tabs (Details vs Repair Assistant) */}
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

      {/* 1. Node Inspection View */}
      {selectedNode ? (
        <div className="detail-content">
          <div className="finding-meta">
            <span className="category-pill" style={{ textTransform: 'uppercase' }}>
              {selectedNode.type.replace('_', ' ')}
            </span>
            <span
              className={`severity ${
                selectedNode.role === 'frontend'
                  ? 'low'
                  : selectedNode.role === 'backend'
                  ? 'medium'
                  : 'high'
              }`}
            >
              {selectedNode.role}
            </span>
          </div>
          <h3>{selectedNode.label}</h3>
          {selectedNode.sublabel && (
            <p style={{ color: '#8899ac', fontFamily: 'DM Mono', fontSize: 11 }}>
              {selectedNode.sublabel}
            </p>
          )}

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
                <div className="node-meta-val">
                  {String(selectedNode.metadata.request_type || selectedNode.metadata.request_model)}
                </div>
              </div>
            )}
            {Boolean(selectedNode.metadata.response_type || selectedNode.metadata.response_model) && (
              <div className="node-meta-item">
                <div className="node-meta-label">Response Model</div>
                <div className="node-meta-val">
                  {String(selectedNode.metadata.response_type || selectedNode.metadata.response_model)}
                </div>
              </div>
            )}
          </div>

          {Boolean(selectedNode.source) && (
            <>
              <div className="detail-label">VERIFIED SOURCE CODE</div>
              <div className="evidence">
                <div className="evidence-top">
                  <span className={selectedNode.role === 'backend' ? 'backend' : 'frontend'}>
                    {selectedNode.role}
                  </span>
                  <code>{selectedNode.file}:{selectedNode.line}</code>
                </div>
                <pre>{selectedNode.source}</pre>
              </div>
            </>
          )}

          <button
            className="demo-link"
            style={{ marginTop: 14 }}
            onClick={onClearSelectedNode}
          >
            ← Return to finding failure path
          </button>
        </div>
      ) : findingGroup === 'openapi' && selectedDisagreement ? (
        /* 2. OpenAPI Disagreement Inspection View */
        <div className="detail-content" data-testid="disagreement-detail">
          <div className="finding-meta">
            <span className={`severity ${selectedDisagreement.severity}`}>
              {selectedDisagreement.severity} severity
            </span>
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
        </div>
      ) : selectedFinding ? (
        /* 3. Finding Failure Path vs Repair View */
        panelTab === 'repair' ? (
          <div className="detail-content" data-testid="repair-assistant-view">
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
                  onClick={onRetryRepair}
                >
                  <RefreshCw size={14} /> Retry repair analysis
                </button>
              </div>
            ) : (
              <div className="repair-box">
                {/* Verification Report Banner (Post-Apply) */}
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
                    </div>

                    {applyResult.verification.resolved_finding_ids.length > 0 && (
                      <p className="verification-note" style={{ color: '#b9f36b' }}>
                        ✓ Resolved finding: {applyResult.verification.resolved_finding_ids.join(', ')}
                      </p>
                    )}

                    <div className="repair-actions" style={{ marginTop: 12 }}>
                      <button
                        className="btn-rollback"
                        onClick={onRollbackPatch}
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

                {/* Rollback Result Banner */}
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

                {/* Proposed Patch Preview */}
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

                    <div className="repair-actions">
                      <button
                        className="btn-apply"
                        onClick={onApplyPatch}
                        disabled={applyLoading || isReadOnlyRepo}
                        title={
                          isReadOnlyRepo
                            ? 'Automatic patch repair is disabled for read-only sandboxed repositories.'
                            : undefined
                        }
                      >
                        <Wrench size={15} />
                        {applyLoading ? 'Applying & verifying patch…' : 'Approve & apply patch'}
                      </button>
                    </div>

                    <p className="verification-note">
                      Safety guarantee: A timestamped backup is captured before modification. GhostFlow executes an automated AST verification scan immediately upon patch application and enables 1-click rollback.
                    </p>
                  </div>
                ) : proposal && proposal.validation_status === 'stale' ? (
                  <div className="guidance-box" style={{ borderColor: '#e1604d', background: '#251412' }}>
                    <AlertTriangle size={18} style={{ color: '#ff6b4a' }} />
                    <div>
                      <b>Stale source file:</b> The file content has changed since this proposal was generated. Please run a fresh scan to generate an up-to-date patch proposal.
                    </div>
                  </div>
                ) : proposal ? (
                  <div className="guidance-box">
                    <AlertTriangle size={18} />
                    <div>
                      <b>Automatic patch withheld (Architectural defect)</b>
                      <p>{proposal.explanation}</p>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : (
          /* Failure Path & Details View */
          <div className="detail-content">
            <div className="finding-meta">
              <span className={`severity ${selectedFinding.severity}`}>{selectedFinding.severity} severity</span>
              <span className="category-pill">{selectedFinding.category || 'contract'}</span>
              <span className="confidence">{selectedFinding.rule_id}</span>
            </div>
            <h3>{selectedFinding.title}</h3>
            <p>{selectedFinding.message}</p>

            {selectedFinding.details && Object.keys(selectedFinding.details).length > 0 && (
              <div className="schema-diff-box">
                <div className="schema-diff-header">
                  <Code2 size={14} /> CONTRACT MISMATCH DETAILS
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
                  {Boolean(selectedFinding.details.expected) && (
                    <div className="schema-diff-item">
                      <div className="schema-diff-label">Expected</div>
                      <div className="schema-diff-val">{String(selectedFinding.details.expected)}</div>
                    </div>
                  )}
                  {Boolean(selectedFinding.details.model) && (
                    <div className="schema-diff-item">
                      <div className="schema-diff-label">Model</div>
                      <div className="schema-diff-val">{String(selectedFinding.details.model)}</div>
                    </div>
                  )}
                  {Boolean(selectedFinding.details.frontend_field) && (
                    <div className="schema-diff-item">
                      <div className="schema-diff-label">Frontend expects</div>
                      <div className="schema-diff-val">{String(selectedFinding.details.frontend_field)}</div>
                    </div>
                  )}
                  {Boolean(selectedFinding.details.backend_field) && (
                    <div className="schema-diff-item">
                      <div className="schema-diff-label">Backend declares</div>
                      <div className="schema-diff-val">{String(selectedFinding.details.backend_field)}</div>
                    </div>
                  )}
                  {Boolean(selectedFinding.details.param) && (
                    <div className="schema-diff-item">
                      <div className="schema-diff-label">Parameter</div>
                      <div className="schema-diff-val">{String(selectedFinding.details.param)}</div>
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

            <button
              className="btn-apply"
              style={{ marginTop: 16 }}
              onClick={() => setPanelTab('repair')}
            >
              <Wrench size={15} /> Open Repair Assistant & proposed patch
            </button>
          </div>
        )
      ) : (
        /* 4. Empty State */
        <div className="empty">
          <Code2 size={28} />
          <b>Select an issue to begin</b>
          <span>Click on any defect from the triage list or a node in the graph to inspect its verified failure path, source evidence, and safe repair proposal.</span>
        </div>
      )}
    </section>
  );
}
