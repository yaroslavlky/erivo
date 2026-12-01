FROM node:24-alpine AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json frontend/
RUN cd frontend && npm ci
COPY frontend frontend
RUN cd frontend && ERIVO_FRONTEND_DIST=dist npm run build

FROM python:3.13-slim AS build
RUN pip install --no-cache-dir uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY pyproject.toml uv.lock* ./
# Resolve on build if the initial checkout has no lock. Commit uv.lock after first sync.
RUN if [ -f uv.lock ]; then uv sync --locked --no-dev --no-install-project; else uv sync --no-dev --no-install-project; fi
FROM python:3.13-slim AS runtime
RUN groupadd -g 10001 app && useradd -u 10001 -g app -m app && mkdir -p /data /app && chown app:app /data /app
WORKDIR /app
COPY --from=build /app/.venv /app/.venv
COPY --chown=app:app erivo erivo
COPY --chown=app:app migrations migrations
COPY --chown=app:app scripts scripts
COPY --from=frontend /src/frontend/dist /app/erivo/static
COPY --chown=app:app alembic.ini pyproject.toml ./
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 FILE_STORAGE_PATH=/data
USER app
EXPOSE 8000
CMD ["python", "-m", "erivo", "run"]
