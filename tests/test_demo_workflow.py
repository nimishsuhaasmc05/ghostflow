from __future__ import annotations
import shutil
from pathlib import Path
from ghostflow.models import Finding
from ghostflow.service import (
    scan_project,
    explain_finding,
    propose_patch,
    apply_patch,
    rollback_patch,
    save_scan,
    compare_reports,
    compare_historical_scans,
)

FIXTURE_PATH = Path(__file__).resolve().parent.parent / "fixtures" / "demo-project"


def test_complete_7_step_demonstration_workflow(tmp_path: Path):
    """
    Deterministically test the 7-step GhostFlow release demonstration workflow on a disposable fixture:
    1. Contract mismatch detection
    2. Finding evidence & root-cause explanation
    3. Proposed repair & unified diff preview
    4. Explicit approval requirement before modifying files
    5. Post-repair verification by a fresh scan
    6. Rollback restoring original file exactly
    7. Historical comparison showing resolved / restored changes
    """
    disposable_dir = tmp_path / "ghostflow-demo-disposable"
    shutil.copytree(FIXTURE_PATH, disposable_dir)
    db_path = tmp_path / "test_demo_history.db"

    # -------------------------------------------------------------
    # Step 1: Detect contract mismatch
    # -------------------------------------------------------------
    scan_1 = scan_project(str(disposable_dir))
    findings_1 = [Finding(**f) for f in scan_1["findings"]]
    summary_1 = save_scan(scan_1, db_path=db_path)

    # Verify expected demo contract mismatch: API003 (path parameter mismatch)
    mismatch_finding = next((f for f in findings_1 if f.rule_id == "API003"), None)
    assert mismatch_finding is not None, "Expected API003 finding in demo fixture"
    assert mismatch_finding.severity in ("high", "medium")

    # -------------------------------------------------------------
    # Step 2: Finding's evidence and root cause
    # -------------------------------------------------------------
    explanation = explain_finding(mismatch_finding, disposable_dir)
    assert explanation.rule_id == "API003"
    assert "userId" in explanation.mismatch_summary or "userId" in explanation.actual_behavior
    assert explanation.can_autofix is True
    assert explanation.frontend_evidence is not None
    assert explanation.backend_evidence is not None

    # -------------------------------------------------------------
    # Step 3: Proposed repair and unified diff preview
    # -------------------------------------------------------------
    target_rel = mismatch_finding.evidence[0].file
    target_abs = disposable_dir / target_rel
    original_code = target_abs.read_text(encoding="utf-8")

    proposal = propose_patch(mismatch_finding, disposable_dir, [disposable_dir])
    assert proposal.can_autofix is True
    assert proposal.validation_status == "valid"
    assert proposal.diff != ""
    assert "---" in proposal.diff and "+++" in proposal.diff
    assert "user_id" in proposal.replacement_code

    # -------------------------------------------------------------
    # Step 4: Explicit approval required before applying
    # -------------------------------------------------------------
    # File MUST remain completely unchanged before explicit apply
    assert target_abs.read_text(encoding="utf-8") == original_code, "Proposal must not alter source code"

    # User explicitly approves and applies patch
    apply_result = apply_patch(proposal, disposable_dir, findings_1, [disposable_dir])
    assert apply_result.status == "applied"
    assert apply_result.backup_id is not None
    backup_id = apply_result.backup_id

    # Confirm code is now safely modified
    modified_code = target_abs.read_text(encoding="utf-8")
    assert modified_code != original_code
    assert "user_id" in modified_code

    # -------------------------------------------------------------
    # Step 5: Verification by a fresh scan
    # -------------------------------------------------------------
    scan_2 = scan_project(str(disposable_dir))
    summary_2 = save_scan(scan_2, db_path=db_path)
    findings_2 = [Finding(**f) for f in scan_2["findings"]]

    # Verify the target finding is resolved
    resolved_ids = [f.id for f in findings_1 if f.id not in [f2.id for f2 in findings_2]]
    assert mismatch_finding.id in resolved_ids
    assert len(findings_2) == len(findings_1) - 1

    # -------------------------------------------------------------
    # Step 6: Rollback restoring the original file
    # -------------------------------------------------------------
    rollback_res = rollback_patch(backup_id, disposable_dir, findings_2, [disposable_dir])
    assert rollback_res.status == "rolled_back"

    # Confirm original file content is restored byte-for-byte
    restored_code = target_abs.read_text(encoding="utf-8")
    assert restored_code == original_code

    # Rescan after rollback confirms contract mismatch returns
    scan_3 = scan_project(str(disposable_dir))
    summary_3 = save_scan(scan_3, db_path=db_path)
    findings_3 = [Finding(**f) for f in scan_3["findings"]]
    assert any(f.rule_id == "API003" for f in findings_3)

    # -------------------------------------------------------------
    # Step 7: Historical comparison showing the change
    # -------------------------------------------------------------
    # Compare scan_1 (pre-repair) vs scan_2 (post-repair)
    comparison_1_to_2 = compare_historical_scans(summary_1.scan_id, summary_2.scan_id, db_path=db_path)
    assert comparison_1_to_2.different_projects is False
    assert comparison_1_to_2.resolved_count == 1
    assert comparison_1_to_2.still_existing_count == len(findings_1) - 1
    assert comparison_1_to_2.new_count == 0
    assert any(f.rule_id == "API003" for f in comparison_1_to_2.resolved_findings)

    # Compare scan_2 (repaired) vs scan_3 (rolled back)
    comparison_2_to_3 = compare_historical_scans(summary_2.scan_id, summary_3.scan_id, db_path=db_path)
    assert comparison_2_to_3.new_count == 1
    assert any(f.rule_id == "API003" for f in comparison_2_to_3.new_findings)
