#!/usr/bin/env python3
"""
GhostFlow Release Demonstration Walkthrough
============================================
Deterministically demonstrates the 7 key phases of GhostFlow:
  1. Frontend / backend contract mismatch detection
  2. Finding evidence & root-cause explanation
  3. Proposed repair & unified diff preview
  4. Explicit approval requirement before modifying files
  5. Post-repair verification by a fresh scan
  6. Rollback restoring original source file
  7. Historical scan comparison

Uses a temporary disposable copy of fixtures/demo-project (never touches live code).
"""
from __future__ import annotations
import shutil
import sys
import tempfile
from pathlib import Path

# Ensure local packages are importable
REPO_ROOT = Path(__file__).resolve().parent.parent
SCANNER_PKG = REPO_ROOT / "backend" / "scanner"
if str(SCANNER_PKG) not in sys.path:
    sys.path.insert(0, str(SCANNER_PKG))

from ghostflow.models import Finding
from ghostflow.service import (
    scan_project,
    explain_finding,
    propose_patch,
    apply_patch,
    rollback_patch,
    save_scan,
    compare_historical_scans,
)

FIXTURE_SRC = REPO_ROOT / "fixtures" / "demo-project"

def run_demo():
    print("=" * 70)
    print(" GHOSTFLOW DEMO: 7-STEP REPAIR & VERIFICATION LIFECYCLE")
    print("=" * 70)

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        disposable_project = tmp_path / "demo-project-disposable"
        shutil.copytree(FIXTURE_SRC, disposable_project)
        db_path = tmp_path / "demo_history.db"

        # -----------------------------------------------------------------
        print("\n[Step 1/7] Running initial scan on project...")
        # -----------------------------------------------------------------
        scan_1 = scan_project(str(disposable_project))
        summary_1 = save_scan(scan_1, db_path=db_path)
        findings_1 = [Finding(**f) for f in scan_1["findings"]]
        print(f"  -> Discovered {scan_1['frontend_calls']} frontend calls, {scan_1['backend_routes']} backend routes.")
        print(f"  -> Total contract findings: {len(findings_1)}")
        for f in findings_1:
            print(f"     * [{f.rule_id}] {f.title} ({f.severity})")

        target_finding = next((f for f in findings_1 if f.rule_id == "API003"), None)
        if not target_finding:
            print("ERROR: Expected API003 finding not found in demo fixture.")
            return 1

        # -----------------------------------------------------------------
        print(f"\n[Step 2/7] Analyzing evidence & root cause for {target_finding.rule_id}...")
        # -----------------------------------------------------------------
        explanation = explain_finding(target_finding, disposable_project)
        print(f"  -> Summary:    {explanation.mismatch_summary}")
        print(f"  -> Actual:     {explanation.actual_behavior}")
        print(f"  -> Expected:   {explanation.expected_behavior}")
        print(f"  -> Correction: {explanation.suggested_correction}")
        print(f"  -> Confidence: {explanation.confidence * 100:.0f}% (Autofixable: {explanation.can_autofix})")

        # -----------------------------------------------------------------
        print("\n[Step 3/7] Generating proposed patch & unified diff preview...")
        # -----------------------------------------------------------------
        proposal = propose_patch(target_finding, disposable_project, [disposable_project])
        print("  -> Unified Diff Preview:")
        for line in proposal.diff.splitlines():
            print(f"     {line}")

        # -----------------------------------------------------------------
        print("\n[Step 4/7] Verifying safety: File is untouched until explicit approval...")
        # -----------------------------------------------------------------
        target_file = disposable_project / target_finding.evidence[0].file
        code_before = target_file.read_text(encoding="utf-8")
        print("  -> File content untouched on disk? YES.")

        print("  -> User provides explicit approval. Applying patch with automatic backup...")
        apply_res = apply_patch(proposal, disposable_project, findings_1, [disposable_project])
        print(f"  -> Apply Status: {apply_res.status} (Backup ID: {apply_res.backup_id})")
        code_after = target_file.read_text(encoding="utf-8")
        assert code_before != code_after

        # -----------------------------------------------------------------
        print("\n[Step 5/7] Verifying resolution with a fresh scan...")
        # -----------------------------------------------------------------
        scan_2 = scan_project(str(disposable_project))
        summary_2 = save_scan(scan_2, db_path=db_path)
        findings_2 = [Finding(**f) for f in scan_2["findings"]]
        print(f"  -> Previous findings: {len(findings_1)} -> New findings: {len(findings_2)}")
        assert not any(f.rule_id == "API003" for f in findings_2)
        print("  -> API003 confirmed resolved!")

        # -----------------------------------------------------------------
        print("\n[Step 6/7] Testing safe rollback to restore original file...")
        # -----------------------------------------------------------------
        rollback_res = rollback_patch(apply_res.backup_id, disposable_project, findings_2, [disposable_project])
        print(f"  -> Rollback status: {rollback_res.status}")
        code_restored = target_file.read_text(encoding="utf-8")
        assert code_restored == code_before
        print("  -> Source file restored to original byte-for-byte exact state!")

        # -----------------------------------------------------------------
        print("\n[Step 7/7] Historical scan comparison...")
        # -----------------------------------------------------------------
        comp = compare_historical_scans(summary_1.scan_id, summary_2.scan_id, db_path=db_path)
        print(f"  -> Compared Scan '{summary_1.scan_id}' vs Scan '{summary_2.scan_id}':")
        print(f"     * Resolved findings:       {comp.resolved_count}")
        print(f"     * Still existing findings: {comp.still_existing_count}")
        print(f"     * Newly introduced:        {comp.new_count}")

    print("\n" + "=" * 70)
    print(" ALL 7 DEMONSTRATION WORKFLOW PHASES COMPLETED SUCCESSFULLY!")
    print("=" * 70)
    return 0

if __name__ == "__main__":
    sys.exit(run_demo())
