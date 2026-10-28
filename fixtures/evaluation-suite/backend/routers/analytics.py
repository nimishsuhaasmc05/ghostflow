from fastapi import APIRouter
from pydantic import BaseModel

analytics_router = APIRouter(prefix="/analytics")


class AnalyticsOverview(BaseModel):
    total_views: int
    active_users: int


@analytics_router.get("/overview", response_model=AnalyticsOverview)
def get_analytics_overview():
    return AnalyticsOverview(total_views=10000, active_users=450)
