from pathlib import Path
from ghostflow.models import ApiCall, ApiRoute
from ghostflow.analyzer import analyze, scan_project


def test_flags_missing_route_and_parameter_name_mismatch():
    calls = [
        ApiCall(method='GET', path='/api/users/{userId}', file='frontend/src/api.ts', line=2, source='fetch(`/api/users/${userId}`)'),
        ApiCall(method='POST', path='/api/invoices', file='frontend/src/api.ts', line=6, source="fetch('/api/invoices', { method: 'POST' })"),
    ]
    routes = [ApiRoute(method='GET', path='/api/users/{}', file='backend/main.py', line=8, source="@app.get('/api/users/{user_id}')", path_params=['user_id'])]
    findings = analyze(calls, routes)
    assert {f.rule_id for f in findings} == {'API001', 'API003'}
    mismatch = next(f for f in findings if f.rule_id == 'API003')
    assert len(mismatch.evidence) == 2
    assert mismatch.evidence[1].line == 8


def test_dynamic_template_regression_no_false_api001():
    """Regression test: Unresolved dynamic templates must not produce false API001,

    while genuine static missing routes must still trigger API001.
    """
    calls = [
        # 1. Unresolved dynamic call (e.g. from fetch(url) where url is dynamic)
        ApiCall(method='GET', path='<unresolved>', file='frontend/request.ts', line=5, source='fetch(url)', is_dynamic=True),
        # 2. Dynamic template containing unresolved ${...} in path
        ApiCall(method='GET', path='/${config.BASE}{path}', file='frontend/request.ts', line=12, source='fetch(`/${config.BASE}${path}`)', is_dynamic=True),
        # 3. Clean static call that matches backend route
        ApiCall(method='GET', path='/api/v1/users', file='frontend/users.ts', line=20, source="api.get('/api/v1/users')", is_dynamic=False),
        # 4. Static call with path param name mismatch (should trigger API003, not API001)
        ApiCall(method='GET', path='/api/v1/users/{userId}', file='frontend/users.ts', line=30, source="fetch(`/api/v1/users/${userId}`)", raw_path_params=['userId'], is_dynamic=False),
        # 5. Genuine missing route (should trigger API001)
        ApiCall(method='POST', path='/api/v1/missing-route', file='frontend/users.ts', line=40, source="api.post('/api/v1/missing-route')", is_dynamic=False),
    ]

    routes = [
        ApiRoute(method='GET', path='/api/v1/users', file='backend/main.py', line=10, source="@app.get('/api/v1/users')"),
        ApiRoute(method='GET', path='/api/v1/users/{}', file='backend/main.py', line=15, source="@app.get('/api/v1/users/{user_id}')", path_params=['user_id']),
    ]

    findings = analyze(calls, routes)
    rule_ids = [f.rule_id for f in findings]

    # Exactly 2 findings: 1 API001 for genuine missing route, 1 API003 for parameter mismatch
    assert 'API001' in rule_ids, "Genuine missing route must still produce API001"
    assert 'API003' in rule_ids, "Param mismatch must still produce API003"

    api001_findings = [f for f in findings if f.rule_id == 'API001']
    assert len(api001_findings) == 1, f"Expected exactly 1 API001 finding, got: {api001_findings}"
    assert api001_findings[0].details.get('path') == '/api/v1/missing-route'

    # Neither the <unresolved> call nor the /${config.BASE}{path} call must generate findings
    flagged_paths = {f.details.get('path') for f in findings if f.details}
    assert '<unresolved>' not in flagged_paths
    assert '/${config.BASE}{path}' not in flagged_paths
    assert '/api/v1/users' not in flagged_paths


def test_e2e_scan_project_dynamic_template_fixtures(tmp_path: Path):
    """End-to-end regression test: Project with reusable wrapper, dynamic template expressions,

    and static calls scanned via scan_project.
    """
    fe_dir = tmp_path / 'frontend' / 'src'
    be_dir = tmp_path / 'backend'
    fe_dir.mkdir(parents=True)
    be_dir.mkdir(parents=True)

    # 1. Frontend request wrapper and service
    (fe_dir / 'request.ts').write_text("""
import { config } from './config';

export async function request(options: { method?: string; url: string; data?: any }) {
    const finalUrl = `${config.BASE}${options.url}`;
    return fetch(finalUrl, {
        method: options.method || 'GET',
        body: options.data ? JSON.stringify(options.data) : undefined,
    });
}
""", encoding='utf-8')

    (fe_dir / 'services.ts').write_text("""
import { request } from './request';

const API_URL = "http://localhost:8000/api";

function buildDynamicUrl(): string {
    return '/api/dynamic/' + Math.random();
}

export async function getItems() {
    return request({ method: 'GET', url: '/api/items' });
}

export async function getUser(userId: string) {
    return fetch(`${API_URL}/users/${userId}`, { method: 'GET' });
}

export async function dynamicFetchCall() {
    const url = buildDynamicUrl();
    return fetch(url);
}

export async function deleteMissingResource() {
    return request({ method: 'DELETE', url: '/api/missing-resource' });
}
""", encoding='utf-8')

    # 2. Backend routes
    (be_dir / 'main.py').write_text("""
from fastapi import FastAPI

app = FastAPI()

@app.get("/api/items")
def list_items():
    return [{"id": 1, "name": "Item 1"}]

@app.get("/api/users/{user_id}")
def get_user(user_id: str):
    return {"id": user_id}
""", encoding='utf-8')

    result = scan_project(str(tmp_path))

    # Calls extracted must include both static and dynamic calls (dynamic calls preserved)
    calls_count = result.get('frontend_calls', 0)
    routes_count = result.get('backend_routes', 0)
    assert calls_count >= 4, f"Expected at least 4 frontend calls, got {calls_count}"
    assert routes_count == 2, f"Expected 2 backend routes, got {routes_count}"

    findings = result.get('findings', [])
    rule_counts = {}
    for f in findings:
        rid = f.get('rule_id')
        rule_counts[rid] = rule_counts.get(rid, 0) + 1

    # Exactly 1 API001 for /api/missing-resource
    assert rule_counts.get('API001') == 1, f"Expected exactly 1 API001 finding, got findings: {findings}"
    missing_finding = next(f for f in findings if f.get('rule_id') == 'API001')
    assert missing_finding.get('details', {}).get('path') == '/api/missing-resource'

    # Exactly 1 API003 for userId vs user_id mismatch
    assert rule_counts.get('API003') == 1, f"Expected exactly 1 API003 finding, got findings: {findings}"

    # Verify no false positive API001 findings on dynamic templates or clean items endpoint
    details_paths = [
        f.get('details', {}).get('path')
        for f in findings
        if f.get('details') and f.get('details', {}).get('path') is not None
    ]
    assert '/api/items' not in details_paths
    assert '<unresolved>' not in details_paths
    for dp in details_paths:
        assert '${' not in dp
