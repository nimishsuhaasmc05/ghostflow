from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Order Service")

class OrderResponse(BaseModel):
    id: str
    status: str

@app.get("/api/v1/orders", response_model=list[OrderResponse])
def get_orders():
    return [{"id": "ord-1", "status": "pending"}]
