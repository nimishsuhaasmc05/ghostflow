from fastapi import APIRouter, Query
from backend.models import (
    DeploymentCreate,
    DeploymentSummary,
    DeploymentDetail,
    RollbackRequest,
    DeleteResponse,
    DeploymentListResponse,
)

router = APIRouter(prefix="/deployments")


@router.get("")
def list_deployments(env: str = Query(...), limit: int = 10) -> DeploymentListResponse:
    return DeploymentListResponse(items=[], total=0)


@router.post("")
def create_deployment(payload: DeploymentCreate) -> DeploymentSummary:
    return DeploymentSummary(id="dep_01", service_name=payload.service_name, status="deploying", image_tag=payload.image_tag, replicas=payload.replicas)


@router.get("/{deployment_id}")
def get_deployment(deployment_id: str) -> DeploymentDetail:
    return DeploymentDetail(id=deployment_id, service_name="api-gateway", status="healthy", created_at="2026-10-27T10:00:00Z")


@router.post("/{deployment_id}/rollback")
def rollback_deployment(deployment_id: str, payload: RollbackRequest) -> DeploymentSummary:
    return DeploymentSummary(id=deployment_id, service_name="api-gateway", status="rolling_back", image_tag="v1.0.0", replicas=2)


@router.delete("/{deployment_id}")
def delete_deployment(deployment_id: str) -> DeleteResponse:
    return DeleteResponse(success=True)
