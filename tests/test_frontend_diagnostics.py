"""Tests for FE001 frontend static diagnostics (unresolved relative imports).

All tests use disposable tmp_path fixtures.
No original fixtures or existing test assertions are modified.
"""

from __future__ import annotations

from pathlib import Path
import pytest

from ghostflow.frontend_diagnostics import (
    _extract_relative_imports,
    _resolve_relative_import,
    analyze_frontend_diagnostics,
)
from ghostflow.analyzer import scan_project
from ghostflow.models import Finding
from ghostflow.repair import SAFE_AUTOFIX_RULES, explain_finding, propose_patch, apply_patch


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_frontend_project(tmp_path: Path) -> Path:
    """Create a standard frontend directory layout under tmp_path."""
    fe = tmp_path / "frontend" / "src"
    fe.mkdir(parents=True)
    return tmp_path


def _write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


# ---------------------------------------------------------------------------
# Valid Relative Imports (Zero Findings)
# ---------------------------------------------------------------------------


class TestFE001ValidImports:
    def test_valid_direct_file_import(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "button.tsx", "export const Button = () => null;\n")
        _write(fe / "App.tsx", 'import { Button } from "./button.tsx";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0

    def test_valid_extensionless_ts_import(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "utils.ts", "export const add = (a: number, b: number) => a + b;\n")
        _write(fe / "main.ts", 'import { add } from "./utils";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0

    def test_valid_extensionless_tsx_import(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "Card.tsx", "export function Card() { return null; }\n")
        _write(fe / "App.tsx", 'import { Card } from "./Card";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0

    def test_valid_directory_index_resolution(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "components" / "index.ts", 'export * from "./Button";\n')
        _write(fe / "components" / "Button.tsx", "export const Button = () => null;\n")
        _write(fe / "App.tsx", 'import { Button } from "./components";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0

    def test_valid_ts_esm_dot_js_rewrite(self, tmp_path: Path) -> None:
        """TypeScript NodeNext/Node16 allows importing './helper.js' when file is helper.ts."""
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "helper.ts", "export const ok = true;\n")
        _write(fe / "index.ts", 'import { ok } from "./helper.js";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0

    def test_valid_asset_import(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "styles.css", "body { margin: 0; }\n")
        _write(fe / "main.ts", 'import "./styles.css";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0


# ---------------------------------------------------------------------------
# Missing Relative Imports
# ---------------------------------------------------------------------------


class TestFE001MissingImports:
    def test_missing_named_import(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'import { Missing } from "./non_existent";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        f = fe001[0]
        assert f.rule_id == "FE001"
        assert f.severity == "high"
        assert f.confidence == 0.85
        assert "./non_existent" in f.title
        assert f.evidence[0].line == 1
        assert 'import { Missing } from "./non_existent";' in f.evidence[0].source

    def test_missing_default_import(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'import DefaultComp from "./not_here";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        assert "./not_here" in fe001[0].message

    def test_missing_reexport(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "index.ts", 'export { Widget } from "./Widget";\nexport * from "./MissingAll";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 2
        specs = {f.details["import_spec"] for f in fe001}
        assert specs == {"./Widget", "./MissingAll"}

    def test_missing_asset_import(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "index.ts", 'import "./missing_styles.css";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        f = fe001[0]
        assert f.severity == "medium"
        assert f.confidence == 0.65
        assert "asset" in f.title.lower() or "asset" in f.message.lower()


# ---------------------------------------------------------------------------
# Dynamic Imports and Require Calls
# ---------------------------------------------------------------------------


class TestFE001DynamicAndRequire:
    def test_static_dynamic_import_resolved(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "lazy.ts", "export const val = 42;\n")
        _write(fe / "App.tsx", 'const load = () => import("./lazy");\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0

    def test_static_dynamic_import_missing(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'const load = () => import("./non_existent_lazy");\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        assert fe001[0].details["import_spec"] == "./non_existent_lazy"

    def test_static_require_call_resolved(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "config.json", '{"key": "value"}\n')
        _write(fe / "index.js", 'const cfg = require("./config.json");\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0

    def test_static_require_call_missing(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "index.js", 'const missing = require("./missing_cfg");\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        assert fe001[0].details["import_spec"] == "./missing_cfg"

    def test_template_literal_static_require_resolved(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "mod.ts", "export const x = 1;\n")
        _write(fe / "index.ts", "const m = require(`./mod`);\n")

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0


# ---------------------------------------------------------------------------
# Package Imports & Dynamic Expressions Must NOT Be Flagged
# ---------------------------------------------------------------------------


class TestFE001MustNotFlag:
    def test_package_imports_ignored(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        code = (
            'import React from "react";\n'
            'import axios from "axios";\n'
            'import { useQuery } from "@tanstack/react-query";\n'
            'import get from "lodash/get";\n'
            'import fs from "node:fs";\n'
        )
        _write(fe / "App.tsx", code)

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0, f"Package imports must not be flagged: {fe001}"

    def test_dynamic_expression_imports_ignored(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        code = (
            'const moduleName = "foo";\n'
            'const dyn1 = import(moduleName);\n'
            'const dyn2 = import(`./modules/${moduleName}`);\n'
            'const dyn3 = require(getModuleName());\n'
        )
        _write(fe / "dynamic.ts", code)

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0

    def test_comments_and_strings_ignored(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        code = (
            '// import { Fake } from "./missing_comment_1";\n'
            '/*\n'
            '  import Fake2 from "./missing_comment_2";\n'
            '*/\n'
            'const helpStr = "Use import { x } from \\"./missing_in_string\\" to use";\n'
            'const docTemplate = `\n'
            '  import { y } from "./missing_in_template";\n'
            '`;\n'
        )
        _write(fe / "docs.ts", code)

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0, f"Comments and strings must not produce findings: {fe001}"


# ---------------------------------------------------------------------------
# Case Sensitivity Checks
# ---------------------------------------------------------------------------


class TestFE001CaseSensitivity:
    def test_case_mismatch_flagged(self, tmp_path: Path) -> None:
        """On-disk file is button.tsx; import is ./Button."""
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "button.tsx", "export const Button = () => null;\n")
        _write(fe / "App.tsx", 'import { Button } from "./Button";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        f = fe001[0]
        assert f.severity == "medium"
        assert f.confidence == 0.90
        assert "case" in f.title.lower()
        assert f.details["issue_type"] == "case_mismatch"
        assert f.details["actual_target"] == "button.tsx"

    def test_case_exact_match_not_flagged(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "Button.tsx", "export const Button = () => null;\n")
        _write(fe / "App.tsx", 'import { Button } from "./Button";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0


# ---------------------------------------------------------------------------
# Path Traversal and Excluded Directories
# ---------------------------------------------------------------------------


class TestFE001SecurityAndExclusions:
    def test_path_traversal_outside_root_flagged(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        # Relative import tries to escape above root
        _write(fe / "App.tsx", 'import "../../../../../outside" ;\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        f = fe001[0]
        assert f.severity == "high"
        assert f.confidence == 0.95
        assert "traverses outside" in f.title or "traversal" in f.title.lower()
        assert f.details["issue_type"] == "path_traversal"

    def test_package_json_main_traversal_outside_root_blocked(self, tmp_path: Path) -> None:
        """package.json main pointing outside root must be flagged as path traversal, not resolved."""
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        # Outside secret file
        outside_file = tmp_path / "secret.js"
        outside_file.write_text("export const secret = 42;\n")

        # Local directory with malicious package.json
        _write(fe / "subpkg" / "package.json", '{"main": "../../../../../secret.js"}\n')
        _write(fe / "App.tsx", 'import { secret } from "./subpkg";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        assert fe001[0].details["issue_type"] == "path_traversal"

    def test_symlink_pointing_outside_root_blocked(self, tmp_path: Path) -> None:
        """Symlinked file pointing outside root must be blocked and flagged as path traversal."""
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        outside_target = tmp_path / "outside_target.ts"
        outside_target.write_text("export const x = 1;\n")

        symlink_file = fe / "symlinked.ts"
        try:
            symlink_file.symlink_to(outside_target)
        except (OSError, NotImplementedError):
            pytest.skip("Symlink creation not supported in this environment")

        _write(fe / "App.tsx", 'import { x } from "./symlinked";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 1
        assert fe001[0].details["issue_type"] == "path_traversal"

    def test_excluded_directories_skipped(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        # Create an excluded node_modules directory with broken imports
        _write(root / "node_modules" / "somepkg" / "index.js", 'import "./missing_pkg_file";\n')
        _write(root / ".venv" / "script.js", 'import "./missing_venv";\n')
        _write(fe / "App.tsx", "export const ok = true;\n")

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        assert len(fe001) == 0


# ---------------------------------------------------------------------------
# Finding ID Stability & Deduplication
# ---------------------------------------------------------------------------


class TestFE001StabilityAndDedup:
    def test_deterministic_finding_ids(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'import { A } from "./missing";\n')

        f1 = analyze_frontend_diagnostics(root)
        f2 = analyze_frontend_diagnostics(root)
        assert len(f1) == 1
        assert len(f2) == 1
        assert f1[0].id == f2[0].id

    def test_duplicate_suppression_same_file(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'import { A } from "./missing"; import { B } from "./missing";\n')

        findings = analyze_frontend_diagnostics(root)
        fe001 = [f for f in findings if f.rule_id == "FE001"]
        # Only 1 finding should be generated for the duplicate on line 1
        assert len(fe001) == 1


# ---------------------------------------------------------------------------
# Repair Safeguards (FE001 is Diagnostic-Only)
# ---------------------------------------------------------------------------


class TestFE001RepairSafeguards:
    def test_fe001_not_in_safe_autofix_rules(self) -> None:
        assert "FE001" not in SAFE_AUTOFIX_RULES

    def test_explain_finding_marks_can_autofix_false(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'import { Missing } from "./missing";\n')

        findings = analyze_frontend_diagnostics(root)
        assert len(findings) == 1
        explanation = explain_finding(findings[0], root)
        assert explanation.can_autofix is False

    def test_propose_patch_refuses_fe001(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'import { Missing } from "./missing";\n')

        findings = analyze_frontend_diagnostics(root)
        assert len(findings) == 1
        proposal = propose_patch(findings[0], root)
        assert proposal.can_autofix is False
        assert proposal.validation_status in ("ambiguous", "unsupported")

    def test_apply_patch_rejects_fe001(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'import { Missing } from "./missing";\n')

        findings = analyze_frontend_diagnostics(root)
        assert len(findings) == 1
        proposal = propose_patch(findings[0], root)
        apply_res = apply_patch(proposal, root, findings, [root])
        assert apply_res.status == "failed"
        assert "Cannot apply proposal" in apply_res.message or "only supported" in apply_res.message

    def test_scan_project_integrates_fe001(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", 'import { Missing } from "./missing";\n')

        res = scan_project(str(root))
        rule_ids = [f["rule_id"] for f in res["findings"]]
        assert "FE001" in rule_ids
        fe_finding = next(f for f in res["findings"] if f["rule_id"] == "FE001")
        assert fe_finding["category"] == "Frontend Diagnostics"
        # Evidence path must be normalized to relative
        assert not Path(fe_finding["evidence"][0]["file"]).is_absolute()


# ---------------------------------------------------------------------------
# FE002 — Missing Named Export
# ---------------------------------------------------------------------------


class TestFE002MissingNamedExport:
    def test_detects_missing_named_export(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "module.ts", "export const existing = 42;\n")
        _write(fe / "App.tsx", 'import { existing, nonExistent } from "./module";\n')

        findings = analyze_frontend_diagnostics(root)
        fe002 = [f for f in findings if f.rule_id == "FE002"]
        assert len(fe002) == 1
        assert "nonExistent" in fe002[0].message
        assert fe002[0].severity == "high"
        assert fe002[0].category == "Frontend Diagnostics"

    def test_valid_named_export_no_finding(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "module.ts", "export const alpha = 1;\nexport function beta() {}\n")
        _write(fe / "App.tsx", 'import { alpha, beta } from "./module";\n')

        findings = analyze_frontend_diagnostics(root)
        fe002 = [f for f in findings if f.rule_id == "FE002"]
        assert len(fe002) == 0

    def test_wildcard_reexport_suppresses_fe002(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "module.ts", 'export * from "./other";\n')
        _write(fe / "App.tsx", 'import { unknownSym } from "./module";\n')

        findings = analyze_frontend_diagnostics(root)
        fe002 = [f for f in findings if f.rule_id == "FE002"]
        assert len(fe002) == 0


# ---------------------------------------------------------------------------
# FE003 — Missing Default Export
# ---------------------------------------------------------------------------


class TestFE003MissingDefaultExport:
    def test_detects_missing_default_export(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "widget.tsx", "export const Widget = () => null;\n")
        _write(fe / "App.tsx", 'import Widget from "./widget";\n')

        findings = analyze_frontend_diagnostics(root)
        fe003 = [f for f in findings if f.rule_id == "FE003"]
        assert len(fe003) == 1
        assert "does not define a default export" in fe003[0].message
        assert fe003[0].severity == "high"

    def test_valid_default_export_no_finding(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "widget.tsx", "export default function Widget() { return null; }\n")
        _write(fe / "App.tsx", 'import Widget from "./widget";\n')

        findings = analyze_frontend_diagnostics(root)
        fe003 = [f for f in findings if f.rule_id == "FE003"]
        assert len(fe003) == 0


# ---------------------------------------------------------------------------
# FE004 — Un-interpolated Path Parameter Placeholder
# ---------------------------------------------------------------------------


class TestFE004UninterpolatedParamPlaceholder:
    def test_detects_literal_param_in_quotes(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "api.ts", 'export const getProfile = () => fetch("/api/users/{userId}");\n')

        findings = analyze_frontend_diagnostics(root)
        fe004 = [f for f in findings if f.rule_id == "FE004"]
        assert len(fe004) == 1
        assert "{userId}" in fe004[0].message
        assert fe004[0].severity == "medium"

    def test_valid_template_literal_no_finding(self, tmp_path: Path) -> None:
        root = _make_frontend_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(fe / "api.ts", 'export const getProfile = (id: string) => fetch(`/api/users/${id}`);\n')

        findings = analyze_frontend_diagnostics(root)
        fe004 = [f for f in findings if f.rule_id == "FE004"]
        assert len(fe004) == 0

    def test_safety_allowlist_remains_unmodified(self) -> None:
        assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})
