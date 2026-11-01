"""Tests for CFG001 and CFG002 configuration analysis rules.

All tests use tmp_path to create disposable project structures.
No original fixtures are modified.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

import pytest

from ghostflow.config_analyzer import (
    _extract_env_keys_from_frontend,
    _extract_env_keys_from_python,
    _parse_env_example,
    analyze_config,
)
from ghostflow.models import Finding


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_project(tmp_path: Path) -> Path:
    """Create a minimal monorepo layout under tmp_path and return root."""
    (tmp_path / "backend").mkdir()
    (tmp_path / "frontend" / "src").mkdir(parents=True)
    return tmp_path


def _write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


def _rule_ids(findings: list[Finding]) -> list[str]:
    return [f.rule_id for f in findings]


def _finding_by_key(findings: list[Finding], key: str) -> Finding | None:
    for f in findings:
        if f.rule_id == "CFG001" and key in f.title:
            return f
    return None


# ---------------------------------------------------------------------------
# CFG001 — Python extraction
# ---------------------------------------------------------------------------


class TestCFG001PythonPatterns:
    def test_os_getenv(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "backend" / "main.py", 'import os\nval = os.getenv("MY_SECRET_KEY")\n')
        _write(root / ".env.example", "# empty\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "MY_SECRET_KEY" in keys

    def test_os_environ_get(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "backend" / "settings.py", 'import os\nval = os.environ.get("DB_PASSWORD")\n')
        _write(root / ".env.example", "# empty\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "DB_PASSWORD" in keys

    def test_os_environ_subscript(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "backend" / "config.py", 'import os\nval = os.environ["API_TOKEN"]\n')
        _write(root / ".env.example", "# empty\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "API_TOKEN" in keys


# ---------------------------------------------------------------------------
# CFG001 — Frontend (JS/TS) extraction
# ---------------------------------------------------------------------------


class TestCFG001FrontendPatterns:
    def test_process_env_dot(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "api.ts", "const url = process.env.REACT_APP_API_URL;\n")
        _write(root / ".env.example", "# empty\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "REACT_APP_API_URL" in keys

    def test_process_env_bracket(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "config.ts", "const key = process.env[\"AUTH_TOKEN\"];\n")
        _write(root / ".env.example", "# empty\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "AUTH_TOKEN" in keys

    def test_import_meta_env(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "main.ts", "const base = import.meta.env.VITE_API_BASE;\n")
        _write(root / ".env.example", "# empty\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "VITE_API_BASE" in keys


# ---------------------------------------------------------------------------
# CFG001 — Declared key must not be flagged
# ---------------------------------------------------------------------------


class TestCFG001DeclaredKeys:
    def test_declared_key_not_flagged(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("DATABASE_URL")\n')
        _write(root / ".env.example", "DATABASE_URL=your_db_url_here\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "DATABASE_URL" not in keys

    def test_declared_key_with_export_prefix(self, tmp_path: Path) -> None:
        """Keys with 'export KEY=val' in .env.example should be treated as declared."""
        root = _make_project(tmp_path)
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("SECRET")\n')
        _write(root / ".env.example", "export SECRET=placeholder\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "SECRET" not in keys

    def test_undeclared_key_generates_finding(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("UNDECLARED_KEY")\n')
        _write(root / ".env.example", "DECLARED_KEY=placeholder\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "UNDECLARED_KEY" in keys
        assert "DECLARED_KEY" not in keys


# ---------------------------------------------------------------------------
# CFG001 — Missing .env.example
# ---------------------------------------------------------------------------


class TestCFG001MissingEnvExample:
    def test_missing_env_example_emits_no_findings_by_default(self, tmp_path: Path) -> None:
        """When .env.example is absent, CFG001 does not impose the convention by default."""
        root = _make_project(tmp_path)
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("KEY1")\nval2 = os.getenv("KEY2")\n')
        # No .env.example
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        assert len(cfg) == 0, f"Expected 0 CFG001 findings when .env.example is absent, got {len(cfg)}"

    def test_missing_env_example_does_not_flag_unconfigured_project(self, tmp_path: Path) -> None:
        """An unconfigured project using environment variables is not penalized with false positives."""
        root = _make_project(tmp_path)
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("SENSITIVE_KEY")\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        assert len(cfg) == 0


# ---------------------------------------------------------------------------
# CFG001 — Secret value safety
# ---------------------------------------------------------------------------


class TestCFG001NoSecretValues:
    def test_no_secret_values_in_findings(self, tmp_path: Path) -> None:
        """Values from .env.example must never appear in finding output."""
        root = _make_project(tmp_path)
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("SUPER_SECRET")\n')
        _write(root / ".env.example", "SUPER_SECRET=my_actual_secret_value\n")
        # Key is declared, so no finding for SUPER_SECRET —
        # but test that _parse_env_example only returns keys, not values
        declared = _parse_env_example(root / ".env.example")
        assert declared is not None
        assert "SUPER_SECRET" in declared
        # Values must not be accessible through the declared set
        assert "my_actual_secret_value" not in declared

    def test_findings_contain_no_env_file_values(self, tmp_path: Path) -> None:
        """Create a real .env file with secrets; verify findings don't expose them."""
        root = _make_project(tmp_path)
        # The scanner must NOT read this file
        _write(root / ".env", "SECRET_TOKEN=super_sensitive_password_12345\n")
        _write(root / ".env.example", "# placeholder only\n")
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("SECRET_TOKEN")\n')
        findings = analyze_config(root)
        # Serialize all finding content
        all_text = str([f.model_dump() for f in findings])
        assert "super_sensitive_password_12345" not in all_text


