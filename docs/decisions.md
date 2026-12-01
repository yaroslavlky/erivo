# Решения и отступления / backlog

Статус: **implementation draft**, не все критерии v1 выполнены. Порядок приёмки: сначала воспроизводимая установка и integration, затем совместимость, безопасность и нагрузка.

| Раздел ТЗ | Реализация / ограничения |
|---|---|
| 3, 7, 8 | Сырой Starlette endpoint, cache TTL single-flight, атомарный Lua dedup + XLEN + XADD; не отдельный SET NX (устраняет потерю между SET и XADD). На cache miss загрузчик SQL — исключение, прямо описанное в ТЗ. Квоты при включении требуют дополнительных Redis операций. Кэшированный XLEN refresh не реализован: атомарный XLEN надёжнее, O(1), требует замера. Legacy store декодирует только event_id. Фильтры glob по сырым данным приблизительны, IP exact, старые браузеры не реализованы. gzip/deflate/zstd ограничены; br API выдаёт результат порциями, возможен промежуточный аллок большого блока. Тело сначала ограниченно буферизуется. Нет аварийного MAXLEN намеренно (не терять unacked). |
| 9 | `event_receipts` в PostgreSQL + COPY во временную таблицу; durable dedup и для несохранённых событий, нет окна double count между commit и Redis done marker. Отдельный журнал занимает место, чистится порциями. Проекты блокируются в порядке id; исключает дубли issue, но ограничивает parallelism горячего проекта. COPY events, агрегаты на ключ, однако остаются SQL round trips на issue/tag/release и блоки short_id пока не выделяются. Нужен bulk rewrite и замер. HLL/frequency/SSE best effort после commit; при сбое Redis возможна потеря этих side effects. |
| 10 | Последнее исключение в цепочке; in-app фреймы предпочтительнее. Тесты на синтетических языковых структурах; оригинальный Python SDK envelope сохранён. Не идентично внутренней группировке Sentry. |
| 11 | Точный hourly sampling по фактически записанным событиям под блокировкой проекта, не Redis INCRBY — нет расхождения при rollback/перезапуске. Ценой дополнительного SQL. Глобальный partition retention реализован; проектное retention_days хранится, индивидуальная очистка не применяется. HLL ключи не очищаются вместе с issues. GC файлов, attachment download API и дисковый quota отсутствуют. |
| 12 | 4 канала, outbox, retry queue, frequency. Cooldown в Redis не атомарен с SQL; при падении в промежутке доставка может быть пропущена. Доставки at-least-once, внешний HTTP/SMTP не даёт exactly-once. Фильтры по агрегатам issue, а не конкретному событию; project-wide filters ограничены. Перед production ограничить SSRF/egress, зашифровать channel secrets, проверять настройки каналов, протестировать retry/crash recovery и убрать гонки defer. |
| 13, 20 | Основные маршруты и scoped auth, org membership, выдача DSN, issue search/keyset, events/tags/stats, SSE. DTO описаны Pydantic-схемами и отдаются через `response_model`. Пагинация не всех списков, stats_v2 не полная форма Sentry, API teams не реализован (таблицы есть). Приглашения выдаются токеном без SMTP. SSE отправляет batch с issue types; bearer требует fetch-based SSE client. |
| 14 | Legacy multipart, chunk-upload, ZIP manifest, Source Map v3 VLQ и debug ID/release/dist. Не поддержаны indexed maps, lookup нестандартных sourceMappingURL, полноценный state machine/асинхронная сборка и compressed chunks; требуется smoke CLI + изоляция artifact на уровне проектов. Ограничение bundle 128 МиБ; reverse proxy должен ограничивать multipart request. |
| 15 | Granian + uvloop по умолчанию, фабрика `create_app` и настраиваемое число API-воркеров. Для роли `all` один процесс, чтобы не дублировать pipeline и outbox. Procrastinate отдельный pool; миграция схемы очереди initial-only, upgrade её версий отдельная задача. |
| 16, 18, 22 | Проверены pure/core тесты и синтаксис, не проверены реальная DB, Docker, настоящие JS/Go/Java SDK и sentry-cli, полный lint/strict types. Не считать v1 готовой. |

## Дополнительные зависимости

