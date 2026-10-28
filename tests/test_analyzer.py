from ghostflow.models import ApiCall, ApiRoute
from ghostflow.analyzer import analyze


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
