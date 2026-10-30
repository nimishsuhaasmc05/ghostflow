from pathlib import Path
from ghostflow.models import ApiCall, ApiRoute, Evidence, Finding, SchemaField, SchemaModel
from ghostflow.analyzer import analyze, scan_project
from ghostflow.graph import build_dependency_graph


def test_graph_construction_node_types():
    fe_model = SchemaModel(
        name="UserIn",
        file="frontend/types.ts",
        line=2,
        source="interface UserIn { name: string; }",
        fields={"name": SchemaField(name="name", type_name="string", is_required=True, line=3, source="name: string;")}
    )
    be_model = SchemaModel(
        name="UserOut",
        file="backend/models.py",
        line=5,
        source="class UserOut(BaseModel):",
        fields={"id": SchemaField(name="id", type_name="int", is_required=True, line=6, source="id: int")}
    )
    call = ApiCall(
        method="POST",
        path="/api/users",
        file="frontend/api.ts",
        line=10,
        source="fetch('/api/users')",
        request_type="UserIn",
        response_type="UserOut",
        request_schema=fe_model,
        response_schema=be_model,
    )
    route = ApiRoute(
        method="POST",
        path="/api/users",
        file="backend/main.py",
        line=12,
        source="@app.post('/api/users')",
        request_model="UserIn",
        response_model="UserOut",
        request_schema=fe_model,
        response_schema=be_model,
    )
    findings = analyze([call], [route])
    graph = build_dependency_graph([call], [route], {"UserIn": fe_model}, {"UserOut": be_model}, findings)

    node_types = {n.type for n in graph.nodes}
    assert "frontend_call" in node_types
    assert "backend_route" in node_types
    assert "schema_model" in node_types

    call_node = next(n for n in graph.nodes if n.type == "frontend_call")
    assert call_node.label == "POST /api/users"
    assert call_node.line == 10
    assert call_node.role == "frontend"

    route_node = next(n for n in graph.nodes if n.type == "backend_route")
    assert route_node.label == "POST /api/users"
    assert route_node.line == 12
    assert route_node.role == "backend"


def test_graph_edge_relationships():
    child_model = SchemaModel(
        name="ProfileData",
        file="backend/models.py",
        line=1,
        source="class ProfileData(BaseModel):",
        fields={"bio": SchemaField(name="bio", type_name="str", is_required=True, line=2, source="bio: str")}
    )
    parent_model = SchemaModel(
        name="UserCreate",
        file="backend/models.py",
        line=5,
        source="class UserCreate(BaseModel):",
        fields={"profile": SchemaField(name="profile", type_name="ProfileData", nested_model="ProfileData", is_required=True, line=6, source="profile: ProfileData")}
    )
    call = ApiCall(
        method="POST",
        path="/api/profiles",
        file="frontend/api.ts",
        line=4,
        source="fetch('/api/profiles')",
    )
    route = ApiRoute(
        method="POST",
        path="/api/profiles",
        file="backend/main.py",
        line=8,
        source="@app.post('/api/profiles')",
        request_model="UserCreate",
        request_schema=parent_model,
    )

    graph = build_dependency_graph(
        [call],
        [route],
        fe_models={},
        be_models={"ProfileData": child_model, "UserCreate": parent_model},
        findings=[],
    )

    edge_types = {e.type for e in graph.edges}
    assert "calls_route" in edge_types
    assert "uses_request_schema" in edge_types
    assert "references_model" in edge_types

    # Verify calls_route edge connects call to route
    call_route_edge = next(e for e in graph.edges if e.type == "calls_route")
    assert "call:" in call_route_edge.source
    assert "route:" in call_route_edge.target
    assert not call_route_edge.is_mismatch

    # Verify references_model edge connects parent schema to child schema
    ref_edge = next(e for e in graph.edges if e.type == "references_model")
    assert "UserCreate" in ref_edge.source
    assert "ProfileData" in ref_edge.target


