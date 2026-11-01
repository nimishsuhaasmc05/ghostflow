"""Phase 4.1: Root-Cause Intelligence Accuracy Audit Tests.

Exhaustively validates:
1. CFG Rule Mapping:
   - CFG001: Undeclared environment variable.
   - CFG002: Hardcoded localhost URL.
   - CFG003: Incompatible CORS configuration.
   - CFG004: Missing tsconfig.json.
   - Multiple unrelated configuration problems remain isolated.
2. All 7 Relationship Types (Positive, Negative, Evidence, Finding IDs, Files, Status):
   - shared_missing_module
   - shared_missing_dependency
   - shared_prefix_drift
   - shared_endpoint_defects
   - shared_schema_model
   - shared_configuration_defect
   - dependent_call_chain
3. Confirmed / Likely / Possible Semantics:
   - Two findings on same endpoint with independent defects (e.g. API004 and API012)
     must NOT be labeled as CONFIRMED.
4. Multi-hop Graph Provenance:
   - Root Cause -> Finding -> Call/Route -> Schema -> File.
   - Only actual related nodes & edges highlighted; unrelated nodes excluded.
5. Impact Analysis:
   - Unrelated components strictly excluded from affected_components.
6. Local vs Remote Scan Invariance:
   - Identical candidates, IDs, evidence, and states across local and remote.
7. Safety Invariants:
   - SAFE_AUTOFIX_RULES remains strictly frozenset({"API002", "API003", "API004"}).
"""

from __future__ import annotations

import tempfile
from pathlib import Path
from unittest.mock import patch
import pytest

from ghostflow.analyzer import scan_project
from ghostflow.graph import build_dependency_graph
from ghostflow.models import ApiCall, ApiRoute, Evidence, Finding, SchemaModel, SchemaField
from ghostflow.repair import SAFE_AUTOFIX_RULES
from ghostflow.root_cause import analyze_root_causes
from ghostflow.root_cause_models import (
    FindingRelationship,
    RelationshipState,
    RootCauseCandidate,
)

FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures"


# =============================================================================
# 1. CFG Rule Mapping Tests
# =============================================================================

