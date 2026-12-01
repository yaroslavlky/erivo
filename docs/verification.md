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
- `uv run python -m compileall -q erivo migrations tests` — успешно.

## Не проверено

- Нагрузочные цели 1500 RPS / 2000 EPS / RSS не измерялись.
- Реальные Python/JS/Go/Java SDK и `sentry-cli` в этой сессии не запускались.
- Production-конфигурация reverse proxy, TLS, SSRF/egress и шифрование секретов каналов остаются задачами перед внешним трафиком.

## Lite profile (SQLite + fakeredis)

- `uv run python -m erivo run` с `DATABASE_URL=sqlite+aiosqlite:///...` и пустым `VALKEY_URL`: старт, `/health/ready`, регистрация, логин, организация, проект, ключ.
- Ingest через `/api/{project_id}/store/`: событие принято, issue создан, `/issues/`, `/issues/{id}/events/`, `/issues/{id}/stats/`, `/organizations/{org}/stats/` отвечают.
- Envelope с `transaction`, `log`, `check_in`, `user_report`: записи появились в telemetry API и monitors; user counts обновились фоновой задачей.
- `docker compose -f compose.lite.yaml -p erivo-lite up -d --build`: контейнер healthy, тот же smoke-сценарий прошёл внутри Docker.
- `make check` — успешно. `make integration` — 2 passed на PostgreSQL 17 + Valkey 8.
- `alembic check` на чистом PostgreSQL 17 после `upgrade head` — «No new upgrade operations detected».

## pg_duckdb

- `docker compose -f compose.yaml -f compose.analytics.yaml --profile single up` на `pgduckdb/pgduckdb:17-v1.2.2`: PostgreSQL healthy, `pg_duckdb` загружен, `erivo migrate` создаёт расширение и все таблицы.
- `ANALYTICS_ENGINE=duckdb`, `python -m erivo migrate`: расширение создано, схема на месте, `alembic check` без расхождений.
- Старт приложения с DuckDB, smoke ingest, issue, events, `/issues/{id}/stats/`, `/organizations/{org}/stats/`: 200. `EXPLAIN` подтверждает `Custom Scan (DuckDBScan)`.
- Ошибки JSONB при `force_execution` воспроизведены и устранены: под DuckDB уходят только запросы без JSONB-колонок.
- `make check` — 39 passed. `make integration` — 2 passed на PostgreSQL 17 + Valkey 8.

## Сравнение профилей

Скрипт `scripts/compare_profiles.py` запускает три профиля на одной машине, подаёт одинаковые 2000 событий и 100 запросов на эндпоинт. Аналитика: 300 000 строк `outcomes`, 60 000 групп в `GROUP BY`.

| Профиль | Ingest, req/s | Issues, rps | Issue detail, rps | Org stats, rps | Аналитика 300k, ms | RSS app, MiB | RSS БД, MiB | Данные, MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Lite (SQLite) | 706 | 254 | 459 | 432 | 274 | 200 | — | 77.5 |
| Pro (PostgreSQL + Valkey) | 653 | 409 | 470 | 421 | 234 | 193 | 130 | 65.2 |
| Pro + pg_duckdb | 679 | 412 | 499 | 199 | 141 | 193 | 236 | 65.3 |

Выводы по замерам:

- Ingest и обычные API-эндпоинты у Lite и Pro близки; на management API PostgreSQL заметно стабильнее по p99 списка issues.
- На 300k строк и 60k групп pg_duckdb ускоряет аналитический запрос примерно в 1.7 раза (234 → 141 ms), но добавляет ~100 MiB RSS PostgreSQL и замедляет маленький `/organizations/{org}/stats/` (421 → 199 rps), пока данных мало.
- pg_duckdb стоит включать, когда аналитических строк много; для маленьких инсталляций выгоднее обычный PostgreSQL. Lite остаётся самым простым и самым дешёвым по инфраструктуре.

Цифры получены на одной машине без ограничения CPU/RAM, это ориентир, а не SLA. Сырые результаты: `speed-test/profiles.json` и `speed-test/erivo-bench-*-api.json`.

## MCP

- `tests/test_mcp_shaping.py`, `tests/test_mcp_tools.py` — 10 passed: сжатие, PII, scope, write-gating, маппинг triage.
- In-process вызовы `MCPServer.call_tool` против заполненного стенда: `list_organizations`, `search_issues`, `get_issue_context`, `list_members`, `update_issue`.
- HTTP transport: `python -m erivo mcp --transport streamable-http` и официальный `mcp.Client` — 19 read-tools, вызовы вернули данные.
- Docker Lite + MCP: `docker compose -f compose.lite.yaml --profile ai up` — контейнер MCP поднялся, клиент получил организации, issues и контекст `APP-1`.
- `update_issue` меняет статус и возвращает issue; статус восстановлен после проверки.
- `make check` — 49 passed, pyright 0 errors.

## Триаж, trace explorer и настройки

