# Cloud Platform Portal — Unfamiliar Evaluation Fixture

This fixture models an unfamiliar, multi-tier cloud management portal built with React/TypeScript on the frontend and FastAPI on the backend.

It is designed to evaluate GhostFlow's static AST contract scanner, cross-file `APIRouter` resolution, shared API client extraction, query string handling, schema validation, and OpenAPI comparison.

## Ground Truth Summary

### Backend Routes (10 Routes across 3 router modules):
1. `POST /api/v1/auth/login` (`routers/auth.py`)
2. `GET /api/v1/auth/session` (`routers/auth.py`)
3. `GET /api/v1/deployments` (`routers/deployments.py`)
4. `POST /api/v1/deployments` (`routers/deployments.py`)
5. `GET /api/v1/deployments/{deployment_id}` (`routers/deployments.py`)
6. `POST /api/v1/deployments/{deployment_id}/rollback` (`routers/deployments.py`)
7. `DELETE /api/v1/deployments/{deployment_id}` (`routers/deployments.py`)
8. `GET /api/v1/billing/subscriptions/{subscription_id}` (`routers/billing.py`)
9. `POST /api/v1/billing/invoices/pay` (`routers/billing.py`)
10. `GET /api/v1/billing/plans` (`routers/billing.py`, uncalled clean endpoint)

### Frontend Calls (12 Calls across 3 API modules + 1 dynamic call):
1. `POST /api/v1/auth/login` -> Matches Route 1 (Clean)
2. `GET /api/v1/auth/session` -> Matches Route 2 (Clean)
3. `GET /api/v1/deployments?env=${env}&limit=10` -> Matches Route 3 (Clean, query string normalized)
4. `POST /api/v1/deployments` -> Defect: Missing required field `image_tag` (`API005`)
5. `GET /api/v1/deployments/${deploymentId}` -> Defect: Parameter name mismatch `deploymentId` vs `deployment_id` (`API003`)
6. `PUT /api/v1/deployments/${deployment_id}/rollback` -> Defect: Method mismatch PUT vs POST (`API002`)
7. `DELETE /api/v1/deployments/${deployment_id}` -> Matches Route 7 (Clean)
8. `POST /api/v1/deployments/validate-canary` -> Defect: Missing route (`API001`)
9. `fetch(dynamicClusterUrl)` -> Dynamic unresolved call (Clean, ignored)
10. `GET /api/v1/billing/subscriptions/${subscription_id}` -> Defect: Param type mismatch string vs int (`API004`)
11. `POST /api/v1/billing/invoices/pay` -> Defect: Payload type mismatch `amount_cents` string vs int (`API006`)
12. `GET /api/v1/billing/subscriptions/${subscription_id}/usage` -> Defect: Missing route (`API001`)

### Expected Source Code Contract Findings:
- Total Intentional Code Defects: 7
  - `API001` (2 instances): `/api/v1/deployments/validate-canary`, `/api/v1/billing/subscriptions/{subscription_id}/usage`
  - `API002` (1 instance): PUT vs POST on `/api/v1/deployments/{deployment_id}/rollback`
  - `API003` (1 instance): `deploymentId` vs `deployment_id`
  - `API004` (1 instance): `subscription_id` string vs int
  - `API005` (1 instance): missing required `image_tag`
  - `API006` (1 instance): `amount_cents` string vs int