redis-py: mature asyncio Redis/Valkey client; Brotli для протокола; cachetools LRU для fingerprint/source maps; boto3 для S3; httpx/aiosmtplib для каналов; python-multipart для API; prometheus-client для /metrics; Granian + uvloop — ASGI-сервер. structlog предусмотрен, JSON logging сейчас стандартной библиотекой. psutil для бенчмарков. Никаких Celery, Kafka, ClickHouse, Elasticsearch.

## P0 перед внешним трафиком

1. `uv lock && uv sync`, `make format`, устранить нарушения ruff/pyright/import-linter; улучшить типизацию и DTO. Проверить Alembic и очередь на актуальной версии Procrastinate. Зафиксировать lock.
2. Прогнать testcontainers + Python/JS SDK + sentry-cli, сценарии конкурентных worker, reclaim, XADD failure, poison event, sampling и regression. Разобрать любой сбой, не ослаблять проверки.
3. Обеспечить обработку временных сбоев БД/Redis без DLQ валидных событий, надёжный post-commit outbox для HLL/frequency, dedup outcomes flush и durable delivery state. Нужен мониторинг readiness worker.
4. Threat model: SSRF через webhooks, PII и секреты в payload/attachments, token scopes и межпроектная изоляция артефактов, лимиты multipart, XSS downstream UI, auth/cors, PII scrubbing, защита public ingress от abuse.
5. Измерить RPS, EPS, p50/p99, lag и RSS. Заменить per-key round trips в pipeline bulk SQL после профилирования. Доработать retention, GC orphan blobs/HLL и per-project settings.

## Рефакторинг: DI, ORM и слои

- Зависимости собираются через `dishka`: `AppProvider` создаёт engine, Redis, storage, буфер, сервисы и общий `httpx.AsyncClient`; `RequestProvider` отдаёт `AuthenticatedUser` в request-scope. FastAPI использует `DishkaRoute` и `FromDishka`.
- Транзакцией владеет сервис. `Database.transaction()` открывает одну сессию, сервис передаёт её короткоживущим репозиториям операции. Репозитории не живут в request-scope, чтобы не скрывать границы транзакции.
- Схема описана типизированными ORM-моделями. Обычные запросы идут через SQLAlchemy Core/ORM; `postgresql.insert(...).on_conflict_do_update` используется для upsert.
- Ручной SQL оставлен только в `pipeline/repository.py` (COPY и временная таблица receipt), `events/partitions.py` (DDL партиций и advisory lock) и health-check.
- `pydash` применяется для чтения вложенных настроек, `flatten`/`uniq` в символизации и `omit` при редактировании alert actions. Локальные стабы лежат в `typings/pydash`.
- `asyncio`: `TaskSupervisor` управляет именованными задачами и отменой; независимые I/O выполняются конкурентно; Redis-пайплайны сокращают round trips; блокирующие операции уходят в `asyncio.to_thread`.
- Inline-комментарии удалены. Оставлены один короткий docstring на модуль и объяснения в этой документации.

## Миграции

- Alembic настроен на `Base.metadata`; все модели регистрируются через `erivo/models.py`.
- Ревизии создаются стандартной командой `make migration m="..."` → `alembic revision --autogenerate`, имена файлов и revision id — как у Alembic по умолчанию, без ручных `0001`, `0002`.
- Начальная ревизия `bd903e897fae` сгенерирована из ORM. В неё вручную добавлены только вещи, которые не выражает autogenerate: расширение `pg_trgm`, партиции `events`, `STORAGE EXTERNAL` для payload и игнорирование дочерних партиций при `alembic check`.
- Для проверки расхождений схемы с моделями: `uv run alembic check` при поднятой БД.

## Ingest, PII и телеметрия

- Ingest принимает `event`, `attachment`, `transaction`, `session`, `check_in`, `log` и `user_report`; `profile` и неизвестные типы явно уходят в outcomes как unsupported. `sessions`-агрегаты принимаются, но пока не раскладываются в отдельные строки.
- `Scrubber` работает до zstd-сжатия и записи в PostgreSQL: маскируются секреты, заголовки, cookies, вложенные `vars`; email и IP удаляются при включённых настройках проекта `scrub`.
- `SecretBox` шифрует `secret`/`token` в `alert_rules.actions`; API отдаёт правила без секретов.
- Webhook по умолчанию запрещает private/loopback/link-local/metadata адреса. `ALLOW_PRIVATE_WEBHOOKS=true` нужен только для локального демо.
- Issue comments хранятся в `issue_comments`; транзакции, логи, check-in, user reports и сессии — в отдельном домене `telemetry`.
- Для Sentry `span_id` хранится как 16-hex строка, `trace_id` — UUID.