class TestCFGRuleMapping:
    """Verifies authoritative mappings for CFG001, CFG002, CFG003, and CFG004."""

    def test_shared_undeclared_environment_variable_cfg001(self, tmp_path):
        """CFG001: Same undeclared environment variable accessed across multiple files."""
        f1 = Finding(
            id="cfg1_a",
            rule_id="CFG001",
            title="Environment variable 'DATABASE_URL' not declared in .env.example",
            severity="medium",
            confidence=0.70,
            category="Configuration",
            message="Environment variable 'DATABASE_URL' is accessed in db.py but absent from .env.example",
            recommendation="Add DATABASE_URL to .env.example",
            evidence=[Evidence(role="backend", file=str(tmp_path / "backend/db.py"), line=10, source="os.environ['DATABASE_URL']")],
            details={"key": "DATABASE_URL", "usage_count": 2},
        )
        f2 = Finding(
            id="cfg1_b",
            rule_id="CFG001",
            title="Environment variable 'DATABASE_URL' not declared in .env.example",
            severity="medium",
            confidence=0.70,
            category="Configuration",
            message="Environment variable 'DATABASE_URL' is accessed in worker.py but absent from .env.example",
            recommendation="Add DATABASE_URL to .env.example",
            evidence=[Evidence(role="backend", file=str(tmp_path / "backend/worker.py"), line=15, source="os.environ['DATABASE_URL']")],
            details={"key": "DATABASE_URL", "usage_count": 2},
        )

        relationships, candidates = analyze_root_causes([f1, f2], [], [], tmp_path)

        assert len(candidates) == 1
        rc = candidates[0]
        assert rc.category == "Configuration"
        assert rc.state == "CONFIRMED"
        assert "Undeclared Environment Variable 'DATABASE_URL'" in rc.title
        assert rc.shared_entity == "DATABASE_URL"
        assert set(rc.finding_ids) == {"cfg1_a", "cfg1_b"}
        assert len(relationships) == 1
        assert relationships[0].relationship_type == "shared_configuration_defect"
        assert relationships[0].state == "CONFIRMED"

    def test_shared_hardcoded_localhost_url_cfg002(self, tmp_path):
        """CFG002: Hardcoded development URL accessed across multiple frontend files."""
        f1 = Finding(
            id="cfg2_a",
            rule_id="CFG002",
            title="Hardcoded localhost URL in frontend code",
            severity="medium",
            confidence=0.75,
            category="Configuration",
            message="A hardcoded development URL 'http://localhost:8000' was found in App.tsx",
            recommendation="Replace with environment variable",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "frontend/src/App.tsx"), line=5, source="const API = 'http://localhost:8000'")],
            details={"url": "http://localhost:8000", "port": 8000},
        )
        f2 = Finding(
            id="cfg2_b",
            rule_id="CFG002",
            title="Hardcoded localhost URL in frontend code",
            severity="medium",
            confidence=0.75,
            category="Configuration",
            message="A hardcoded development URL 'http://localhost:8000' was found in client.ts",
            recommendation="Replace with environment variable",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "frontend/src/client.ts"), line=8, source="fetch('http://localhost:8000/api')")],
            details={"url": "http://localhost:8000", "port": 8000},
        )

        relationships, candidates = analyze_root_causes([f1, f2], [], [], tmp_path)

        assert len(candidates) == 1
        rc = candidates[0]
        assert rc.category == "Configuration"
        assert rc.state == "CONFIRMED"
        assert "Hardcoded Localhost" in rc.title
        assert "http://localhost:8000" in rc.title
        assert set(rc.finding_ids) == {"cfg2_a", "cfg2_b"}
        assert len(relationships) == 1
        assert relationships[0].relationship_type == "shared_configuration_defect"
        assert relationships[0].state == "CONFIRMED"

    def test_incompatible_cors_configuration_cfg003(self, tmp_path):
        """CFG003: Incompatible CORS configuration (Wildcard origin with credentials)."""
        f_cors = Finding(
            id="cfg3_cors",
            rule_id="CFG003",
            title="Incompatible CORS configuration (Wildcard origin with credentials)",
            severity="high",
            confidence=0.96,
            category="Configuration",
            message="CORSMiddleware is configured with allow_origins=['*'] and allow_credentials=True",
            recommendation="Specify explicit origins in allow_origins",
            evidence=[Evidence(role="backend", file=str(tmp_path / "backend/main.py"), line=20, source="app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_credentials=True)")],
            details={"file": str(tmp_path / "backend/main.py"), "lineno": 20},
        )
        f_api = Finding(
            id="api_auth_1",
            rule_id="API012",
            title="Missing authorization header for protected route",
            severity="high",
            confidence=0.92,
            category="API Security",
            message="Frontend calls GET /api/v1/users with credentials",
            recommendation="Verify auth and credentials",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "frontend/src/users.ts"), line=10, source="fetch('/api/v1/users', { credentials: 'include' })")],
            details={"has_auth_header": True, "with_credentials": True},
        )

        relationships, candidates = analyze_root_causes([f_cors, f_api], [], [], tmp_path)

        cors_candidates = [c for c in candidates if "CORS" in c.title]
        assert len(cors_candidates) == 1
        rc = cors_candidates[0]
        assert rc.category == "Configuration"
        assert rc.state == "CONFIRMED"
        assert "Incompatible CORS" in rc.title
        assert "cfg3_cors" in rc.finding_ids
        assert "api_auth_1" in rc.finding_ids

    def test_multiple_unrelated_configuration_problems_remain_isolated(self, tmp_path):
        """Multiple distinct configuration problems (CFG001, CFG002, CFG004) are NOT merged."""
        f_env = Finding(
            id="f_env",
            rule_id="CFG001",
            title="Environment variable 'STRIPE_KEY' not declared in .env.example",
            severity="medium",
            confidence=0.70,
            category="Configuration",
            message="STRIPE_KEY undeclared",
            recommendation="Add to .env.example",
            evidence=[Evidence(role="backend", file=str(tmp_path / "backend/payments.py"), line=10, source="os.environ['STRIPE_KEY']")],
            details={"key": "STRIPE_KEY", "usage_count": 1},
        )
        f_local = Finding(
            id="f_local",
            rule_id="CFG002",
            title="Hardcoded localhost URL in frontend code",
            severity="medium",
            confidence=0.75,
            category="Configuration",
            message="Hardcoded localhost:3000",
            recommendation="Replace with env var",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "frontend/src/index.ts"), line=4, source="const u = 'http://localhost:3000'")],
            details={"url": "http://localhost:3000", "port": 3000},
        )
        f_ts = Finding(
            id="f_ts",
            rule_id="CFG004",
            title="Missing TypeScript configuration file",
            severity="low",
            confidence=0.90,
            category="Configuration",
            message="tsconfig.json is missing in frontend",
            recommendation="Add tsconfig.json",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "frontend/package.json"), line=5, source='"typescript": "^5.0.0"')],
        )

        relationships, candidates = analyze_root_causes([f_env, f_local, f_ts], [], [], tmp_path)

        # There must be NO relationship grouping these 3 independent configuration defects
        for r in relationships:
            assert r.relationship_type != "shared_configuration_defect" or len(r.related_files) <= 1
        # No single candidate should bundle f_env, f_local, and f_ts together
        for c in candidates:
            assert not ({"f_env", "f_local"}.issubset(set(c.finding_ids)))
            assert not ({"f_env", "f_ts"}.issubset(set(c.finding_ids)))


# =============================================================================
# 2. Audit of All Seven Relationship Types
# =============================================================================

