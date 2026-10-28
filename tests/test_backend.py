from pathlib import Path
from ghostflow.backend import extract_backend_routes, extract_backend_models, join_path_segments
from ghostflow.analyzer import scan_project


def test_join_path_segments_clean_combinations():
    """Verify join_path_segments handles slashes, empty parts, and overlapping segments correctly."""
    assert join_path_segments("", "/api", "/users") == "/api/users"
    assert join_path_segments("/api/v1", "/users", "/{id}") == "/api/v1/users/{id}"
    assert join_path_segments("/api/v1/", "/users/") == "/api/v1/users"
    assert join_path_segments("/api/v1", "/v1/items") == "/api/v1/items"
    assert join_path_segments("/api", "/api/v1") == "/api/v1"
    assert join_path_segments("", "/") == "/"
    assert join_path_segments("", "") == "/"
    assert join_path_segments("/api", "") == "/api"


def test_extracts_fastapi_route_and_path_params(tmp_path: Path):
    """Verify basic direct route extraction on FastAPI app."""
    (tmp_path / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "app = FastAPI()\n"
        "@app.get('/api/users/{user_id}')\n"
        "def get_user(user_id: int): pass\n",
        encoding='utf-8'
    )
    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].method == 'GET'
    assert routes[0].path == '/api/users/{user_id}'
    assert routes[0].path_params == ['user_id']
    assert routes[0].line == 3


def test_single_file_router_with_prefix(tmp_path: Path):
    """Verify single-file APIRouter with prefix mounted into FastAPI app."""
    (tmp_path / 'main.py').write_text(
        "from fastapi import FastAPI, APIRouter\n"
        "app = FastAPI()\n"
        "router = APIRouter(prefix='/items')\n"
        "@router.get('/{item_id}')\n"
        "def get_item(item_id: int): pass\n"
        "app.include_router(router)\n",
        encoding='utf-8'
    )
    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].method == 'GET'
    assert routes[0].path == '/items/{item_id}'
    assert routes[0].path_params == ['item_id']
    assert routes[0].line == 4


def test_cross_file_router_import_symbol_and_prefix(tmp_path: Path):
    """Verify cross-file router imported by symbol with app.include_router prefix."""
    routers_dir = tmp_path / 'routers'
    routers_dir.mkdir(parents=True, exist_ok=True)
    (routers_dir / 'users.py').write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter(prefix='/users')\n"
        "@router.get('/{user_id}')\n"
        "def get_user(user_id: int): pass\n",
        encoding='utf-8'
    )
    (tmp_path / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "from routers.users import router as users_router\n"
        "app = FastAPI()\n"
        "app.include_router(users_router, prefix='/api/v1')\n",
        encoding='utf-8'
    )
    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].method == 'GET'
    assert routes[0].path == '/api/v1/users/{user_id}'
    assert routes[0].path_params == ['user_id']
    assert routes[0].file.endswith('routers/users.py')
    assert routes[0].line == 3


def test_cross_file_router_module_import_and_attribute(tmp_path: Path):
    """Verify cross-file router imported as module and accessed via module attribute."""
    api_dir = tmp_path / 'api' / 'endpoints'
    api_dir.mkdir(parents=True, exist_ok=True)
    (api_dir / 'products.py').write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter()\n"
        "@router.post('/new')\n"
        "def create_product(): pass\n",
        encoding='utf-8'
    )
    (tmp_path / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "from api.endpoints import products\n"
        "app = FastAPI()\n"
        "app.include_router(products.router, prefix='/api/products')\n",
        encoding='utf-8'
    )
    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].method == 'POST'
    assert routes[0].path == '/api/products/new'
    assert routes[0].file.endswith('api/endpoints/products.py')


def test_nested_subpackage_routers_multi_level(tmp_path: Path):
    """Verify multi-level nested routers: app -> v1_router -> orders_router."""
    app_dir = tmp_path / 'app'
    endpoints_dir = app_dir / 'api' / 'v1' / 'endpoints'
    endpoints_dir.mkdir(parents=True, exist_ok=True)

    (endpoints_dir / 'orders.py').write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter()\n"
        "@router.get('/{order_id}')\n"
        "def get_order(order_id: int): pass\n",
        encoding='utf-8'
    )
    (app_dir / 'api' / 'v1' / 'api.py').write_text(
        "from fastapi import APIRouter\n"
        "from .endpoints import orders\n"
        "v1_router = APIRouter()\n"
        "v1_router.include_router(orders.router, prefix='/orders')\n",
        encoding='utf-8'
    )
    (app_dir / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "from app.api.v1.api import v1_router\n"
        "app = FastAPI()\n"
        "app.include_router(v1_router, prefix='/api/v1')\n",
        encoding='utf-8'
    )

    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].method == 'GET'
    assert routes[0].path == '/api/v1/orders/{order_id}'
    assert routes[0].path_params == ['order_id']
    assert routes[0].file.endswith('endpoints/orders.py')


