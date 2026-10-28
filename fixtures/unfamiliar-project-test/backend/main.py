from __future__ import annotations
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="DevOps Incident & Alert Management API", version="1.0.0")


# --- Schema Definitions ---

class SystemStatus(BaseModel):
    status: str
    region: str


class AckRequest(BaseModel):
    note: str


class AckResponse(BaseModel):
    acknowledged: bool


class SilenceResponse(BaseModel):
    status: str


class MetricData(BaseModel):
    service_name: str
    cpu_percent: float


class AlertRuleCreate(BaseModel):
    name: str
    threshold: float


class AlertRuleResponse(BaseModel):
    id: str
    name: str


class NodeStatus(BaseModel):
    node_id: str
    is_active: bool


# --- Route Handlers ---

# 1. Valid Contract 1: GET /api/system/status
@app.get("/api/system/status", response_model=SystemStatus)
def get_system_status():
    return SystemStatus(status="operational", region="us-east-1")


# 2. Valid Contract 2: POST /api/incidents/{incident_id}/ack
@app.post("/api/incidents/{incident_id}/ack", response_model=AckResponse)
def acknowledge_incident(incident_id: str, payload: AckRequest):
    return AckResponse(acknowledged=True)


# 3. Intentional Defect target: (No route for /api/reports/export)
# Frontend calls POST /api/reports/export which is missing here


# 4. Intentional Defect: HTTP method mismatch target
# Frontend sends PUT, backend declares POST
@app.post("/api/services/silence", response_model=SilenceResponse)
def silence_service():
    return SilenceResponse(status="silenced")


# 5. Intentional Defect: Path parameter name mismatch target
# Frontend passes serviceName, backend declares service_name
@app.get("/api/metrics/{service_name}", response_model=MetricData)
def get_service_metrics(service_name: str):
    return MetricData(service_name=service_name, cpu_percent=24.5)


# 6. Intentional Defect: Request schema field type mismatch target
# Frontend sends threshold as string, backend expects float
@app.post("/api/alerts/rules", response_model=AlertRuleResponse)
def create_alert_rule(payload: AlertRuleCreate):
    return AlertRuleResponse(id="rule-auto-1", name=payload.name)


# 7. Unrelated Valid Endpoint: GET /api/cluster/nodes
# Declared on backend but not called by frontend; should produce zero findings
@app.get("/api/cluster/nodes", response_model=list[NodeStatus])
def get_cluster_nodes():
    return [
        NodeStatus(node_id="node-alpha", is_active=True),
        NodeStatus(node_id="node-beta", is_active=True),
    ]