## Lite и Pro

Два профиля запуска используют одну кодовую базу и одни доменные сервисы, отличается только инфраструктура.

- **Lite** — один контейнер: Granian + SQLite + in-process `fakeredis`. `DATABASE_URL` начинается с `sqlite`, `VALKEY_URL` пустой, `SERVER_ROLE=all`. Схема создаётся через `Base.metadata.create_all`; Alembic и Procrastinate не запускаются. Worker один: `SERVER_WORKERS` игнорируется для SQLite. Compose: `compose.lite.yaml`.
- **Pro** — PostgreSQL + Valkey, несколько ролей (`api`, `worker`, `beat`, `all`), Alembic, Procrastinate, партиции и `COPY`. Compose: `compose.yaml`. `pg_duckdb` включается отдельным оверлеем и флагом.

Портируемость обеспечена небольшими адаптерами, а не раздвоением домена:

- `erivo/core/types.py` — JSON/UUID/BIGINT с вариантами для PostgreSQL и SQLite.
- `erivo/core/sql.py` — `insert_for`, `for_update`, `is_sqlite`; upsert и блокировки не протекают в сервисы.
- `erivo/core/valkey.py` — пустой `VALKEY_URL` даёт `fakeredis.aioredis.FakeRedis`; Streams и Lua проверены.
- SQLite получает функции `least`/`greatest` на connect, WAL, `synchronous=NORMAL`, `foreign_keys=ON` и `busy_timeout` через `timeout`.
- На SQLite нет партиций, `COPY`, `SKIP LOCKED` и Procrastinate. Pipeline пишет события обычным bulk insert с `ON CONFLICT DO NOTHING`; retention удаляет `events` напрямую.
- Lite-maintenance в процессе делает flush/drain outcomes, outbox и доставки алертов, frequency-правила, пересчёт user counts и retention.

`redislite` не используется: он поднимает отдельный старый процесс Redis без современных Streams. `fakeredis` работает в процессе и поддерживает нужные команды.

## pg_duckdb

`ANALYTICS_ENGINE=postgres|duckdb` включает аналитический движок. В режиме `duckdb` приложение на каждой аналитической сессии выполняет `SET LOCAL duckdb.force_execution = true`; сам DuckDB не запускается, расширение работает внутри процесса PostgreSQL.

- Образ: `pgduckdb/pgduckdb:17-v1.2.2`, `shared_preload_libraries=pg_duckdb`. Compose-оверлей: `compose.analytics.yaml`.
- `duckdb.max_memory` и `duckdb.threads` задаются параметрами PostgreSQL, а не на сессию: их нельзя менять после инициализации DuckDB в соединении.
- Расширение создаёт `python -m erivo migrate` до Alembic, в autocommit-соединении. `CREATE EXTENSION` нельзя смешивать с миграционной транзакцией: после него PostgreSQL перестаёт видеть обычные таблицы в той же транзакции.
- Аналитические сессии используются только там, где запрос не выбирает JSONB: `outcomes` и `issue_stat_buckets`. Проверка доступа выполняется отдельно в обычной сессии. `issues` и `projects` содержат JSONB, а pg_duckdb отдаёт его как `json`; asyncpg-декодер JSONB на таком ответе падает. Поэтому поиск issues остаётся на PostgreSQL.
- При `ANALYTICS_ENGINE=duckdb` приложение проверяет наличие расширения на старте и падает с понятной ошибкой, если его нет.
- На SQLite `ANALYTICS_ENGINE=duckdb` запрещён на уровне настроек.

## Frontend