def test_findings_link_to_correct_source_nodes():
    call = ApiCall(
        method="POST",
        path="/api/missing",
        file="frontend/api.ts",
        line=8,
        source="fetch('/api/missing', { method: 'POST' })"
    )
    findings = analyze([call], [])
    assert len(findings) == 1
    assert findings[0].rule_id == "API001"

    graph = build_dependency_graph([call], [], {}, {}, findings)
    assert any(n.type == "finding" for n in graph.nodes)
    f_node = next(n for n in graph.nodes if n.type == "finding")
    assert f_node.id == f"finding:{findings[0].id}"

    # Finding node_ids must include the finding node and the target call node
    assert f_node.id in findings[0].node_ids
    assert any("call:" in nid for nid in findings[0].node_ids)
    assert len(findings[0].edge_ids) >= 1

    # Edge from finding to call must be typed as flags_issue
    finding_edge = next(e for e in graph.edges if e.type == "flags_issue")
    assert finding_edge.source == f_node.id
    assert "call:" in finding_edge.target
    assert finding_edge.is_mismatch


def test_unsupported_or_ambiguous_relationships_not_confirmed():
    # Frontend call to an unmapped path must NOT have a calls_route edge to any route
    call = ApiCall(
        method="GET",
        path="/api/unsupported",
        file="frontend/api.ts",
        line=5,
        source="fetch('/api/unsupported')"
    )
    other_route = ApiRoute(
        method="GET",
        path="/api/different",
        file="backend/main.py",
        line=10,
        source="@app.get('/api/different')"
    )
    findings = analyze([call], [other_route])
    graph = build_dependency_graph([call], [other_route], {}, {}, findings)

    # No calls_route edge must exist between /api/unsupported and /api/different
    assert not any(e.type == "calls_route" for e in graph.edges)
    # No schema edges should be fabricated
    assert not any(e.type in {"uses_request_schema", "uses_response_schema"} for e in graph.edges)


def test_clean_contract_graph():
    fe_model = SchemaModel(
        name="HealthOut",
        file="frontend/api.ts",
        line=1,
        source="interface HealthOut { status: string; }",
        fields={"status": SchemaField(name="status", type_name="string", is_required=True, line=2, source="status: string;")}
    )
    be_model = SchemaModel(
        name="HealthOut",
        file="backend/main.py",
        line=1,
        source="class HealthOut(BaseModel):",
        fields={"status": SchemaField(name="status", type_name="str", is_required=True, line=2, source="status: str")}
    )
    call = ApiCall(
        method="GET",
        path="/api/health",
        file="frontend/api.ts",
        line=5,
        source="fetch('/api/health')",
        response_type="HealthOut",
        response_schema=fe_model,
    )
    route = ApiRoute(
        method="GET",
        path="/api/health",
        file="backend/main.py",
        line=5,
        source="@app.get('/api/health', response_model=HealthOut)",
        response_model="HealthOut",
        response_schema=be_model,
    )
    findings = analyze([call], [route])
    assert len(findings) == 0, "Valid contract must produce 0 findings"

    graph = build_dependency_graph([call], [route], {"HealthOut": fe_model}, {"HealthOut": be_model}, findings)
    # Zero finding nodes
    assert not any(n.type == "finding" for n in graph.nodes)
    # Zero mismatch edges
    assert not any(e.is_mismatch for e in graph.edges)
    # Verified calls_route edge exists
    assert any(e.type == "calls_route" for e in graph.edges)


def test_demo_project_scan_graph():
    root = Path("./fixtures/demo-project").resolve()
    report = scan_project(str(root))
    assert "graph" in report
    graph = report["graph"]
    assert len(graph["nodes"]) > 0
    assert len(graph["edges"]) > 0

    # Every finding in demo project has non-empty node_ids and edge_ids
    for finding in report["findings"]:
        assert len(finding["node_ids"]) >= 1, f"Finding {finding['id']} must have associated node_ids"


# ---------------------------------------------------------------------------
# Graph Edge Precision and Diagnostic Node Correctness Tests
# ---------------------------------------------------------------------------

def test_finding_connects_to_correct_call_node_when_location_matches():
    call1 = ApiCall(method="GET", path="/api/users", file="frontend/api.ts", line=10, source="fetch('/api/users')")
    call2 = ApiCall(method="POST", path="/api/items", file="frontend/api.ts", line=25, source="fetch('/api/items')")
    finding = Finding(
        id="f_call2",
        rule_id="API001",
        title="No matching backend route",
        severity="high",
        confidence=0.86,
        message="No route",
        recommendation="Add route",
        evidence=[Evidence(role="frontend", file="frontend/api.ts", line=25, source="fetch('/api/items')")],
        details={"frontend_method": "POST", "path": "/api/items"},
    )
    graph = build_dependency_graph([call1, call2], [], {}, {}, [finding])

    # Finding must connect ONLY to call2 (line 25), not call1 (line 10)
    flags_edges = [e for e in graph.edges if e.type == "flags_issue"]
    assert len(flags_edges) == 1
    assert "call:frontend/api.ts:25:POST:/api/items" in flags_edges[0].target
    assert "call:frontend/api.ts:10:GET:/api/users" not in flags_edges[0].target