- Issue merge проверен на SQLite и PostgreSQL: два issue сливаются в один, events/tags/buckets переносятся, счётчик становится 3.
- `GET /projects/{org}/{project}/transactions/summary/` на тестовых транзакциях вернул count, p50/p95/p99 и error rate.
- `GET /projects/{org}/{project}/traces/{trace_id}/` вернул все транзакции трейса и спаны.
- Поиск логов по тексту и периоду проверен через API; UI собирает запрос с query/level/period.
- UI настроек проекта: scrub email/IP, deny-ключи, localhost/noise-фильтры и glob-сообщения сохраняются в `settings`.
- `alembic check` на чистом PostgreSQL 17 — без расхождений.
- `make check` — 49 passed, pyright 0 errors. `make integration` — 3 passed, включая merge и trace summary.
- `npm run build` — frontend собран, `tsc --noEmit` без ошибок.

## Дашборд и views

- `GET /organizations/{org}/dashboard/` на тестовых данных вернул issues/events/transactions/logs/outcomes и p50/p95/p99.
- Создание, чтение и удаление `issue_views` проверено в integration-тесте.
- `make check` — 49 passed; `make integration` — 3 passed; Alembic check чистый; frontend build успешный.

## Ownership и metric alerts

- Integration-тест: правило `title` → assignee назначает оба новых issue; после merge назначение сохраняется.
- Metric alert с p95 > 100 на тестовом проекте создал outbox-событие `metric`.
- `make check` — 49 passed; `make integration` — 3 passed; Alembic check чистый; frontend build успешный.

## Replay и profiles

- Integration-тест отправляет `replay_event` и `replay_recording`: список содержит одну сессию, детали — два сегмента.
- `profile` сохраняется и читается через `/profiles/`.
- `alembic check` чистый; frontend build успешный.

## История доставок

- API и UI истории доставок собираются; `make check` и frontend build успешны.

## Replay player и profiles

- ReplaysPage собирается с `rrweb-player`; основной bundle отделён от replay chunk.
- ProfilesPage показывает top functions при наличии samples/stacks/frames, иначе raw payload.
- `npm run build` успешен: основной JS ~391 kB, replay chunk ~311 kB.

## trace_metric

- Integration-тест отправляет `trace_metric` item и проверяет `/metrics/` и `/metrics/summary/`.
- Alembic check чистый, frontend build успешный.

## Новый интерфейс и Lite-образ

- `npm run typecheck` и `npm run build` в `frontend` — успешно. Сборка лежит в `erivo/static`.
- Бэкенд отдаёт `/`, `/login`, `/o/demo/overview`, favicon и статику сборки; несуществующий файл с расширением возвращает `404`. API по-прежнему отвечает на `/api/0/...`, ingest — на `/api/{project_id}/envelope/`.
- Старый интерфейс `/demo/` и каталоги `frontend/`, `erivo/static` удалены.
- `Dockerfile` собирает фронтенд в стадии `node:24-alpine` и копирует результат в runtime. `compose.lite.yaml` поднимает `erivo:lite`, ждёт healthy и запускает `seed`.
- Проверено на чистом volume: `docker compose -f compose.lite.yaml up -d --build`; `erivo-app-1` healthy, `seed` завершился с кодом 0.
- Демо-стенд: 4 организации, 8 проектов в `demo`, 100+ issues, транзакции, логи, метрики, replays, profiles, uptime-мониторы, релизы, правила алертов, участники и общий дашборд. Логин: `demo@erivo.local / demo-password`.
- Алерты доставляются на `/webhook/alerts` (`ALLOW_PRIVATE_WEBHOOKS=true` в Lite), история доставок заполнена. Uptime-проверки идут без ошибок `lite_maintenance` после нормализации naive datetime из SQLite.
- `ruff format --check`, `ruff check`, `lint-imports`, `pyright` — без ошибок; unit-тесты — 50 passed.
- Не проверялось: сценарии в браузере (клики, формы, плеер replay) и `make integration` в этом прогоне.

## Нативная символикация

- `tests/test_native.py`: gcc-бинарник → SymCache → lookup функции `helper` и строки 2.
- End-to-end на Lite: загрузка ELF через `/debug-files/`, событие с `debug_meta.images` и `instruction_addr`; итоговый frame получил `function=helper`, `filename=...sample.c`, `lineno=2`.
- `make check` — 50 passed; integration — 3 passed; Alembic check чистый; frontend build успешный.

## Кастомные дашборды

- Integration-тест создаёт, читает и удаляет dashboard.
- `make check` — 50 passed; integration — 3 passed; Alembic check чистый; frontend build успешный.

## Flamegraph

- ProfilesPage собирает call tree и рендерит flamegraph; при отсутствии стандартных полей остаётся top-functions/raw JSON.
- frontend build успешный.

## Uptime monitors

- API CRUD и UI активных мониторов собираются; checker ограничен 50 мониторами за проход и пишет check-in.
- `make check` — 50 passed; integration — 3 passed; Alembic check чистый; frontend build успешный.