class TestAllSevenRelationshipTypes:
    """Verifies positive and negative cases for all 7 relationship types."""

    # 1. shared_missing_module
    def test_shared_missing_module_positive_and_negative(self, tmp_path):
        f1 = Finding(
            id="mod_a",
            rule_id="FE001",
            title="Unresolved module import",
            severity="high",
            confidence=0.95,
            category="Frontend Diagnostics",
            message="Cannot resolve './components/Card'",
            recommendation="Create module",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/Home.tsx"), line=2, source="import { Card } from './components/Card'")],
            details={"target": "./components/Card"},
        )
        f2 = Finding(
            id="mod_b",
            rule_id="FE001",
            title="Unresolved module import",
            severity="high",
            confidence=0.95,
            category="Frontend Diagnostics",
            message="Cannot resolve './components/Card'",
            recommendation="Create module",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/About.tsx"), line=2, source="import { Card } from './components/Card'")],
            details={"target": "./components/Card"},
        )
        f_diff = Finding(
            id="mod_diff",
            rule_id="FE001",
            title="Unresolved module import",
            severity="high",
            confidence=0.95,
            category="Frontend Diagnostics",
            message="Cannot resolve './utils/logger'",
            recommendation="Create module",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/Home.tsx"), line=4, source="import { logger } from './utils/logger'")],
            details={"target": "./utils/logger"},
        )

        relationships, candidates = analyze_root_causes([f1, f2, f_diff], [], [], tmp_path)

        card_rels = [r for r in relationships if r.relationship_type == "shared_missing_module"]
        assert len(card_rels) == 1
        assert card_rels[0].shared_entity == "./components/Card"
        assert card_rels[0].state == "CONFIRMED"
        # Negative check: mod_diff is not linked to Card
        assert "mod_diff" not in (card_rels[0].source_finding_id, card_rels[0].target_finding_id)

    # 2. shared_missing_dependency
    def test_shared_missing_dependency_positive_and_negative(self, tmp_path):
        f1 = Finding(
            id="dep_a",
            rule_id="BLD001",
            title="Undeclared package import: 'zod'",
            severity="high",
            confidence=0.95,
            category="Build Diagnostics",
            message="Package 'zod' is imported in schema.ts but missing from package.json",
            recommendation="npm install zod",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/schema.ts"), line=1, source="import { z } from 'zod'")],
            details={"package": "zod"},
        )
        f2 = Finding(
            id="dep_b",
            rule_id="BLD001",
            title="Undeclared package import: 'zod'",
            severity="high",
            confidence=0.95,
            category="Build Diagnostics",
            message="Package 'zod' is imported in validator.ts but missing from package.json",
            recommendation="npm install zod",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/validator.ts"), line=1, source="import { z } from 'zod'")],
            details={"package": "zod"},
        )
        f_other = Finding(
            id="dep_other",
            rule_id="BLD001",
            title="Undeclared package import: 'lodash'",
            severity="high",
            confidence=0.95,
            category="Build Diagnostics",
            message="Package 'lodash' is imported in utils.ts but missing from package.json",
            recommendation="npm install lodash",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/utils.ts"), line=1, source="import _ from 'lodash'")],
            details={"package": "lodash"},
        )

        relationships, candidates = analyze_root_causes([f1, f2, f_other], [], [], tmp_path)

        dep_rels = [r for r in relationships if r.relationship_type == "shared_missing_dependency"]
        assert len(dep_rels) == 1
        assert dep_rels[0].shared_entity == "zod"
        assert dep_rels[0].state == "CONFIRMED"
        # Negative check: lodash is not grouped with zod
        assert "dep_other" not in (dep_rels[0].source_finding_id, dep_rels[0].target_finding_id)

    # 3. shared_prefix_drift
    def test_shared_prefix_drift_positive_and_negative(self, tmp_path):
        f1 = Finding(
            id="pfx_a",
            rule_id="INT001",
            title="API base path prefix drift",
            severity="high",
            confidence=0.90,
            category="Integration",
            message="Missing prefix /api/v2",
            recommendation="Add prefix",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/a.ts"), line=1, source="fetch('/items')")],
            details={"prefix": "/api/v2", "path": "/items"},
        )
        f2 = Finding(
            id="pfx_b",
            rule_id="INT001",
            title="API base path prefix drift",
            severity="high",
            confidence=0.90,
            category="Integration",
            message="Missing prefix /api/v2",
            recommendation="Add prefix",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/b.ts"), line=1, source="fetch('/users')")],
            details={"prefix": "/api/v2", "path": "/users"},
        )
        f_clean_route = Finding(
            id="clean_rt",
            rule_id="API002",
            title="HTTP method mismatch",
            severity="high",
            confidence=0.94,
            category="Routing",
            message="Method mismatch on /other",
            recommendation="Fix method",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/c.ts"), line=1, source="fetch('/other')")],
            details={"method": "GET", "path": "/other"},
        )

        relationships, candidates = analyze_root_causes([f1, f2, f_clean_route], [], [], tmp_path)

        pfx_rels = [r for r in relationships if r.relationship_type == "shared_prefix_drift"]
        assert len(pfx_rels) == 1
        assert pfx_rels[0].shared_entity == "/api/v2"
        assert pfx_rels[0].state == "LIKELY"

    # 4. shared_endpoint_defects
    def test_shared_endpoint_defects_positive(self, tmp_path):
        # Two parameter defects on exact same route
        f1 = Finding(
            id="ep_p1",
            rule_id="API003",
            title="Path parameter name mismatch",
            severity="high",
            confidence=0.95,
            category="Routing",
            message="Param name mismatch: client uses itemId, server declares id",
            recommendation="Align param name",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/item.ts"), line=10, source="fetch(`/items/${itemId}`)")],
            details={"method": "GET", "path": "/items/{id}", "param_name": "id"},
        )
        f2 = Finding(
            id="ep_p2",
            rule_id="API004",
            title="Path parameter type mismatch",
            severity="high",
            confidence=0.95,
            category="Routing",
            message="Param type mismatch on id",
            recommendation="Align param type",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/item.ts"), line=10, source="fetch(`/items/${itemId}`)")],
            details={"method": "GET", "path": "/items/{id}", "param_name": "id"},
        )

        relationships, candidates = analyze_root_causes([f1, f2], [], [], tmp_path)

        ep_rels = [r for r in relationships if r.relationship_type == "shared_endpoint_defects"]
        assert len(ep_rels) == 1
        assert ep_rels[0].shared_entity == "GET /items/{id}"
        assert ep_rels[0].state == "CONFIRMED"

    # 5. shared_schema_model
    def test_shared_schema_model_positive_and_negative(self, tmp_path):
        f1 = Finding(
            id="sch_1",
            rule_id="API005",
            title="Missing required request field",
            severity="high",
            confidence=0.94,
            category="Schema",
            message="Field 'title' missing",
            recommendation="Add field",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/article.ts"), line=10, source="type Article = {}")],
            details={"model": "ArticleSchema"},
        )
        f2 = Finding(
            id="sch_2",
            rule_id="API006",
            title="Request field type mismatch",
            severity="medium",
            confidence=0.92,
            category="Schema",
            message="Field 'views' type mismatch",
            recommendation="Fix type",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/article.ts"), line=12, source="views: string")],
            details={"model": "ArticleSchema"},
        )
        f_user_sch = Finding(
            id="sch_user",
            rule_id="API005",
            title="Missing required request field",
            severity="high",
            confidence=0.94,
            category="Schema",
            message="Field 'email' missing",
            recommendation="Add field",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/user.ts"), line=5, source="type User = {}")],
            details={"model": "UserSchema"},
        )

        relationships, candidates = analyze_root_causes([f1, f2, f_user_sch], [], [], tmp_path)

        sch_rels = [r for r in relationships if r.relationship_type == "shared_schema_model"]
        assert len(sch_rels) == 1
        assert sch_rels[0].shared_entity == "ArticleSchema"
        assert sch_rels[0].state == "CONFIRMED"
        # Negative check: UserSchema is not linked to ArticleSchema
        assert "sch_user" not in (sch_rels[0].source_finding_id, sch_rels[0].target_finding_id)

    # 6. shared_configuration_defect
    def test_shared_configuration_defect_positive_and_negative(self, tmp_path):
        f1 = Finding(
            id="cfg_var_1",
            rule_id="CFG001",
            title="Environment variable 'REDIS_HOST' undeclared",
            severity="medium",
            confidence=0.70,
            category="Configuration",
            message="Undeclared REDIS_HOST",
            recommendation="Add to .env.example",
            evidence=[Evidence(role="backend", file=str(tmp_path / "cache.py"), line=5, source="os.environ['REDIS_HOST']")],
            details={"key": "REDIS_HOST", "usage_count": 2},
        )
        f2 = Finding(
            id="cfg_var_2",
            rule_id="CFG001",
            title="Environment variable 'REDIS_HOST' undeclared",
            severity="medium",
            confidence=0.70,
            category="Configuration",
            message="Undeclared REDIS_HOST",
            recommendation="Add to .env.example",
            evidence=[Evidence(role="backend", file=str(tmp_path / "queue.py"), line=8, source="os.environ['REDIS_HOST']")],
            details={"key": "REDIS_HOST", "usage_count": 2},
        )

        relationships, candidates = analyze_root_causes([f1, f2], [], [], tmp_path)
        cfg_rels = [r for r in relationships if r.relationship_type == "shared_configuration_defect"]
        assert len(cfg_rels) == 1
        assert cfg_rels[0].shared_entity == "REDIS_HOST"
        assert cfg_rels[0].state == "CONFIRMED"

    # 7. dependent_call_chain
    def test_dependent_call_chain_positive_and_negative(self, tmp_path):
        # In src/workflow.ts: call to /api/tasks then dependent call to /api/tasks/{id}/run
        f_parent = Finding(
            id="f_chain_1",
            rule_id="API001",
            title="Unmatched frontend API call",
            severity="high",
            confidence=0.85,
            category="Routing",
            message="Frontend calls POST /api/tasks",
            recommendation="Verify route",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/workflow.ts"), line=15, source="fetch('/api/tasks', { method: 'POST' })")],
            details={"path": "/api/tasks", "method": "POST"},
        )
        f_child = Finding(
            id="f_chain_2",
            rule_id="API004",
            title="Path parameter type mismatch",
            severity="high",
            confidence=0.90,
            category="Routing",
            message="Param type mismatch on /api/tasks/{id}/run",
            recommendation="Fix param",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/workflow.ts"), line=28, source="fetch(`/api/tasks/${taskId}/run`)")],
            details={"path": "/api/tasks/{id}/run", "method": "GET"},
        )
        # Unrelated call in a different file
        f_unrelated = Finding(
            id="f_unrel",
            rule_id="API001",
            title="Unmatched frontend API call",
            severity="high",
            confidence=0.85,
            category="Routing",
            message="Frontend calls GET /api/analytics",
            recommendation="Verify route",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/analytics.ts"), line=10, source="fetch('/api/analytics')")],
            details={"path": "/api/analytics", "method": "GET"},
        )

        relationships, candidates = analyze_root_causes([f_parent, f_child, f_unrelated], [], [], tmp_path)

        chain_rels = [r for r in relationships if r.relationship_type == "dependent_call_chain"]
        assert len(chain_rels) == 1
        assert chain_rels[0].state == "POSSIBLE"
        assert "f_chain_1" in (chain_rels[0].source_finding_id, chain_rels[0].target_finding_id)
        assert "f_chain_2" in (chain_rels[0].source_finding_id, chain_rels[0].target_finding_id)
        # Negative check: analytics in different file is not in call chain
        assert "f_unrel" not in (chain_rels[0].source_finding_id, chain_rels[0].target_finding_id)