def test_overlapping_prefix_segments_no_duplication(tmp_path: Path):
    """Verify that overlapping prefixes (e.g. /api/v1 and /v1/items) do not duplicate /v1."""
    routers_dir = tmp_path / 'routers'
    routers_dir.mkdir(parents=True, exist_ok=True)
    (routers_dir / 'items.py').write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter(prefix='/v1/items')\n"
        "@router.get('/all')\n"
        "def list_items(): pass\n",
        encoding='utf-8'
    )
    (tmp_path / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "from routers.items import router\n"
        "app = FastAPI()\n"
        "app.include_router(router, prefix='/api/v1')\n",
        encoding='utf-8'
    )
    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].path == '/api/v1/items/all'


def test_router_aliasing(tmp_path: Path):
    """Verify router aliasing works when imported with different alias names."""
    routers_dir = tmp_path / 'routers'
    routers_dir.mkdir(parents=True, exist_ok=True)
    (routers_dir / 'auth.py').write_text(
        "from fastapi import APIRouter\n"
        "r = APIRouter(prefix='/auth')\n"
        "@r.post('/token')\n"
        "def login(): pass\n",
        encoding='utf-8'
    )
    (tmp_path / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "from routers.auth import r as auth_r\n"
        "app = FastAPI()\n"
        "app.include_router(auth_r, prefix='/api')\n",
        encoding='utf-8'
    )
    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].method == 'POST'
    assert routes[0].path == '/api/auth/token'


def test_unresolved_import_and_dynamic_prefix_conservative(tmp_path: Path):
    """Verify that unresolved imports and dynamic prefixes do not invent routes or crash."""
    (tmp_path / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "from missing_pkg import unknown_router\n"
        "app = FastAPI()\n"
        "app.include_router(unknown_router, prefix='/missing')\n"
        "app.include_router(unknown_router, prefix=dynamic_fn())\n"
        "@app.get('/api/health')\n"
        "def health(): pass\n",
        encoding='utf-8'
    )
    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].method == 'GET'
    assert routes[0].path == '/api/health'


def test_standalone_router_without_app(tmp_path: Path):
    """Verify that standalone APIRouter files without any FastAPI app still extract correctly."""
    (tmp_path / 'catalog.py').write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter(prefix='/catalog')\n"
        "@router.get('/list')\n"
        "def get_catalog(): pass\n",
        encoding='utf-8'
    )
    routes = extract_backend_routes(tmp_path)
    assert len(routes) == 1
    assert routes[0].method == 'GET'
    assert routes[0].path == '/catalog/list'


def test_schema_models_preserved_on_cross_file_routes(tmp_path: Path):
    """Verify Pydantic request/response models and schema links are preserved on cross-file routes."""
    (tmp_path / 'models.py').write_text(
        "from pydantic import BaseModel\n"
        "class CreateUser(BaseModel):\n"
        "    email: str\n"
        "class UserResponse(BaseModel):\n"
        "    id: int\n",
        encoding='utf-8'
    )
    routers_dir = tmp_path / 'routers'
    routers_dir.mkdir(parents=True, exist_ok=True)
    (routers_dir / 'users.py').write_text(
        "from fastapi import APIRouter\n"
        "from models import CreateUser, UserResponse\n"
        "router = APIRouter()\n"
        "@router.post('/register', response_model=UserResponse)\n"
        "def register(payload: CreateUser): pass\n",
        encoding='utf-8'
    )
    (tmp_path / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "from routers.users import router\n"
        "app = FastAPI()\n"
        "app.include_router(router, prefix='/api/v1')\n",
        encoding='utf-8'
    )

    models = extract_backend_models(tmp_path)
    routes = extract_backend_routes(tmp_path, models)

    assert len(routes) == 1
    r = routes[0]
    assert r.method == 'POST'
    assert r.path == '/api/v1/register'
    assert r.request_model == 'CreateUser'
    assert r.response_model == 'UserResponse'
    assert r.request_schema is not None
    assert 'email' in r.request_schema.fields
    assert r.response_schema is not None
    assert 'id' in r.response_schema.fields


def test_cross_file_router_end_to_end_scan_prevents_false_api001(tmp_path: Path):
    """End-to-end integration: frontend calling cross-file router route produces NO API001 finding."""
    fe_dir = tmp_path / 'frontend' / 'src'
    fe_dir.mkdir(parents=True, exist_ok=True)
    (fe_dir / 'api.ts').write_text(
        "export async function getUser(userId: string) {\n"
        "  return fetch(`/api/v1/users/${userId}`);\n"
        "}\n",
        encoding='utf-8'
    )

    be_dir = tmp_path / 'backend'
    routers_dir = be_dir / 'routers'
    routers_dir.mkdir(parents=True, exist_ok=True)
    (routers_dir / 'users.py').write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter()\n"
        "@router.get('/{user_id}')\n"
        "def get_user(user_id: int): pass\n",
        encoding='utf-8'
    )
    (be_dir / 'main.py').write_text(
        "from fastapi import FastAPI\n"
        "from routers.users import router\n"
        "app = FastAPI()\n"
        "app.include_router(router, prefix='/api/v1/users')\n",
        encoding='utf-8'
    )

    scan = scan_project(str(tmp_path))
    findings = scan['findings']
    api001_findings = [f for f in findings if f['rule_id'] == 'API001']
    assert len(api001_findings) == 0, f"Expected 0 API001 findings, got: {api001_findings}"
