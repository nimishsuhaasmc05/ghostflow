from pathlib import Path
import pytest
from ghostflow.monorepo import discover_monorepo, MonorepoStructure, DiscoveredRoot
from ghostflow.analyzer import scan_project


FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures"
MONOREPO_FIXTURE = FIXTURES_DIR / "monorepo-multi-root-fixture"
DEMO_FIXTURE = FIXTURES_DIR / "demo-project"


def test_monorepo_discovery_multi_root():
    """Verify discovery of 2 frontends, 2 backends, and 1 shared package."""
    assert MONOREPO_FIXTURE.is_dir()
    mono = discover_monorepo(MONOREPO_FIXTURE)

    assert mono.is_monorepo is True
    assert len(mono.frontend_roots) == 2
    assert len(mono.backend_roots) == 2
    assert len(mono.shared_roots) == 1
    assert len(mono.discovered_roots) == 5

    fe_names = {r.name for r in mono.discovered_roots if r.role == "frontend"}
    assert fe_names == {"web-app", "admin-app"}

    be_names = {r.name for r in mono.discovered_roots if r.role == "backend"}
    assert be_names == {"auth-service", "order-service"}

    shared_names = {r.name for r in mono.discovered_roots if r.role == "shared"}
    assert shared_names == {"shared-types"}


def test_monorepo_discovery_single_root_backward_compatibility():
    """Verify backward compatibility with single/dual-root projects like demo-project."""
    assert DEMO_FIXTURE.is_dir()
    mono = discover_monorepo(DEMO_FIXTURE)

    assert mono.is_monorepo is False
    assert len(mono.frontend_roots) == 1
    assert len(mono.backend_roots) == 1
    assert mono.frontend_roots[0].name == "frontend"
    assert mono.backend_roots[0].name == "backend"


def test_monorepo_dict_serialization():
    """Verify serialization structure of MonorepoStructure."""
    mono = discover_monorepo(MONOREPO_FIXTURE)
    d = mono.to_dict()

    assert d["is_monorepo"] is True
    assert d["roots_count"] == 5
    assert len(d["frontend_roots"]) == 2
    assert len(d["backend_roots"]) == 2
    assert len(d["shared_roots"]) == 1
    assert any(r["name"] == "web-app" and r["role"] == "frontend" for r in d["discovered_roots"])
    assert any(r["name"] == "auth-service" and r["role"] == "backend" for r in d["discovered_roots"])


def test_scan_project_end_to_end_monorepo():
    """Verify scan_project aggregates calls and routes across multiple discovered roots."""
    report = scan_project(str(MONOREPO_FIXTURE), allowed_roots=[MONOREPO_FIXTURE])

    assert report["frontend_calls"] >= 3  # login, orders, admin stats
    assert report["backend_routes"] >= 2  # login, orders
    assert "monorepo_structure" in report
    assert report["monorepo_structure"]["is_monorepo"] is True
    assert report["monorepo_structure"]["roots_count"] == 5

    # Missing route for admin stats should be flagged
    findings = report["findings"]
    admin_stat_finding = next((f for f in findings if "/api/v1/admin/stats" in f["title"] or (f.get("details") and f["details"].get("path") == "/api/v1/admin/stats")), None)
    assert admin_stat_finding is not None
    assert admin_stat_finding["rule_id"] == "API001"


def test_monorepo_no_duplicate_file_scanning(tmp_path: Path):
    """Verify that monorepo roots do not cause identical files to be scanned repeatedly."""
    proj = tmp_path / "monorepo"
    proj.mkdir()
    apps = proj / "apps"
    apps.mkdir()
    app1 = apps / "app1"
    app1.mkdir()
    (app1 / "package.json").write_text('{"name": "app1", "dependencies": {"react": "^18.0.0"}}', encoding="utf-8")
    src = app1 / "src"
    src.mkdir()
    (src / "App.tsx").write_text("fetch('/api/v1/data');", encoding="utf-8")

    services = proj / "services"
    services.mkdir()
    svc1 = services / "svc1"
    svc1.mkdir()
    (svc1 / "main.py").write_text("""
from fastapi import FastAPI
app = FastAPI()
@app.get('/api/v1/data')
def get_data(): return {}
    """, encoding="utf-8")

    report = scan_project(str(proj), allowed_roots=[proj])
    # Exactly 1 call, exactly 1 route, zero duplicates
    assert report["frontend_calls"] == 1
    assert report["backend_routes"] == 1
    assert len(report["findings"]) == 0