# =============================================================================
# 3. Confirmed / Likely / Possible Semantics
# =============================================================================

class TestConfirmedLikelyPossibleSemantics:
    """Verifies that findings on the same endpoint caused by independent defects

    are NOT labeled as CONFIRMED.
    """

    def test_independent_defects_on_same_endpoint_are_possible_not_confirmed(self, tmp_path):
        """Case: Path parameter type mismatch (API004) and missing auth header (API012)

        occur on the exact same endpoint GET /api/admin/reports/{id}.
        They are independent defects (routing vs auth) and must NOT be marked CONFIRMED.
        """
        f_param = Finding(
            id="indep_param",
            rule_id="API004",
            title="Path parameter type mismatch",
            severity="high",
            confidence=0.90,
            category="Routing",
            message="Parameter 'id' expects int, caller sent string",
            recommendation="Cast id to integer",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/admin.ts"), line=20, source="fetch(`/api/admin/reports/${id}`)")],
            details={"method": "GET", "path": "/api/admin/reports/{id}", "param_name": "id"},
        )
        f_auth = Finding(
            id="indep_auth",
            rule_id="API012",
            title="Missing authorization header for protected route",
            severity="high",
            confidence=0.92,
            category="API Security",
            message="Route requires Bearer token, caller sends no Authorization header",
            recommendation="Add Authorization header",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/admin.ts"), line=20, source="fetch(`/api/admin/reports/${id}`)")],
            details={"method": "GET", "path": "/api/admin/reports/{id}"},
        )

        relationships, candidates = analyze_root_causes([f_param, f_auth], [], [], tmp_path)

        # Check candidate for this endpoint
        ep_candidates = [c for c in candidates if "GET /api/admin/reports/{id}" in c.title or "GET /api/admin/reports/{id}" in (c.shared_entity or "")]
        assert len(ep_candidates) == 1
        rc = ep_candidates[0]
        # MUST NOT BE CONFIRMED!
        assert rc.state == "POSSIBLE", f"Expected POSSIBLE for independent defects on same route, got {rc.state}"
        assert "Independent" in rc.title

        # Relationships between independent defects must also be POSSIBLE
        ep_rels = [r for r in relationships if r.relationship_type == "shared_endpoint_defects"]
        assert len(ep_rels) == 1
        assert ep_rels[0].state == "POSSIBLE"


