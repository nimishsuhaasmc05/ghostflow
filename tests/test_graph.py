from pathlib import Path
from ghostflow.models import ApiCall, ApiRoute, SchemaField, SchemaModel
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
