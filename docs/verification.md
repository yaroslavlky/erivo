# Проверка сборки

Среда: Python 3.13.7, uv 0.10.10, Docker доступен.

## Зависимости

`uv lock` и `uv sync --frozen` завершились успешно. Добавлены `dishka 1.10.1` и `pydash 8.1.0`, создан `uv.lock`.

## Статические проверки

- `uv run ruff format --check .` — успешно.
- `uv run ruff check .` — успешно.
- `uv run pyright` — 0 ошибок. Остаются предупреждения о неполных типах сторонних библиотек (`redis`, `boto3`, `brotli`); они не считаются ошибками.
- `uv run lint-imports` — контракт `Ingest is independent of SQL` выполнен.

## Тесты

- `uv run python -m pytest -m 'not integration'` — 35 passed, 2 deselected.
- `uv run python -m pytest -m integration` — 2 passed. Поднимаются PostgreSQL 17 и Valkey 8 через testcontainers; проверены ingest, receipt, pipeline, issues, tags, events, projects, keys, releases, rules, stats и auth.
- `uv run python -m compileall -q errata migrations tests` — успешно.

## Не проверено

- Нагрузочные цели 1500 RPS / 2000 EPS / RSS не измерялись.
- Реальные Python/JS/Go/Java SDK и `sentry-cli` в этой сессии не запускались.
- Production-конфигурация reverse proxy, TLS, SSRF/egress и шифрование секретов каналов остаются задачами перед внешним трафиком.

## Lite profile (SQLite + fakeredis)

- `uv run python -m errata run` с `DATABASE_URL=sqlite+aiosqlite:///...` и пустым `VALKEY_URL`: старт, `/health/ready`, регистрация, логин, организация, проект, ключ.
- Ingest через `/api/{project_id}/store/`: событие принято, issue создан, `/issues/`, `/issues/{id}/events/`, `/issues/{id}/stats/`, `/organizations/{org}/stats/` отвечают.
- Envelope с `transaction`, `log`, `check_in`, `user_report`: записи появились в telemetry API и monitors; user counts обновились фоновой задачей.
- `docker compose -f compose.lite.yaml -p errata-lite up -d --build`: контейнер healthy, тот же smoke-сценарий прошёл внутри Docker.
- `make check` — успешно. `make integration` — 2 passed на PostgreSQL 17 + Valkey 8.
- `alembic check` на чистом PostgreSQL 17 после `upgrade head` — «No new upgrade operations detected».