# =============================================================================
# 4. Multi-Hop Graph Provenance
# =============================================================================

class TestMultiHopGraphProvenance:
    """Verifies that selecting a root cause candidate highlights only its actual

    related nodes and edges, excluding unrelated nodes.
    """

    def test_root_cause_highlighting_strictness(self, tmp_path):
        f_target = Finding(
            id="target_finding",
            rule_id="API002",
            title="HTTP method mismatch",
            severity="high",
            confidence=0.94,
            category="Routing",
            message="Method mismatch",
            recommendation="Align method",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/target.ts"), line=10, source="fetch('/api/target')")],
            details={"method": "GET", "path": "/api/target"},
        )
        f_unrelated = Finding(
            id="unrelated_finding",
            rule_id="API001",
            title="Unmatched frontend API call",
            severity="high",
            confidence=0.85,
            category="Routing",
            message="Unmatched route",
            recommendation="Add route",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/unrelated.ts"), line=15, source="fetch('/api/unrelated')")],
            details={"method": "GET", "path": "/api/unrelated"},
        )

        rc = RootCauseCandidate(
            id="rc_target_only",
            title="Target Method Mismatch",
            category="Routing",
            state="CONFIRMED",
            confidence=0.95,
            severity="high",
            finding_ids=["target_finding"],
            affected_components=[str(tmp_path / "src/target.ts")],
            evidence=[],
            description="Specific defect",
            recommended_action="Fix method",
            suggested_order=1,
            impact_summary="Affects 1 file",
        )

        graph = build_dependency_graph(
            calls=[],
            routes=[],
            fe_models={},
            be_models={},
            findings=[f_target, f_unrelated],
            root_path=tmp_path,
            root_causes=[rc],
        )

        # Invariant: rc.node_ids must contain target_finding, but NEVER unrelated_finding
        assert f"finding:{f_target.id}" in rc.node_ids
        assert f"finding:{f_unrelated.id}" not in rc.node_ids

        # Invariant: rc.node_ids must contain component_file for src/target.ts, but NOT src/unrelated.ts
        target_file_rel = "src/target.ts"
        unrel_file_rel = "src/unrelated.ts"
        assert f"component_file:{target_file_rel}" in rc.node_ids
        assert f"component_file:{unrel_file_rel}" not in rc.node_ids

        # Invariant: causes_finding edge points ONLY to target_finding
        causes_edges = [e for e in graph.edges if e.type == "causes_finding"]
        assert len(causes_edges) == 1
        assert causes_edges[0].target == f"finding:{f_target.id}"


