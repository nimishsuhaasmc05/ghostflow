# Unfamiliar Project Test Target Fixture: DevOps Incident & Monitoring Portal

This fixture represents an unfamiliar, realistic full-stack application (DevOps Incident & Alert Management Portal) used to validate GhostFlow's static contract scanner, dependency graph analysis, and repair capabilities.

> **Note**: This application is a static-analysis fixture for testing GhostFlow's contract analyzer and repair assistant. The source files are inspected statically via AST extraction and TypeScript/Pydantic schema parsing. No source code in this fixture should be executed or deployed.

## Contract Scenarios & Expected Findings

| # | Scenario | Frontend Call | Backend Route | Expected Result | Intentional Reason |
|---|----------|---------------|---------------|-----------------|--------------------|
| 1 | **Valid Contract 1 (System Status)** | `GET /api/system/status` returning `SystemStatus` | `@app.get("/api/system/status")` returning `SystemStatus` | **Zero findings** (Clean contract) | Baseline matching GET contract with identical schema types. |
| 2 | **Valid Contract 2 (Acknowledge Incident)** | `POST /api/incidents/${incident_id}/ack` passing `incident_id: string`, `AckRequest`, returning `AckResponse` | `@app.post("/api/incidents/{incident_id}/ack")` accepting `incident_id: str`, `AckRequest`, returning `AckResponse` | **Zero findings** (Clean contract) | Baseline matching POST contract with matching path parameters, request payload, and response payload. |
| 3 | **Missing Backend Endpoint** | `POST /api/reports/export` | *(No route declared)* | **`API001`** (No matching backend route) | Frontend initiates report export, but the backend endpoint has not been implemented or registered. |
| 4 | **HTTP Method Mismatch** | `PUT /api/services/silence` | `@app.post("/api/services/silence")` | **`API002`** (HTTP method mismatch) | Frontend issues a PUT request, but backend router only handles POST. |
| 5 | **Path Parameter Naming Mismatch** | `GET /api/metrics/${serviceName}` with parameter `serviceName: string` | `@app.get("/api/metrics/{service_name}")` with parameter `service_name: str` | **`API003`** (Path parameter name mismatch) | Frontend uses camelCase `${serviceName}` while backend declares snake_case `{service_name}`. |
| 6 | **Request Schema Field Type Mismatch** | `POST /api/alerts/rules` sending `AlertRuleCreate` with `threshold: string` | `@app.post("/api/alerts/rules")` expecting `AlertRuleCreate` with `threshold: float` | **`API006`** (Request payload field type mismatch) | Frontend types numerical threshold as string, causing FastAPI/Pydantic validation failure. |
| 7 | **Unrelated Valid Endpoint** | *(No frontend call)* | `@app.get("/api/cluster/nodes")` returning `list[NodeStatus]` | **Zero findings** | Unrelated valid backend endpoint that must not generate false positives. |

## Directory Structure

```
fixtures/unfamiliar-project-test/
├── frontend/
│   └── src/
│       └── api.ts    # TypeScript interfaces and fetch API calls
├── backend/
│   └── main.py       # FastAPI application and Pydantic schemas
└── README.md
```
