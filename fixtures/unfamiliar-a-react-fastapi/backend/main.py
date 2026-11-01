from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import redis
from .clean_service import calculate_discount
from .services import calculate_tax

app = FastAPI()

# CFG003: Incompatible CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
)

# BE003: Missing item_id in handler
@app.get('/items/{item_id}')
def read_item():
    return {"status": "ok"}

# API002: GET vs POST
@app.get('/api/orders')
def get_orders():
    return []

# INT001: Missing /api/v1 prefix
@app.get('/products')
def list_products():
    return []

# API011: required query param filter_type
@app.get('/api/items')
def get_items(filter_type: str):
    return {"filter": filter_type}