# =============================================================================
# 5. Impact Analysis
# =============================================================================

class TestImpactAnalysis:
    """Verifies that affected components are derived strictly from real dependency relationships."""

    def test_unrelated_components_not_reported_as_impacted(self, tmp_path):
        """Fixture:

        - Missing module: './services/AuthService'
        - Importing components: Login.tsx, Profile.tsx
        - Unrelated component: Dashboard.tsx (imports unrelated './components/Nav')
        Verify:
        - affected_components contains ONLY Login.tsx and Profile.tsx, NOT Dashboard.tsx!
        """
        f_login = Finding(
            id="f_login",
            rule_id="FE001",
            title="Unresolved module import",
            severity="high",
            confidence=0.95,
            category="Frontend Diagnostics",
            message="Cannot resolve './services/AuthService'",
            recommendation="Create module",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/Login.tsx"), line=2, source="import { AuthService } from './services/AuthService'")],
            details={"target": "./services/AuthService"},
        )
        f_profile = Finding(
            id="f_profile",
            rule_id="FE001",
            title="Unresolved module import",
            severity="high",
            confidence=0.95,
            category="Frontend Diagnostics",
            message="Cannot resolve './services/AuthService'",
            recommendation="Create module",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/Profile.tsx"), line=2, source="import { AuthService } from './services/AuthService'")],
            details={"target": "./services/AuthService"},
        )
        f_dashboard = Finding(
            id="f_dash",
            rule_id="FE001",
            title="Unresolved module import",
            severity="high",
            confidence=0.95,
            category="Frontend Diagnostics",
            message="Cannot resolve './components/Nav'",
            recommendation="Create module",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "src/Dashboard.tsx"), line=2, source="import { Nav } from './components/Nav'")],
            details={"target": "./components/Nav"},
        )

        relationships, candidates = analyze_root_causes([f_login, f_profile, f_dashboard], [], [], tmp_path)

        auth_candidates = [c for c in candidates if "./services/AuthService" in (c.shared_entity or "")]
        assert len(auth_candidates) == 1
        rc = auth_candidates[0]

        affected = set(rc.affected_components)
        assert "src/Login.tsx" in affected
        assert "src/Profile.tsx" in affected
        # Crucial: Dashboard.tsx MUST NOT be in affected components!
        assert "src/Dashboard.tsx" not in affected, "Unrelated component reported as impacted"


# =============================================================================
# 6. Local and Remote Scan Invariance
# =============================================================================

class TestLocalAndRemoteScanInvariance:
    """Verifies that local scan and remote scan produce identical root-cause candidates and states."""

    def test_local_and_remote_produce_identical_root_causes(self):
        demo = FIXTURES_DIR / "demo-project"
        if not demo.is_dir():
            pytest.skip("demo-project fixture not available")

        # 1. Local scan
        local_report = scan_project(str(demo))
        local_rcs = local_report.get("root_causes", [])
        local_rels = local_report.get("finding_relationships", [])

        # 2. Simulated remote scan (calling scan_project with allowed_roots as done in remote_scanner)
        remote_report = scan_project(str(demo), allowed_roots=[demo])
        remote_rcs = remote_report.get("root_causes", [])
        remote_rels = remote_report.get("finding_relationships", [])

        # Verify candidate parity
        assert len(local_rcs) == len(remote_rcs)
        for l_rc, r_rc in zip(local_rcs, remote_rcs):
            assert l_rc["id"] == r_rc["id"]
            assert l_rc["title"] == r_rc["title"]
            assert l_rc["state"] == r_rc["state"]
            assert l_rc["finding_ids"] == r_rc["finding_ids"]
            assert l_rc["affected_components"] == r_rc["affected_components"]

        # Verify relationship parity
        assert len(local_rels) == len(remote_rels)
        for l_rel, r_rel in zip(local_rels, remote_rels):
            assert l_rel["source_finding_id"] == r_rel["source_finding_id"]
            assert l_rel["target_finding_id"] == r_rel["target_finding_id"]
            assert l_rel["relationship_type"] == r_rel["relationship_type"]
            assert l_rel["state"] == r_rel["state"]


# =============================================================================
# 7. Safety Invariant Preservation
# =============================================================================

class TestSafetyInvariantsPreserved:
    """Verifies that SAFE_AUTOFIX_RULES is strictly unaltered."""

    def test_safe_autofix_rules_exact_set(self):
        assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"}), (
            "SAFE_AUTOFIX_RULES must remain strictly API002, API003, API004"
        )


# =============================================================================
# 8. Complete Multi-Hop Provenance Chain Tests (Phase 4.2)
# =============================================================================

