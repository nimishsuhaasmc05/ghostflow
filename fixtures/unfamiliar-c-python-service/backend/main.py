from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import os
import celery
from .pipeline import process_data
from .missing_worker import run_job
from .tasks import execute_task

app = FastAPI()

db_url = os.environ['DATABASE_URL']

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
)

# API010: Duplicate routes
@app.get('/health')
def health_v1():
    return {"status": "ok"}

@app.get('/health')
def health_v2():
    return {"status": "ok"}

# BE003: Missing report_id in handler
@app.get('/reports/{report_id}')
def get_report():
    return {"report": None}
