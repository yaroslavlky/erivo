# Errata backend

Самостоятельный backend для сбора ошибок через SDK Sentry. Python 3.13, FastAPI, Valkey Streams, PostgreSQL, uv. Это рабочая заготовка для дальнейшей разработки, **не проверенный production-релиз**. Границы реализации и задачи перед эксплуатацией: [docs/decisions.md](docs/decisions.md).

## Запуск

```sh
cp .env.example .env
uv sync             # создаёт uv.lock; закоммитьте его
# Docker Compose: один образ, миграции до старта ролей
 docker compose up -d --build
 docker compose exec api python -m errata create-user --email admin@example.com
```

В режиме одного процесса: `docker compose --profile single up -d --build all` (не запускать одновременно с api/worker/beat на том же порту). Сервисы доступны локально на 127.0.0.1:8000. Для внешних SDK настройте TLS reverse proxy и PUBLIC_URL; ограничьте размер запросов, private network доступ и исходящий трафик worker. Не открывайте PostgreSQL/Valkey наружу. Замените POSTGRES_PASSWORD, SECRET_KEY, METRICS_TOKEN.

Для локального запуска без контейнера приложения предоставьте PostgreSQL и Valkey, заполните `.env`, затем `make migrate` и `make run-all`. В стандартном compose порты БД не опубликованы; для локального запуска используйте свой экземпляр или compose override.

## Первый проект

OpenAPI: `http://localhost:8000/docs`. Создайте организацию и проект:

```sh
curl -s http://localhost:8000/api/0/auth/login/ -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"YOUR_PASSWORD"}'
export TOKEN='TOKEN_FROM_RESPONSE'
curl -s http://localhost:8000/api/0/organizations/ -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"name":"Demo","slug":"demo"}'
curl -s http://localhost:8000/api/0/organizations/demo/projects/ -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"name":"App","slug":"app","platform":"python"}'
```

Ответ проекта содержит `keys[0].dsn.public`. Скопируйте его в конфигурацию SDK:

```python
import sentry_sdk

sentry_sdk.init(dsn="http://PUBLIC_KEY@localhost:8000/1", release="app@1")
sentry_sdk.capture_message("Demo error")
sentry_sdk.flush(timeout=5)
```

```js
import * as Sentry from '@sentry/browser';
Sentry.init({ dsn: 'http://PUBLIC_KEY@localhost:8000/1', release: 'app@1' });
Sentry.captureException(new Error('Demo error'));
```

```sh
curl -s 'http://localhost:8000/api/0/organizations/demo/issues/?query=' -H "Authorization: Bearer $TOKEN"
```

Для CLI создайте API-токен через `/api/0/auth/tokens/` с `project:releases`, `project:read`, `org:read`; пользователь должен быть manager/owner. Укажите `SENTRY_URL`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`. Маршруты релизов и artifact bundles реализованы, но настоящий sentry-cli ещё не прошёл end-to-end проверку.

## Архитектура

`SDK → Starlette ingest → Valkey Streams → worker → PostgreSQL → API/SSE`.

- `api`: ingest, management, outcomes flush и Pub/Sub fanout.
- `worker`: основной pipeline, reclaim, DLQ, обработка outbox и очередь отправки.
- `beat`: периодические задачи Procrastinate (партиции, retention, frequency, user counts).
- `all`: все компоненты в одном процессе.

Valkey: AOF `appendonly yes`, `appendfsync everysec`, `maxmemory-policy noeviction`. Допускается потеря до секунды при аварии Valkey. Lua атомарно проверяет размер стрима, dedup и делает XADD; после коммита DB worker делает XACK+XDEL. PostgreSQL журнал `event_receipts` защищает от повторного счёта и при sampling. По умолчанию полные payload: первые 25 на issue в час; остальные события учитываются в агрегатах. Храним payload Zstd в ежедневных партициях. Не меняйте настройки retention без проверки влияния на дедупликацию.

## Разработка и проверка

```sh
make format
make lint
make typecheck
make test
make integration    # Docker, Postgres 17, Valkey 8
```

В исходной среде: Python 3.13.5, 15 pure/core тестов прошли, `compileall` успешно. Полный `make check` не подтверждён: нет доступа к PyPI, нет Redis/asyncpg/msgspec/zstandard/procrastinate/ruff/pyright, нет Docker. Lock-файл не создан. Подробности в [docs/verification.md](docs/verification.md).

## MCP для AI-агентов

Сервер `errata mcp` отдаёт issues, события, трейсы, логи и релизы через Model Context Protocol. Запуск, токены и настройка Cursor/Claude: [docs/mcp.md](docs/mcp.md).

```sh
MCP_TOKEN='<token>' MCP_ORG=demo make mcp-up
```

## Сравнение

- Sentry self-hosted: [speed-test/comparison/sentry.md](speed-test/comparison/sentry.md)
- GlitchTip (Sentry-совместимый аналог): [speed-test/comparison/README.md](speed-test/comparison/README.md)
- Профили Lite / Pro / Pro+DuckDB: [speed-test/profiles.md](speed-test/profiles.md)

## Бенчмарки

```sh
make speed-test
```

Полный прогон ingest, pipeline, API и ресурсов сохраняется в [speed-test](speed-test/README.md): JSON, PNG-графики и сводка. Сравнение с GlitchTip — в [speed-test/comparison/README.md](speed-test/comparison/README.md).

Точечные замеры:

```sh
uv run python scripts/bench_ingest.py --url http://localhost:8000/api/1/envelope/ --key PUBLIC_KEY -n 10000 --concurrency 100
uv run python scripts/bench_pipeline.py --project 1 -n 10000 --batch 500
uv run python scripts/bench_api.py --issue-id 1 --event-id EVENT_ID -n 300 --concurrency 20
```

Запускайте на отдельном проекте/БД: benchmark пишет реальные события. Для ingest можно передать `--pid PID` локального API процесса. Stream lag и pending — `/metrics` с Bearer METRICS_TOKEN. Цели исходного ТЗ: 1500 RPS / p99 < 20 мс, 2000 EPS, RSS 100–150 МБ. Результаты нагрузки не измерены; приведённые цели не являются обещанием.

## Вне scope

Транзакции, spans, sessions/release health, logs, profiling, native crash symbolication, uptime, SSO, billing и merge issues не реализованы. Для неподдерживаемых envelope items — outcomes/drop. Фронтенд не входит в проект.