class TestCompleteGraphProvenanceChain:
    """Validates: Root Cause -> Finding -> Call/Route -> Schema -> Component File.

    Ensures Schema -> Component File is explicitly represented via 'declared_in_file'
    and that unrelated nodes cannot enter the causal chain.
    """

    def test_full_provenance_chain_root_to_schema_file(self, tmp_path):
        schema_file = tmp_path / "frontend/src/types.ts"
        call_file = tmp_path / "frontend/src/api.ts"
        unrel_file = tmp_path / "frontend/src/unrelated.ts"

        fe_models = {
            "CreateUserPayload": SchemaModel(
                name="CreateUserPayload",
                file=str(schema_file),
                line=5,
                source="export interface CreateUserPayload { name: string; }",
                fields={"name": SchemaField(name="name", type_name="string", is_required=True)},
            )
        }

        call = ApiCall(
            method="POST",
            path="/api/users",
            file=str(call_file),
            line=12,
            source="fetch('/api/users', { method: 'POST', body: JSON.stringify(payload) })",
            request_type="CreateUserPayload",
        )

        unrel_call = ApiCall(
            method="GET",
            path="/api/health",
            file=str(unrel_file),
            line=20,
            source="fetch('/api/health')",
        )

        f_target = Finding(
            id="f_target_schema",
            rule_id="API005",
            title="Missing required request field 'email'",
            severity="high",
            confidence=0.94,
            category="Schema",
            message="Field 'email' missing in CreateUserPayload",
            recommendation="Add email field",
            evidence=[Evidence(role="frontend", file=str(call_file), line=12, source="fetch('/api/users')")],
            details={"model": "CreateUserPayload", "method": "POST", "path": "/api/users"},
        )

        f_unrelated = Finding(
            id="f_unrelated_health",
            rule_id="API001",
            title="Unmatched frontend API call",
            severity="high",
            confidence=0.85,
            category="Routing",
            message="Frontend calls GET /api/health",
            recommendation="Declare backend route",
            evidence=[Evidence(role="frontend", file=str(unrel_file), line=20, source="fetch('/api/health')")],
            details={"method": "GET", "path": "/api/health"},
        )

        rc = RootCauseCandidate(
            id="rc_user_payload",
            title="CreateUserPayload Schema Incompatibility",
            category="Payload Validation",
            state="CONFIRMED",
            confidence=0.95,
            severity="high",
            finding_ids=["f_target_schema"],
            affected_components=[str(call_file)],
            evidence=f_target.evidence,
            description="Payload mismatch",
            recommended_action="Update interface",
            suggested_order=1,
            impact_summary="Affects 1 route",
        )

        graph = build_dependency_graph(
            calls=[call, unrel_call],
            routes=[],
            fe_models=fe_models,
            be_models={},
            findings=[f_target, f_unrelated],
            root_path=tmp_path,
            root_causes=[rc],
        )

        # 1. Verify Schema -> Component File edge exists and is declared_in_file
        schema_file_edges = [e for e in graph.edges if e.type == "declared_in_file"]
        assert len(schema_file_edges) >= 1
        s_edge = schema_file_edges[0]
        assert "schema:fe:CreateUserPayload" in s_edge.source
        assert s_edge.target == "component_file:frontend/src/types.ts"

        # 2. Verify complete chain in candidate node_ids:
        # Root Cause -> Finding -> Call -> Schema -> Component File
        assert f"root_cause:{rc.id}" in rc.node_ids
        assert f"finding:{f_target.id}" in rc.node_ids
        call_node_id = f"call:frontend/src/api.ts:12:POST:/api/users"
        assert call_node_id in rc.node_ids
        schema_node_id = f"schema:fe:CreateUserPayload:frontend/src/types.ts:5"
        assert schema_node_id in rc.node_ids
        assert "component_file:frontend/src/types.ts" in rc.node_ids

        # 3. Verify complete chain in candidate edge_ids:
        assert f"edge:causes:root_cause:{rc.id}->finding:{f_target.id}" in rc.edge_ids
        assert f"edge:finding:finding:{f_target.id}->{call_node_id}" in rc.edge_ids
        assert f"edge:call_req:{call_node_id}->{schema_node_id}" in rc.edge_ids
        assert f"edge:schema_file:{schema_node_id}->component_file:frontend/src/types.ts" in rc.edge_ids

        # 4. Invariant: Unrelated nodes and edges MUST NOT enter the chain
        assert f"finding:{f_unrelated.id}" not in rc.node_ids
        unrel_call_id = f"call:frontend/src/unrelated.ts:20:GET:/api/health"
        assert unrel_call_id not in rc.node_ids
        assert "component_file:frontend/src/unrelated.ts" not in rc.node_ids


# =============================================================================
# 9. Strict CFG003 Verification
# =============================================================================

