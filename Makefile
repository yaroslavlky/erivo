.PHONY: install lock format lint typecheck test integration migrate migration run-api run-worker run-beat run-all lite run-lite lite-up lite-down analytics-up analytics-down mcp-up mcp-lite-up compare-profiles chart-profiles bench speed-test check
install:
	uv sync
lock:
	uv lock
format:
	uv run ruff format .
lint:
	uv run ruff format --check .
	uv run ruff check .
	uv run lint-imports
typecheck:
	uv run pyright
test:
	uv run python -m pytest -m 'not integration' --cov=errata
integration:
	uv run python -m pytest -m integration -v
check: lint typecheck test
migrate:
	uv run python -m errata migrate
migration:
	uv run alembic revision --autogenerate -m "$(m)"
run-api:
	SERVER_ROLE=api uv run python -m errata run
run-worker:
	SERVER_ROLE=worker uv run python -m errata run
run-beat:
	SERVER_ROLE=beat uv run python -m errata run
run-all:
	SERVER_ROLE=all uv run python -m errata run
lite-up:
	docker compose -f compose.lite.yaml up --build
lite-down:
	docker compose -f compose.lite.yaml down
analytics-up:
	docker compose -f compose.yaml -f compose.analytics.yaml --profile single up --build
analytics-down:
	docker compose -f compose.yaml -f compose.analytics.yaml --profile single down
mcp-up:
	docker compose --profile single --profile ai up -d --build all mcp
mcp-lite-up:
	docker compose -f compose.lite.yaml --profile ai up -d --build
compare-profiles:
	uv run python -m scripts.compare_profiles
chart-profiles:
	uv run python -m scripts.chart_profiles
run-lite:
	mkdir -p data
	DATABASE_URL=sqlite+aiosqlite:///./data/errata.db VALKEY_URL= SERVER_ROLE=all uv run python -m errata run
bench:
	uv run python -m scripts.bench_ingest --help
	uv run python -m scripts.bench_pipeline --help
speed-test:
	uv run python scripts/speed_suite.py
