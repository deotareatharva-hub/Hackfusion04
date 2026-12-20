import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.database import engine
from app.routes.category_routes import router as category_router
from app.routes.grievance_routes import router as grievance_router
from app.routes.auth_routes import router as auth_router
from app.routes.admin_routes import router as admin_router
from app.routes.department_routes import router as department_router  
app = FastAPI(
    title="GrievSathi API",
    description="Agentic AI Grievance Redressal System",
    version="1.0.0",
)

# Set FRONTEND_ORIGINS in Render to the deployed frontend origin(s),
# separated by commas. Keep localhost defaults for local development.
frontend_origins = os.getenv("FRONTEND_ORIGINS", "")
allowed_origins = [
    origin.strip().rstrip("/")
    for origin in frontend_origins.split(",")
    if origin.strip()
]
if not allowed_origins:
    allowed_origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(grievance_router)
app.include_router(category_router)
app.include_router(department_router)
app.include_router(auth_router) 
app.include_router(admin_router)

@app.get("/")
def home():
    return {"message": "Welcome to GrievSathi API", "status": "running"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/db-health")
def database_health():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {"database": "connected", "status": "healthy"}
    except Exception:
        # Avoid exposing connection strings or database internals publicly.
        return {"database": "disconnected", "status": "unhealthy"}
