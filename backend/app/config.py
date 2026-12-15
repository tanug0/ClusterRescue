"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime settings for ClusterRescue API."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "ClusterRescue"
    environment: str = "development"
    secret_key: str = "dev-only-clusterrescue-secret-change-in-production-32bytes"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 720

    database_url: str = "sqlite:///./clusterrescue.db"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    allow_simulated_seed: bool = True

    max_upload_mb: int = 10
    max_upload_rows: int = 5000
    hold_expiry_minutes: int = 240

    road_tortuosity_factor: float = 1.28
    average_corridor_speed_kmh: float = 38.0
    default_oem_lead_time_mins: int = 2880

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
