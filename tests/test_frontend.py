from pathlib import Path
from ghostflow.frontend import extract_frontend_calls, extract_frontend_models
from ghostflow.analyzer import analyze
from ghostflow.backend import extract_backend_routes


def test_extracts_fetch_method_and_template_path(tmp_path: Path):
    """Preserve baseline test for direct fetch calls with template path."""
    source = tmp_path / 'api.ts'
    source.write_text("fetch(`/api/users/${userId}`, { method: 'GET' });\nfetch('/api/items', { method: 'POST' });", encoding='utf-8')
    calls = extract_frontend_calls(tmp_path)
    assert [(c.method, c.path) for c in calls] == [('GET', '/api/users/{userId}'), ('POST', '/api/items')]
    assert calls[0].line == 1


def test_extracts_api_client_methods(tmp_path: Path):
    """Detect apiClient.get, client.post, put, delete, and patch method invocations."""
    source = tmp_path / 'client_calls.ts'
    source.write_text("""
import { apiClient } from './api';
import client from './client';

export async function runCalls() {
  await apiClient.get('/api/users');
  await client.post('/api/users', { name: 'Alice' });
  await client.put('/api/users/123', { name: 'Bob' });
  await client.delete('/api/users/123');
  await apiClient.patch('/api/users/123', { active: true });
}
""", encoding='utf-8')
    calls = extract_frontend_calls(tmp_path)
    extracted = [(c.method, c.path) for c in calls]
    assert ('GET', '/api/users') in extracted
    assert ('POST', '/api/users') in extracted
    assert ('PUT', '/api/users/123') in extracted
    assert ('DELETE', '/api/users/123') in extracted
    assert ('PATCH', '/api/users/123') in extracted
    assert all(not c.is_dynamic for c in calls)


def test_extracts_imported_api_wrapper_functions(tmp_path: Path):
    """Detect calls to imported wrapper functions from api/client/service modules."""
    source = tmp_path / 'wrapper_test.ts'
    source.write_text("""
import { customApiCall } from './services/api';
import { request } from './utils/requestClient';

export async function fetchReports() {
  await customApiCall('/api/reports', { method: 'POST' });
  await request('/api/health');
  await apiRequest('/api/metrics');
}
""", encoding='utf-8')
    calls = extract_frontend_calls(tmp_path)
    extracted = [(c.method, c.path) for c in calls]
    assert ('POST', '/api/reports') in extracted
    assert ('GET', '/api/health') in extracted
    assert ('GET', '/api/metrics') in extracted


def test_extracts_config_object_calls(tmp_path: Path):
    """Detect wrapper calls passing axios-style config objects ({ url, method, data })."""
    source = tmp_path / 'config_calls.ts'
    source.write_text("""
export async function submitOrder(orderData: any) {
  return client({
    url: '/api/orders',
    method: 'POST',
    data: orderData
  });
}

export async function checkSettings() {
  return apiRequest({
    url: '/api/settings',
    method: 'GET'
  });
}
""", encoding='utf-8')
    calls = extract_frontend_calls(tmp_path)
    extracted = [(c.method, c.path) for c in calls]
    assert ('POST', '/api/orders') in extracted
    assert ('GET', '/api/settings') in extracted


def test_extracts_constants_and_concatenations(tmp_path: Path):
    """Resolve URL constants, string concatenation (+), and template strings with base URLs."""
    source = tmp_path / 'constants_urls.ts'
    source.write_text("""
const BASE_URL = '/api/v1';
const USERS_PATH = BASE_URL + '/users';
const API_ORIGIN = 'http://localhost:8000/api';

export async function testConstants(userId: string, itemId: string) {
  // Constant variable
  await apiClient.get(USERS_PATH);
  // Template string with constant
  await apiClient.get(`${BASE_URL}/users/${userId}`);
  // Template string with origin URL prefix
  await apiClient.get(`${API_ORIGIN}/products/${itemId}`);
  // String concatenation with parameter identifier
  await client.get(BASE_URL + '/orders/' + itemId);
}
""", encoding='utf-8')
    calls = extract_frontend_calls(tmp_path)
    extracted = [(c.method, c.path, c.raw_path_params) for c in calls]
    assert ('GET', '/api/v1/users', []) in extracted
    assert ('GET', '/api/v1/users/{userId}', ['userId']) in extracted
    assert ('GET', '/api/products/{itemId}', ['itemId']) in extracted
    assert ('GET', '/api/v1/orders/{itemId}', ['itemId']) in extracted