- Интерфейс находится в `frontend/` и использует React 19, Rsbuild и shadcn/ui.
- Rsbuild собирает в `erivo/static`. Бэкенд монтирует каталог на `/` и отдаёт `index.html` на клиентские маршруты React Router; отсутствующий файл статики возвращает `404`.
- API вызывается с текущего origin (`PUBLIC_API_URL` пуст по умолчанию). В dev-режиме Rsbuild проксирует `/api` на `127.0.0.1:8000`.
- Dockerfile собирает фронтенд на стадии `node:24-alpine` и копирует готовую статику в runtime-образ.
- `compose.lite.yaml` содержит одноразовый сервис `seed`: после healthy `app` он наполняет стенд через management API (`seed_many` и `seed_telemetry`) и завершается. Повторный `up` добавляет ещё данные; чтобы начать с чистого листа, удалите volume.

## MCP

- `python -m erivo mcp` запускает отдельный процесс в том же образе. Он не подключается к БД и не использует backend-настройки: только `ERIVO_URL` и токен.
- Инструменты ходят в management API через `httpx`; авторизация — обычный Erivo API-токен. HTTP-клиент может присылать `Authorization` на каждый запрос, stdio использует `ERIVO_TOKEN`.
- `MCP_ORG` и `MCP_PROJECT` ограничивают все вызовы; write-tools не регистрируются при `MCP_ENABLE_WRITES=false`.
- `get_issue_context` собирает issue, теги, статистику, события, последний event, user reports и релиз параллельными запросами. Отдельный агрегирующий endpoint не нужен, пока latency приемлема.
- Ответы сжимаются в `erivo/mcp/shaping.py`: без сырого payload/attachment, стек до 30 фреймов, breadcrumbs до 50, лимит 256 KB; email/IP/заголовки запроса не отдаются.
- Встроенной LLM нет. Сервер отдаёт контекст, рассуждает клиентская модель. OAuth и multi-tenant hosted MCP оставлены на следующий этап.
- Пакет `mcp` (MIT) входит в основной образ, чтобы Lite и Pro использовали один Dockerfile. Lite по умолчанию остаётся одним контейнером; MCP включается профилем `ai`.

## Триаж и APM

- Issue merge разрешён только внутри одного проекта. Переносятся fingerprints, stat buckets, tags, events, comments и outbox; счётчики суммируются, user_count берётся как максимум, first/last seen пересчитываются. Fingerprint-кэш worker-а не инвалидируется принудительно: после удаления source issue кэш промахивается и перечитывает fingerprint, указывающий на target.
- Для трейсов добавлен индекс `transactions_trace` по `trace_id`. `GET /projects/{org}/{project}/traces/{trace_id}/` возвращает все транзакции трейса и спаны без payload. `GET .../transactions/summary/` считает p50/p95/p99 и error rate по последним 20k транзакциям за период; на Lite и Pro используется один и тот же Python-расчёт, без percentile-функций БД.
- Логи фильтруются по level, тексту сообщения и периоду. `ILIKE` работает и на PostgreSQL, и на SQLite через SQLAlchemy.
- Настройки проекта в UI теперь включают scrub email/IP, дополнительные ключи маскировки, фильтр localhost, шум браузеров и glob-правила сообщений. Scrubber по-прежнему читает вложенный `settings.scrub`, поэтому формат хранения не менялся.

## Дашборд и сохранённые представления

- `GET /organizations/{org}/dashboard/` собирает issues, events, transactions, logs и outcomes за период. Транзакционные p50/p95/p99 считаются в Python по последним 20k строкам, без percentile-функций БД.
- Дашборд не хранит агрегаты: для Lite и Pro это приемлемый компромисс, пока объёмы небольшие. При росте нужно вынести rollup-таблицы.
- `issue_views` хранит личные и общие сохранённые фильтры issues. Удалять может только владелец; чужие личные views не видны.
- MCP получил `get_dashboard`; сохранённые views пока доступны только через HTTP/UI.

## Ownership и metric alerts

- `ownership_rules` матчатся по transaction/path/culprit/title/tag. Правила применяются при создании нового issue: первое совпадение выставляет assigned_to. Повторные события назначение не меняют.
- Matcher `tag` использует формат `key:value`; значение и шаблон сравниваются через `fnmatch`.
- `AlertRule.kind="metric"` хранит `filters.metric` (`error_rate`, `p50_ms`, `p95_ms`, `p99_ms`, `transactions`), threshold и window_minutes. Проверка идёт раз в минуту в beat и в Lite-maintenance; cooldown — Redis NX.
- Metric alert создаёт outbox без issue_id; заголовок уведомления формируется из имени правила.

