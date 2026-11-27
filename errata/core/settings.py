"""Конфигурация процесса без I/O при импорте."""
from typing import Literal
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')
    SECRET_KEY: str = 'development-only-change-me'
    PUBLIC_URL: str = 'http://localhost:8000'
    DATABASE_URL: str = 'postgresql+asyncpg://errata:errata@localhost:5432/errata'
    VALKEY_URL: str = 'redis://localhost:6379/0'
    SERVER_ROLE: Literal['api','worker','beat','all'] = 'all'
    FRONTEND_ORIGINS: list[str] = ['http://localhost:3000']
    ENABLE_USER_REGISTRATION: bool = False
    EMAIL_URL: str = ''
    FILE_STORAGE: Literal['local','s3'] = 'local'
    FILE_STORAGE_PATH: str = './data'
    S3_ENDPOINT: str | None = None
    S3_BUCKET: str = 'errata'
    S3_ACCESS_KEY: str | None = None
    S3_SECRET_KEY: str | None = None
    INGEST_MAX_ENVELOPE_BYTES: int = 20*1024*1024
    INGEST_MAX_EVENT_BYTES: int = 1024*1024
    INGEST_MAX_ATTACHMENT_BYTES: int = 20*1024*1024
    INGEST_BUFFER_HIGH_WATERMARK: int = 200000
    INGEST_BUFFER_HARD_MAXLEN: int = 500000
    PIPELINE_BATCH_SIZE: int = 500
    PIPELINE_BATCH_MAX_WAIT_MS: int = 100
    PIPELINE_MAX_DELIVERIES: int = 5
    FINGERPRINT_CACHE_SIZE: int = 50000
    STORE_PER_ISSUE_HOURLY: int = 25
    TAG_VALUES_PER_KEY_CAP: int = 100
    EVENT_RETENTION_DAYS: int = 90
    ISSUE_RETENTION_DAYS: int = 180
    PARTITION_AHEAD_DAYS: int = 7
    SOURCEMAP_CACHE_BYTES: int = 64*1024*1024
    METRICS_TOKEN: str = ''
    ENABLE_DOCS: bool = True
    SESSION_TTL_SECONDS: int = 86400*7
    DB_POOL_SIZE: int = 5
    HOST: str = '0.0.0.0'
    PORT: int = 8000