def test_extracts_react_service_module_pattern(tmp_path: Path):
    """Recognize React service-module objects with methods, param types, and request schemas."""
    source = tmp_path / 'userService.ts'
    source.write_text("""
export interface UserCreate {
  username: string;
  email: string;
}

export interface UserUpdate {
  email?: string;
}

export interface UserResponse {
  id: string;
  username: string;
  email: string;
}

export const userService = {
  getUsers: () => apiClient.get<UserResponse[]>('/api/users'),
  getUser: (userId: string) => apiClient.get<UserResponse>(`/api/users/${userId}`),
  createUser: (data: UserCreate) => apiClient.post<UserResponse>('/api/users', data),
  async updateUser(userId: string, data: UserUpdate): Promise<UserResponse> {
    return apiClient.put(`/api/users/${userId}`, data);
  },
  deleteUser: (userId: string) => apiClient.delete(`/api/users/${userId}`)
};
""", encoding='utf-8')
    models = extract_frontend_models(tmp_path)
    assert 'UserCreate' in models
    assert 'UserResponse' in models

    calls = extract_frontend_calls(tmp_path, models)
    assert len(calls) == 5

    create_call = next(c for c in calls if c.method == 'POST' and c.path == '/api/users')
    assert create_call.request_type == 'UserCreate'
    assert create_call.request_schema is not None
    assert 'username' in create_call.request_schema.fields

    get_call = next(c for c in calls if c.path == '/api/users/{userId}' and c.method == 'GET')
    assert get_call.raw_path_params == ['userId']
    assert get_call.path_param_types.get('userId') == 'string'

    update_call = next(c for c in calls if c.method == 'PUT')
    assert update_call.request_type == 'UserUpdate'
    assert update_call.path == '/api/users/{userId}'
    assert update_call.path_param_types.get('userId') == 'string'


def test_negative_cases_ignored(tmp_path: Path):
    """Unrelated .get() and .post() calls on Map, URLSearchParams, FormData, Headers, Cache, Store must NOT be detected."""
    source = tmp_path / 'negative.ts'
    source.write_text("""
const userMap = new Map<string, string>();
userMap.get('/api/users');

const queryParams = new URLSearchParams(window.location.search);
queryParams.get('token');
queryParams.get('/api/search');

const formData = new FormData();
formData.get('avatar');
formData.get('/api/upload');

const headers = new Headers();
headers.get('Authorization');
headers.get('/api/header');

const cache = new Cache();
cache.get('/api/cached');

const itemStore = {
  get(key: string) { return key; }
};
itemStore.get('/api/store');

const dummy = { get: (x: string) => x };
dummy.get('/api/something');
""", encoding='utf-8')
    calls = extract_frontend_calls(tmp_path)
    assert len(calls) == 0, f"Expected 0 calls from negative cases, but got: {calls}"


def test_unresolved_dynamic_url_is_marked_dynamic(tmp_path: Path):
    """When a URL expression cannot be statically resolved, record dynamic limitation without inventing routes."""
    source = tmp_path / 'dynamic_urls.ts'
    source.write_text("""
function computeEndpoint(): string {
  return '/api/' + Math.random();
}

export async function makeDynamicCalls() {
  await client.get(computeEndpoint());
  await fetch(window.location.pathname);
  await apiClient.post(getPathFromState());
}
""", encoding='utf-8')
    calls = extract_frontend_calls(tmp_path)
    assert len(calls) == 3
    for c in calls:
        assert c.is_dynamic is True
        assert c.path == "<unresolved>"
        assert c.line > 0


def test_end_to_end_analyzer_with_service_module_and_routes(tmp_path: Path):
    """End-to-end integration: scanner recognizes service-module calls and matches backend routes without false API001."""
    fe_dir = tmp_path / 'frontend' / 'src'
    be_dir = tmp_path / 'backend'
    fe_dir.mkdir(parents=True)
    be_dir.mkdir(parents=True)

    (fe_dir / 'api.ts').write_text("""
import { apiClient } from './client';

export const userService = {
  getUsers: () => apiClient.get('/api/users'),
  createUser: (data: any) => apiClient.post('/api/users', data),
  // Intentional missing route
  getAuditLog: () => apiClient.get('/api/audit-logs'),
};
""", encoding='utf-8')

    (be_dir / 'main.py').write_text("""
from fastapi import FastAPI
app = FastAPI()

@app.get("/api/users")
def get_users():
    return []

@app.post("/api/users")
def create_user():
    return {"status": "ok"}
""", encoding='utf-8')

    calls = extract_frontend_calls(fe_dir)
    routes = extract_backend_routes(be_dir)
    findings = analyze(calls, routes)

    assert len(calls) == 3
    assert len(routes) == 2

    # Exactly 1 finding for missing route /api/audit-logs (API001)
    api001_findings = [f for f in findings if f.rule_id == 'API001']
    assert len(api001_findings) == 1
    assert api001_findings[0].details['path'] == '/api/audit-logs'

    # The two valid routes should match cleanly with no false API001
    matched_paths = {f.details.get('path') for f in findings if f.details}
    assert '/api/users' not in matched_paths