## Replay и profiles v1

- Ingest принимает `replay_event`, `replay_recording`, `profile`, `profile_chunk`. Это снимает прежнее отбрасывание этих типов и сохраняет сырые JSON-сегменты.
- `replay_segments` хранит сегменты по `(project_id, replay_id, segment_id, kind)`. `profiles` хранит один payload на profile event.
- API отдаёт список replay-сессий с числом сегментов, детали сегментов, список профилей и сырой payload профиля.
- UI Replays/Profiles — v1: список и JSON-просмотр. Нет rrweb-плеера и flamegraph; это следующий слой поверх уже сохранённых данных.
- Retention для replay/profiles пока не выделен: таблицы попадают под общую очистку в следующих миграциях. Это осознанный технический долг.

## История доставок алертов

- `AlertDelivery` уже хранил статус, попытки и ошибку, но не был доступен наружу. Добавлен `GET /projects/{org}/{project}/deliveries/` и панель в UI.
- MCP-инструмент `list_alert_deliveries` отдаёт историю доставок агенту для диагностики «почему алерт не пришёл».

## Replay player и top functions

- ReplaysPage использует `rrweb-player` для сегментов `replay_recording`. Плеер вынесен в lazy-loaded chunk, чтобы не увеличивать основной bundle.
- Если в сегментах нет rrweb events, UI показывает JSON.
- ProfilesPage извлекает `samples/stacks/frames` из стандартного profile payload и показывает top-20 функций по числу сэмплов. Если формат не совпадает, остаётся raw JSON.

## trace_metric

- Ingest принимает `trace_metric` по стабильному Sentry-формату: `{"items":[...]}`, типы counter/gauge/distribution, typed attributes.
- Точки складываются в `metric_points`; scrubber применяется к attributes до записи.
- API: список точек и summary по name (count/sum/avg/min/max/p50/p95). Summary считается в Python по последним 20k точкам за период.
- UI Metrics показывает summary и последние точки. MCP: `list_metrics`, `get_metric_summary`.

## Нативная символикация

- Для DIF используется Python-обёртка `symbolic` (MIT, Rust Symbolic). Загруженный ELF/PDB/Breakpad/PE-файл превращается в SymCache в thread pool, SymCache хранится в FileStorage.
- `debug_files` хранит project/debug_id/arch/file_format/storage_key/size. API: upload/list/delete в `/projects/{org}/{project}/debug-files/`.
- Pipeline проверяет `instruction_addr` и `debug_meta.images` до JavaScript-символикации. `ObjectLookup` находит образ по адресу, `SymCache.lookup` заполняет function/filename/lineno.
- Ошибки символикации не роняют событие: инкрементится `erivo_native_symbolication_errors_total`, payload остаётся исходным.
- Поддержан формат ELF (проверено на скомпилированном C-бинарнике); PDB/Breakpad/PE обрабатываются тем же Symbolic, но реальными файлами на стенде не проверялись.

## Кастомные дашборды

- `dashboards` хранит имя, widgets JSON, владельца и признак shared. API CRUD в `/organizations/{org}/dashboards/`.
- Widgets: issues, events, transactions, p50/p95/p99, logs, outcomes, metric. Значения считаются на клиенте из `/dashboard/` и `/metrics/summary/`; отдельного агрегатора нет.
- Страница Dashboards позволяет создать доску, добавить/удалить виджеты и переключаться между сохранёнными досками.

## Flamegraph

- ProfilesPage строит call tree из samples/stacks/frames и рисует SVG-подобные полосы по глубине и доле сэмплов. Это не канонический differential flamegraph, но позволяет видеть горячие пути без внешнего viewer.

## Uptime monitors

- `uptime_monitors` задаёт активные HTTP-проверки. Checker раз в минуту (beat/Lite-maintenance) проверяет только due-мониторы, делает GET и пишет `CheckIn` со status/duration.
- URL проходит через `ensure_public_url`; private/loopback блокируются, если не включён `ALLOW_PRIVATE_WEBHOOKS`.
- UI Uptime показывает активные мониторы, их последний статус и историю check-in.