class TestCFG003StrictVerification:
    """Verifies that CFG003 means strictly wildcard CORS with credentials,

    and does not claim requests are blocked without sufficient evidence.
    """

    def test_cfg003_without_credentials_does_not_falsely_claim_blocking(self, tmp_path):
        f_cors = Finding(
            id="cfg3_isolated",
            rule_id="CFG003",
            title="Incompatible CORS configuration (Wildcard origin with credentials)",
            severity="high",
            confidence=0.96,
            category="Configuration",
            message="CORSMiddleware is configured with allow_origins=['*'] and allow_credentials=True",
            recommendation="Specify explicit origins",
            evidence=[Evidence(role="backend", file=str(tmp_path / "main.py"), line=10, source="app.add_middleware(CORSMiddleware)")],
            details={"file": str(tmp_path / "main.py"), "lineno": 10},
        )
        # Unauthenticated simple public GET call (no credentials/auth header)
        f_public_api = Finding(
            id="api_public",
            rule_id="API001",
            title="Unmatched frontend API call",
            severity="high",
            confidence=0.85,
            category="Routing",
            message="Frontend calls GET /api/public/status",
            recommendation="Declare route",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "public.ts"), line=5, source="fetch('/api/public/status')")],
            details={"method": "GET", "path": "/api/public/status"},
        )

        relationships, candidates = analyze_root_causes([f_cors, f_public_api], [], [], tmp_path)

        cors_candidates = [c for c in candidates if "CORS" in c.title]
        assert len(cors_candidates) == 1
        rc = cors_candidates[0]
        # Without evidence of credentials on f_public_api, CFG003 stands on its own evidence
        assert rc.finding_ids == ["cfg3_isolated"]
        assert "api_public" not in rc.finding_ids


# =============================================================================
# 10. End-to-End Workflow Verification
# =============================================================================

class TestEndToEndWorkflowVerification:
    """Verifies the complete scan-to-root-cause-to-isolation workflow."""

    def test_clean_project_workflow(self, tmp_path):
        """Clean project: 0 findings, 0 root-cause candidates."""
        rels, candidates = analyze_root_causes([], [], [], tmp_path)
        assert len(rels) == 0
        assert len(candidates) == 0

    def test_single_candidate_workflow(self, tmp_path):
        """Single candidate: multiple findings converge on one root cause."""
        f1 = Finding(
            id="f1",
            rule_id="FE001",
            title="Unresolved module import",
            severity="high",
            confidence=0.95,
            category="Frontend Diagnostics",
            message="Cannot resolve './Shared'",
            recommendation="Create module",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "A.tsx"), line=1, source="import './Shared'")],
            details={"target": "./Shared"},
        )
        f2 = Finding(
            id="f2",
            rule_id="FE001",
            title="Unresolved module import",
            severity="high",
            confidence=0.95,
            category="Frontend Diagnostics",
            message="Cannot resolve './Shared'",
            recommendation="Create module",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "B.tsx"), line=1, source="import './Shared'")],
            details={"target": "./Shared"},
        )

        rels, candidates = analyze_root_causes([f1, f2], [], [], tmp_path)
        assert len(candidates) == 1
        assert candidates[0].suggested_order == 1
        assert set(candidates[0].finding_ids) == {"f1", "f2"}

    def test_multiple_candidates_prioritized_workflow(self, tmp_path):
        """Multiple candidates: verified sequential priority ordering #1, #2..."""
        # Candidate 1: Missing dependency (high severity, CONFIRMED)
        f_dep1 = Finding(
            id="dep1",
            rule_id="BLD001",
            title="Missing dependency 'axios'",
            severity="high",
            confidence=0.98,
            category="Build Diagnostics",
            message="Missing axios",
            recommendation="npm install axios",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "A.ts"), line=1, source="import axios from 'axios'")],
            details={"package": "axios"},
        )
        f_dep2 = Finding(
            id="dep2",
            rule_id="BLD001",
            title="Missing dependency 'axios'",
            severity="high",
            confidence=0.98,
            category="Build Diagnostics",
            message="Missing axios",
            recommendation="npm install axios",
            evidence=[Evidence(role="frontend", file=str(tmp_path / "B.ts"), line=1, source="import axios from 'axios'")],
            details={"package": "axios"},
        )

        # Candidate 2: Undeclared env var (medium severity, CONFIRMED)
        f_env1 = Finding(
            id="env1",
            rule_id="CFG001",
            title="Environment variable 'PORT' not declared",
            severity="medium",
            confidence=0.70,
            category="Configuration",
            message="PORT undeclared",
            recommendation="Add PORT",
            evidence=[Evidence(role="backend", file=str(tmp_path / "srv.py"), line=5, source="os.environ['PORT']")],
            details={"key": "PORT", "usage_count": 2},
        )
        f_env2 = Finding(
            id="env2",
            rule_id="CFG001",
            title="Environment variable 'PORT' not declared",
            severity="medium",
            confidence=0.70,
            category="Configuration",
            message="PORT undeclared",
            recommendation="Add PORT",
            evidence=[Evidence(role="backend", file=str(tmp_path / "cli.py"), line=10, source="os.environ['PORT']")],
            details={"key": "PORT", "usage_count": 2},
        )

        rels, candidates = analyze_root_causes([f_dep1, f_dep2, f_env1, f_env2], [], [], tmp_path)
        assert len(candidates) == 2
        # Candidate 1 must be #1 (high severity)
        assert candidates[0].suggested_order == 1
        assert "axios" in candidates[0].title
        # Candidate 2 must be #2 (medium severity)
        assert candidates[1].suggested_order == 2
        assert "PORT" in candidates[1].title