def test_finding_does_not_connect_to_unrelated_call_in_same_file():
    # Call is on line 30; import finding is on line 2 of the same file
    call = ApiCall(method="GET", path="/api/users", file="frontend/src/App.tsx", line=30, source="fetch('/api/users')")
    fe001 = Finding(
        id="fe001_precision",
        rule_id="FE001",
        title="Unresolved relative import './missing'",
        severity="high",
        confidence=0.85,
        message="Cannot resolve ./missing",
        recommendation="Fix import",
        evidence=[Evidence(role="frontend", file="frontend/src/App.tsx", line=2, source="import { Missing } from './missing'")],
        details={"import_spec": "./missing", "issue_type": "missing_module"},
    )
    graph = build_dependency_graph([call], [], {}, {}, [fe001])

    # No flags_issue edge should connect fe001 to the unrelated call on line 30
    flags_edges = [e for e in graph.edges if e.type == "flags_issue"]
    assert len(flags_edges) == 0

    # The finding node itself exists and is scoped to the file
    f_node = next(n for n in graph.nodes if n.type == "finding")
    assert f_node.file == "frontend/src/App.tsx"
    assert f_node.line == 2
    assert fe001.node_ids == [f"finding:{fe001.id}"]
    assert fe001.edge_ids == []


def test_file_level_finding_represented_without_incorrect_call_edge():
    # CFG001 finding on line 5 of a file that also contains a route on line 50
    route = ApiRoute(method="GET", path="/api/health", file="backend/main.py", line=50, source="@app.get('/api/health')")
    cfg001 = Finding(
        id="cfg001_precision",
        rule_id="CFG001",
        title="Environment variable declaration drift",
        severity="medium",
        confidence=0.90,
        message="DATABASE_URL not in .env.example",
        recommendation="Add to .env.example",
        evidence=[Evidence(role="backend", file="backend/main.py", line=5, source="os.getenv('DATABASE_URL')")],
        details={"key": "DATABASE_URL"},
    )
    graph = build_dependency_graph([], [route], {}, {}, [cfg001])

    # No flags_issue edge should connect the env finding to the route
    flags_edges = [e for e in graph.edges if e.type == "flags_issue"]
    assert len(flags_edges) == 0

    # Route node must NOT be flagged as mismatch
    route_node = next(n for n in graph.nodes if n.type == "backend_route")
    assert not any(e.target == route_node.id for e in graph.edges if e.type == "flags_issue")

    # Diagnostic finding node is preserved
    f_node = next(n for n in graph.nodes if n.type == "finding")
    assert f_node.file == "backend/main.py"
    assert f_node.line == 5


