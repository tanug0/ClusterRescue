"""ClusterRescue FastAPI application entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    admin,
    auth,
    breakdowns,
    dashboard,
    factories,
    inventory,
    matching,
    network,
    sourcing,
    uploads,
)
from app.config import get_settings
from app.database import SessionLocal, init_db
from app.seed.seed_data import seed_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    init_db()
    if settings.allow_simulated_seed:
        db = SessionLocal()
        try:
            seed_database(db, force=False)
        finally:
            db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="ClusterRescue API",
        description="Industrial MSME spare-part discovery, deterministic fit verification, and downtime recovery.",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    api_prefix = "/api/v1"
    app.include_router(auth.router, prefix=api_prefix)
    app.include_router(factories.router, prefix=api_prefix)
    app.include_router(inventory.router, prefix=api_prefix)
    app.include_router(uploads.router, prefix=api_prefix)
    app.include_router(breakdowns.router, prefix=api_prefix)
    app.include_router(matching.router, prefix=api_prefix)
    app.include_router(sourcing.router, prefix=api_prefix)
    app.include_router(dashboard.router, prefix=api_prefix)
    app.include_router(network.router, prefix=api_prefix)
    app.include_router(admin.router, prefix=api_prefix)

    @app.get("/api/health", tags=["Health"])
    def healthcheck() -> dict[str, str]:
        return {"status": "ok", "service": "ClusterRescue"}

    return app


app = create_app()
