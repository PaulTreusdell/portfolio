from functools import lru_cache
from os import getenv

from dotenv import load_dotenv
from pydantic import BaseModel, Field

load_dotenv()


class Settings(BaseModel):
    max_upload_mb: int = Field(default=20, ge=1, le=100)
    max_dataset_cells: int = Field(default=2_000_000, ge=1)
    max_columns: int = Field(default=1000, ge=1, le=16_384)
    cors_origins: list[str]

    @property
    def upload_limit(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    origins = getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    return Settings(
        max_upload_mb=getenv("MAX_UPLOAD_MB", "20"),
        max_dataset_cells=getenv("MAX_DATASET_CELLS", "2000000"),
        max_columns=getenv("MAX_DATASET_COLUMNS", "1000"),
        cors_origins=[origin.strip().rstrip("/") for origin in origins.split(",") if origin.strip()],
    )
