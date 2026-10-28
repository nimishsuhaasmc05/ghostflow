# Evaluation Suite: SaaS Analytics & Organization Management Platform

This fixture is a realistic, isolated full-stack benchmark project designed to evaluate GhostFlow's static API contract analysis accuracy across all rules API001–API010.

## Benchmark Contract Matrix

| # | Type | Scenario | Frontend API Call | Backend Route | Expected Finding |
|---|------|----------|-------------------|---------------|------------------|
| 1 | Clean | Organization Info | `GET /api/v1/orgs/{org_id}` | `@router.get("/orgs/{org_id}")` | None (True Negative) |
| 2 | Clean | Create Project | `POST /api/v1/projects` (`ProjectCreate`) | `@router.post("/projects")` | None (True Negative) |
| 3 | Clean | Query String in GET | `apiClient.get('/api/v1/metrics?interval=daily')` | `@router.get("/metrics")` | None (True Negative) |
| 4 | Clean | Pydantic Field Alias | `POST /api/v1/users` (`userName`) | `user_name: str = Field(..., alias="userName")` | None (True Negative) |
| 5 | Clean | `@app.api_route` | `GET /api/v1/health` | `@app.api_route("/api/v1/health", methods=["GET"])` | None (True Negative) |
| 6 | Clean | Union Type Match | `POST /api/v1/settings` (`value: string`) | `value: Union[str, int]` | None (True Negative) |
| 7 | Clean | Cross-file Router Prefix | `GET /api/v1/analytics/overview` | Subrouter with prefix `/analytics` | None (True Negative) |
| 8 | Clean | Unrelated Backend Endpoint | *(None)* | `@router.get("/internal/worker-heartbeat")` | None (True Negative) |
| 9 | Broken | Missing Route | `POST /api/v1/reports/custom` | *(No route declared)* | `API001` (True Positive) |
| 10 | Broken | Method Mismatch | `PUT /api/v1/projects/{projectId}/archive` | `@router.post("/projects/{project_id}/archive")` | `API002` (True Positive) |
| 11 | Broken | Param Name Mismatch | `GET /api/v1/users/{userSlug}` | `@router.get("/users/{user_id}")` | `API003` (True Positive) |
| 12 | Broken | Param Type Mismatch | `GET /api/v1/teams/{team_id}` (`string`) | `team_id: int` | `API004` (True Positive) |
| 13 | Broken | Missing Request Field | `POST /api/v1/webhooks` (`WebhookCreate`) | requires `secret_token: str` | `API005` (True Positive) |
| 14 | Broken | Request Union Type Mismatch | `POST /api/v1/alerts` (`level: boolean`) | `level: Union[int, str]` | `API006` (True Positive) |
| 15 | Broken | Missing Response Field | `GET /api/v1/profile` expects `avatar_url` | `ProfileResponse` lacks `avatar_url` | `API007` (True Positive) |
| 16 | Broken | Response Type Mismatch | `GET /api/v1/billing` expects `is_delinquent: boolean` | `BillingStatus` has `int` | `API008` (True Positive) |
| 17 | Broken | Optional vs Required Field | `POST /api/v1/invites` (`role?: string`) | requires `role: str` | `API009` (True Positive) |
| 18 | Broken | Nullable Response Mismatch | `GET /api/v1/sessions/current` expects non-null `ip` | `Optional[str] = None` | `API009` (True Positive) |
| 19 | Broken | Duplicate Route Handlers | *(Backend only)* | 2x `@router.get("/audit-logs")` | `API010` (True Positive) |
| 20 | Clean | Dynamic URL Expression | `apiClient.get(generateDynamicReportUrl(id))` | *(Runtime dynamic URL)* | None (Safely Ignored) |
