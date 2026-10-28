# Real Project Test Target Fixture

This fixture is a minimal, self-contained test target designed for static contract analysis by GhostFlow.

> **Note**: This application is a static-analysis fixture for testing GhostFlow's contract analyzer and repair assistant. The code is inspected statically via AST extraction and does not need to be executed or deployed.

## Contract Scenarios

The project intentionally models three contract defect scenarios alongside one matching valid contract:

| # | Scenario | Frontend Call | Backend Declaration | Expected Finding |
|---|----------|---------------|---------------------|------------------|
| 1 | **Valid Contract** | `GET /api/health` returning `HealthResponse` | `@app.get("/api/health")` returning `HealthResponse` | Zero findings (Clean contract) |
| 2 | **Parameter Mismatch** | `GET /api/users/${userId}` with `userId: string` | `@app.get("/api/users/{user_id}")` with `user_id: int` | `API003` (Param name mismatch) & `API004` (Param type mismatch) |
| 3 | **Missing Request Field** | `POST /api/orders` sending `OrderCreate` (omits `total_cents`) | `@app.post("/api/orders")` requiring `total_cents: int` | `API005` (Missing required payload field) |
| 4 | **Missing Backend Route** | `POST /api/invoices` | *(No route declared)* | `API001` (No matching backend route) |

## Directory Structure

```
fixtures/real-project-test/
├── frontend/
│   └── src/
│       └── api.ts    # TypeScript interfaces and fetch API calls
├── backend/
│   └── main.py       # FastAPI application and Pydantic schemas
└── README.md
```