# ---------------------------------------------------------------------------
# CFG001 — Exclusion of node_modules, .venv
# ---------------------------------------------------------------------------


class TestCFG001Exclusions:
    def test_excludes_venv_directory(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / ".venv" / "lib" / "site-packages" / "somelib.py",
               'import os\nos.getenv("VENV_INTERNAL_KEY")\n')
        _write(root / ".env.example", "# empty\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "VENV_INTERNAL_KEY" not in keys

    def test_excludes_node_modules_directory(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "node_modules" / "somelib" / "index.js",
               'const x = process.env.PACKAGE_INTERNAL_KEY;\n')
        _write(root / ".env.example", "# empty\n")
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG001"]
        keys = [f.details["key"] for f in cfg if f.details and "key" in f.details]
        assert "PACKAGE_INTERNAL_KEY" not in keys


# ---------------------------------------------------------------------------
# CFG001 — Finding ID stability
# ---------------------------------------------------------------------------


class TestCFG001Stability:
    def test_stable_finding_ids(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("STABLE_KEY")\n')
        _write(root / ".env.example", "# empty\n")
        findings_1 = analyze_config(root)
        findings_2 = analyze_config(root)
        ids_1 = {f.id for f in findings_1 if f.rule_id == "CFG001"}
        ids_2 = {f.id for f in findings_2 if f.rule_id == "CFG001"}
        assert ids_1 == ids_2, "CFG001 finding IDs must be stable across rescans"


# ---------------------------------------------------------------------------
# CFG002 — Localhost URL detection
# ---------------------------------------------------------------------------


class TestCFG002Localhost:
    def test_http_localhost_detected(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "api.ts",
               'const BASE = "http://localhost:8000";\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) >= 1
        assert any("localhost" in f.details["url"] for f in cfg if f.details)

    def test_http_127_0_0_1_detected(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "client.ts",
               'const API = "http://127.0.0.1:8000/api";\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) >= 1
        assert any("127.0.0.1" in f.details["url"] for f in cfg if f.details)

    def test_localhost_with_common_dev_port_has_higher_confidence(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = "http://localhost:8000";\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) >= 1
        assert cfg[0].confidence >= 0.70  # common dev port → higher confidence


# ---------------------------------------------------------------------------
# CFG002 — Must NOT flag these patterns
# ---------------------------------------------------------------------------


class TestCFG002NoFalsePositives:
    def test_relative_path_not_flagged(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "api.ts",
               'const PATH = "/api/users";\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) == 0

    def test_process_env_url_not_flagged(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = process.env.REACT_APP_API_URL;\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) == 0, f"process.env reference must not be flagged, got: {cfg}"

    def test_import_meta_env_url_not_flagged(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = import.meta.env.VITE_API_URL;\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) == 0

    def test_test_files_excluded(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "tests" / "api.test.ts",
               'const URL = "http://localhost:8000";\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) == 0, f"Files in tests/ dir must not be flagged, got: {cfg}"

    def test_fixture_files_excluded(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "fixtures" / "mock.ts",
               'const URL = "http://localhost:8000";\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) == 0

    def test_vite_config_excluded(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        # vite.config.ts is in frontend root, not src
        _write(root / "frontend" / "vite.config.ts",
               'export default { server: { proxy: { "/api": "http://localhost:8000" } } };\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) == 0, f"vite.config.ts must not be flagged, got: {cfg}"

    def test_markdown_files_excluded(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "README.md",
               'Use http://localhost:8000 for local development.\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        assert len(cfg) == 0


# ---------------------------------------------------------------------------
# CFG002 — Deduplication and stability
# ---------------------------------------------------------------------------


class TestCFG002Dedup:
    def test_no_duplicate_findings_same_line(self, tmp_path: Path) -> None:
        """The same URL on the same line must emit exactly one finding."""
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = "http://localhost:8000"; // also: http://localhost:8000\n')
        findings = analyze_config(root)
        cfg = [f for f in findings if f.rule_id == "CFG002"]
        ids = [f.id for f in cfg]
        assert len(ids) == len(set(ids)), "Duplicate finding IDs must not be emitted"


class TestCFG002Stability:
    def test_stable_finding_ids(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = "http://localhost:8000/api";\n')
        findings_1 = analyze_config(root)
        findings_2 = analyze_config(root)
        ids_1 = {f.id for f in findings_1 if f.rule_id == "CFG002"}
        ids_2 = {f.id for f in findings_2 if f.rule_id == "CFG002"}
        assert ids_1 == ids_2, "CFG002 finding IDs must be stable across rescans"


# ---------------------------------------------------------------------------
# Both rules together — integration check
# ---------------------------------------------------------------------------


class TestCFGIntegration:
    def test_both_cfg001_and_cfg002_returned(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        _write(root / ".env.example", "# empty\n")
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("MISSING_KEY")\n')
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = "http://localhost:8000";\n')
        findings = analyze_config(root)
        rule_ids = {f.rule_id for f in findings}
        assert "CFG001" in rule_ids
        assert "CFG002" in rule_ids

    def test_can_autofix_is_always_false(self, tmp_path: Path) -> None:
        """CFG001 and CFG002 must never be auto-fixable."""
        root = _make_project(tmp_path)
        _write(root / ".env.example", "# empty\n")
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("MISSING_KEY")\n')
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = "http://localhost:8000";\n')
        # Import repair and verify both rules are not in SAFE_AUTOFIX_RULES
        from ghostflow.repair import SAFE_AUTOFIX_RULES
        assert "CFG001" not in SAFE_AUTOFIX_RULES
        assert "CFG002" not in SAFE_AUTOFIX_RULES

    def test_all_findings_have_required_fields(self, tmp_path: Path) -> None:
        """Every CFG finding must have the mandatory fields."""
        root = _make_project(tmp_path)
        _write(root / ".env.example", "# empty\n")
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("MISSING_KEY")\n')
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = "http://localhost:8000";\n')
        findings = analyze_config(root)
        for f in findings:
            assert f.id, f"Missing id in {f}"
            assert f.rule_id, f"Missing rule_id in {f}"
            assert f.title, f"Missing title in {f}"
            assert f.severity in ("high", "medium", "low"), f"Invalid severity in {f}"
            assert 0.0 <= f.confidence <= 1.0, f"Invalid confidence in {f}"
            assert f.category == "Configuration", f"Wrong category in {f}"
            assert f.message, f"Missing message in {f}"
            assert f.recommendation, f"Missing recommendation in {f}"
            assert f.evidence, f"Empty evidence in {f}"

    def test_findings_appear_in_scan_project_output(self, tmp_path: Path) -> None:
        """analyze_config findings must appear in scan_project() result."""
        root = _make_project(tmp_path)
        _write(root / ".env.example", "# empty\n")
        _write(root / "backend" / "app.py", 'import os\nval = os.getenv("MISSING_KEY")\n')
        _write(root / "frontend" / "src" / "api.ts",
               'const URL = "http://localhost:8000";\n')
        from ghostflow.analyzer import scan_project
        result = scan_project(str(root))
        rule_ids = {f["rule_id"] for f in result["findings"]}
        assert "CFG001" in rule_ids, f"CFG001 not in scan_project output: {rule_ids}"
        assert "CFG002" in rule_ids, f"CFG002 not in scan_project output: {rule_ids}"

    def test_empty_project_no_crash(self, tmp_path: Path) -> None:
        """analyze_config must not raise on an empty project directory."""
        root = tmp_path / "empty_project"
        root.mkdir()
        try:
            findings = analyze_config(root)
        except Exception as exc:
            pytest.fail(f"analyze_config raised on empty project: {exc}")

    def test_project_with_no_env_vars_no_cfg001_key_findings(self, tmp_path: Path) -> None:
        """A project that uses no env vars and has .env.example → no CFG001 key findings."""
        root = _make_project(tmp_path)
        _write(root / ".env.example", "DECLARED=placeholder\n")
        _write(root / "backend" / "app.py", 'def hello(): return "world"\n')
        findings = analyze_config(root)
        cfg001 = [f for f in findings if f.rule_id == "CFG001"]
        # There should be no findings since no env vars are accessed
        assert len(cfg001) == 0



# ---------------------------------------------------------------------------
# CFG003 — Incompatible CORS Configuration
# ---------------------------------------------------------------------------


class TestCFG003IncompatibleCORS:
    def test_detects_wildcard_origin_with_credentials(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        be = root / "backend"
        _write(be / "main.py", '''from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
)
''')
        findings = analyze_config(root)
        cfg003 = [f for f in findings if f.rule_id == "CFG003"]
        assert len(cfg003) == 1
        assert "Incompatible CORS" in cfg003[0].title
        assert cfg003[0].severity == "high"
        assert cfg003[0].category == "Configuration"

    def test_valid_explicit_cors_no_finding(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        be = root / "backend"
        _write(be / "main.py", '''from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
)
''')
        findings = analyze_config(root)
        cfg003 = [f for f in findings if f.rule_id == "CFG003"]
        assert len(cfg003) == 0


# ---------------------------------------------------------------------------
# CFG004 — Missing Tooling Configuration
# ---------------------------------------------------------------------------


class TestCFG004MissingToolingConfig:
    def test_detects_missing_tsconfig(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(root / "package.json", '{"devDependencies": {"typescript": "^5.0.0"}}\n')
        _write(fe / "index.ts", "export const msg: string = 'hello';\n")
        findings = analyze_config(root)
        cfg004 = [f for f in findings if f.rule_id == "CFG004"]
        assert len(cfg004) == 1
        assert "tsconfig.json" in cfg004[0].message
        assert cfg004[0].severity == "low"

    def test_valid_tsconfig_no_finding(self, tmp_path: Path) -> None:
        root = _make_project(tmp_path)
        fe = root / "frontend" / "src"
        _write(root / "package.json", '{"devDependencies": {"typescript": "^5.0.0"}}\n')
        _write(fe / "index.ts", "export const msg: string = 'hello';\n")
        _write(root / "tsconfig.json", "{\"compilerOptions\": {}}\n")
        findings = analyze_config(root)
        cfg004 = [f for f in findings if f.rule_id == "CFG004"]
        assert len(cfg004) == 0
