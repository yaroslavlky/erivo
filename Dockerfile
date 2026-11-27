FROM ghcr.io/astral-sh/uv:0.9 AS uv
FROM python:3.13-slim AS build
COPY --from=uv /uv /uvx /usr/local/bin/
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY pyproject.toml uv.lock* ./
# Resolve on build if the initial checkout has no lock. Commit uv.lock after first sync.
RUN if [ -f uv.lock ]; then uv sync --locked --no-dev --no-install-project; else uv sync --no-dev --no-install-project; fi
FROM python:3.13-slim AS runtime
RUN groupadd -g 10001 app && useradd -u 10001 -g app -m app && mkdir -p /data /app && chown app:app /data /app
WORKDIR /app
COPY --from=build /app/.venv /app/.venv
COPY --chown=app:app errata errata
COPY --chown=app:app migrations migrations
COPY --chown=app:app alembic.ini pyproject.toml ./
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 FILE_STORAGE_PATH=/data
USER app
EXPOSE 8000
CMD ["python", "-m", "errata", "run"]