def test_all_diagnostic_categories_appear_correctly_in_graph():
    findings = [
        Finding(
            id="f_api",
            rule_id="API001",
            title="Missing route",
            severity="high",
            confidence=0.86,
            message="No route",
            recommendation="Add route",
            evidence=[Evidence(role="frontend", file="frontend/api.ts", line=10, source="fetch('/api/missing')")],
            details={"frontend_method": "GET", "path": "/api/missing"},
        ),
        Finding(
            id="f_cfg1",
            rule_id="CFG001",
            title="Env drift",
            severity="medium",
            confidence=0.90,
            message="Undeclared env var",
            recommendation="Add to .env.example",
            evidence=[Evidence(role="frontend", file="frontend/config.ts", line=3, source="process.env.VITE_VAR")],
            details={"key": "VITE_VAR"},
        ),
        Finding(
            id="f_cfg2",
            rule_id="CFG002",
            title="Hardcoded localhost",
            severity="high",
            confidence=0.95,
            message="Localhost url",
            recommendation="Use env var",
            evidence=[Evidence(role="frontend", file="frontend/api.ts", line=1, source="http://localhost:8000")],
        ),
        Finding(
            id="f_fe",
            rule_id="FE001",
            title="Unresolved import",
            severity="high",
            confidence=0.85,
            message="Missing module",
            recommendation="Fix import",
            evidence=[Evidence(role="frontend", file="frontend/utils.ts", line=1, source="import './x'")],
        ),
        Finding(
            id="f_be",
            rule_id="BE001",
            title="Unresolved backend import",
            severity="high",
            confidence=0.85,
            message="Missing module",
            recommendation="Fix import",
            evidence=[Evidence(role="backend", file="backend/service.py", line=2, source="from .x import y")],
        ),
        Finding(
            id="f_int",
            rule_id="INT001",
            title="Prefix drift",
            severity="high",
            confidence=0.90,
            message="Prefix mismatch",
            recommendation="Align prefix",
            evidence=[
                Evidence(role="frontend", file="frontend/api.ts", line=20, source="fetch('/api/items')"),
                Evidence(role="backend", file="backend/main.py", line=15, source="@app.get('/items')"),
            ],
            details={"prefix": "/api", "frontend_path": "/api/items", "backend_path": "/items"},
        ),
    ]

    graph = build_dependency_graph([], [], {}, {}, findings)
    finding_nodes = [n for n in graph.nodes if n.type == "finding"]
    assert len(finding_nodes) == len(findings)

    # Every diagnostic category is represented in finding nodes
    rule_ids = {n.metadata.get("rule_id") for n in finding_nodes}
    assert {"API001", "CFG001", "CFG002", "FE001", "BE001", "INT001"}.issubset(rule_ids)


def test_int001_connects_to_call_and_route_with_reliable_evidence():
    call = ApiCall(method="GET", path="/api/items", file="frontend/api.ts", line=20, source="fetch('/api/items')")
    route = ApiRoute(method="GET", path="/items", file="backend/main.py", line=15, source="@app.get('/items')")
    int001 = Finding(
        id="int001_link",
        rule_id="INT001",
        title="API base path prefix drift",
        severity="high",
        confidence=0.90,
        message="Prefix drift",
        recommendation="Align prefix",
        evidence=[
            Evidence(role="frontend", file="frontend/api.ts", line=20, source="fetch('/api/items')"),
            Evidence(role="backend", file="backend/main.py", line=15, source="@app.get('/items')"),
        ],
        details={
            "prefix": "/api",
            "direction": "frontend_has_prefix",
            "frontend_method": "GET",
            "frontend_path": "/api/items",
            "backend_path": "/items",
        },
    )

    graph = build_dependency_graph([call], [route], {}, {}, [int001])

    # Finding node must have flags_issue edges to BOTH call and route
    flags_edges = [e for e in graph.edges if e.type == "flags_issue"]
    assert len(flags_edges) == 2
    targets = {e.target for e in flags_edges}
    assert any("call:" in t for t in targets)
    assert any("route:" in t for t in targets)

    # calls_route edge between call and route should exist with prefix drift label
    calls_route_edges = [e for e in graph.edges if e.type == "calls_route"]
    assert len(calls_route_edges) == 1
    assert calls_route_edges[0].is_mismatch
    assert "prefix drift" in calls_route_edges[0].label


def test_multiple_findings_do_not_create_duplicate_nodes_or_edges():
    call = ApiCall(method="POST", path="/api/users", file="frontend/api.ts", line=10, source="fetch('/api/users')")
    f1 = Finding(
        id="f1",
        rule_id="API001",
        title="Missing route",
        severity="high",
        confidence=0.86,
        message="Missing",
        recommendation="Fix",
        evidence=[Evidence(role="frontend", file="frontend/api.ts", line=10, source="fetch('/api/users')")],
    )
    f2 = Finding(
        id="f2",
        rule_id="API005",
        title="Missing field",
        severity="high",
        confidence=0.90,
        message="Field missing",
        recommendation="Fix",
        evidence=[Evidence(role="frontend", file="frontend/api.ts", line=10, source="fetch('/api/users')")],
    )

    graph = build_dependency_graph([call], [], {}, {}, [f1, f2])

    # Node IDs and edge IDs must be completely unique
    node_ids = [n.id for n in graph.nodes]
    edge_ids = [e.id for e in graph.edges]
    assert len(node_ids) == len(set(node_ids))
    assert len(edge_ids) == len(set(edge_ids))
