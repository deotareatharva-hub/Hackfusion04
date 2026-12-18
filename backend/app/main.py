
from fastapi import FastAPI
from sqlalchemy import text
from app.routes.category_routes import router as category_router
from app.database import engine
from app.routes.grievance_routes import router as grievance_router
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="GrievSathi API",
    description="Agentic AI Grievance Redressal System",
    version="1.0.0"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Register grievance routes
app.include_router(grievance_router)
app.include_router(category_router)

@app.get("/")
def home():
    return {
        "message": "Welcome to GrievSathi API",
        "status": "running"
    }


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/db-health")
def database_health():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))

        return {
            "database": "connected",
            "status": "healthy"
        }

    except Exception as e:
        return {
            "database": "disconnected",
            "error": str(e)
        }
