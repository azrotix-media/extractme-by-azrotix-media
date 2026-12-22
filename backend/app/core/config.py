"""Application configuration for ExtractMe."""

from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ExtractMe"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "extractme-dev-secret-key-change-in-production-min-32-chars"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    COOKIE_NAME: str = "extractme_session"
    COOKIE_SECURE: bool = False  # Set True behind HTTPS in production
    COOKIE_SAMESITE: str = "lax"

    ALLOWED_HOSTS: str = "localhost,127.0.0.1"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    # Database
    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'extractme_dev.db').as_posix()}"

    # Background workers
    USE_CELERY: bool = False
    REDIS_URL: str = "redis://localhost:6379/0"
    WORKER_CONCURRENCY: int = 2

    # Storage
    STORAGE_BACKEND: str = "local"
    STORAGE_DIR: str = str(BASE_DIR / "storage")
    MAX_UPLOAD_SIZE_MB: int = 50
    MAX_BATCH_FILES: int = 500
    MAX_PDF_PAGES: int = 200
    MAX_ARCHIVE_EXTRACTED_MB: int = 250

    # OCR
    TESSERACT_CMD: str = "tesseract"
    OCR_LANGUAGES: str = "eng+hin"
    ENABLE_PADDLEOCR: bool = False
    OCR_DPI: int = 200

    # Local AI (Ollama & optional local GGUF server)
    OLLAMA_ENABLED: bool = True
    OLLAMA_BASE_URL: str = "http://127.0.0.1:11434"
    OLLAMA_MODEL: str = "qwen2.5:1.5b"
    OLLAMA_TIMEOUT_SECONDS: int = 60
    OLLAMA_NUM_CTX: int = 4096
    LOCAL_GGUF_BASE_URL: str = ""

    # Hardware-aware resource protection (no artificial document limits)
    MAX_MEMORY_PERCENT: float = 85.0
    EPHEMERAL_SESSION_MODE: bool = True

    # Confidence thresholds
    CONFIDENCE_HIGH: int = 90
    CONFIDENCE_REVIEW: int = 70

    # SMTP (optional)
    SMTP_ENABLED: bool = False
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "noreply@extractme.local"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        p = Path(self.STORAGE_DIR)
        p.mkdir(parents=True, exist_ok=True)
        (p / "uploads").mkdir(parents=True, exist_ok=True)
        (p / "exports").mkdir(parents=True, exist_ok=True)
        (p / "temp").mkdir(parents=True, exist_ok=True)
        return p


settings = Settings()
