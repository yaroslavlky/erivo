# Архитектура Erivo

Документ описывает устройство текущей реализации, границы ответственности, эксплуатационные профили и известные ограничения. Требования к продукту собраны в [спецификации](specification.md). Код и миграции остаются источником точных контрактов.

## Контекст и процессы

```mermaid
flowchart LR
    SDK["Приложения с Sentry SDK"] -->|envelope / store| API["API · Granian / FastAPI"]
    Browser["Браузер · React"] -->|management API / SSE| API
    Agent["AI-клиент"] -->|MCP| MCP["Отдельный MCP-процесс"]
    MCP -->|HTTP + API-токен| API
    API -->|приём| Stream[("Valkey Streams")]
    API -->|чтение и управление| DB[("PostgreSQL")]
    Worker["Worker · pipeline"] -->|consumer group| Stream
    Worker -->|транзакции| DB
    Worker -->|вложения, символы| Files[("Local / S3")]
    Beat["Beat · Procrastinate"] -->|периодические задачи| DB
    Worker -->|алерты| External["SMTP / webhook / Slack / Telegram"]
    Beat -->|uptime HTTP| Targets["Проверяемые сервисы"]
```

Команда `python -m erivo run` выбирает роль по `SERVER_ROLE`. API запускает Granian с FastAPI, worker обрабатывает поток и очередь уведомлений, beat выполняет периодические задачи. `all` объединяет обязанности в одном процессе. Приложение использует asyncio, uvloop и общий HTTP-клиент. DI-контейнер Dishka создаёт зависимости уровня приложения и запроса, `TaskSupervisor` управляет фоновыми задачами и их остановкой.

## Карта репозитория и слои

| Путь | Ответственность |
| --- | --- |
| `erivo/runners/` | CLI, фабрика API, роли и миграции |
| `erivo/core/` | настройки, DI, подключение к БД и Valkey, шифрование, адаптеры SQL |
| `erivo/api/` | общие зависимости, ошибки, cursor pagination и Live SSE |
| `erivo/domains/ingest/` | приём протокола, ключи, лимиты, framing и поток |
| `erivo/domains/pipeline/` | нормализация, группировка, scrub, символикация и сохранение |
| `erivo/domains/{identity,organizations,projects}/` | пользователи, токены, организации, роли, проекты и ключи |
| `erivo/domains/{issues,events}/` | ошибки, события, поиск, комментарии, файлы и хранение |
| `erivo/domains/{telemetry,releases,dashboard,alerts,outcomes}/` | телеметрия, релизы, аналитика, уведомления и результаты приёма |
| `erivo/tasks/` | задачи Procrastinate |
| `erivo/mcp/` | MCP-сервер и клиент management API |
| `frontend/` | React SPA, типизированный API-клиент, локализация и компоненты |
| `migrations/`, `tests/`, `scripts/` | Alembic, проверки, seed и бенчмарки |

Контроллер проверяет и преобразует вход, сервис управляет сценарием и транзакцией, репозиторий выполняет SQL. `erivo/core/container.py` связывает зависимости. Ingest отделён от SQL import-linter контрактом, а загрузчик ключей работает за интерфейсом cache/loader.

```mermaid
flowchart TD
    HTTP["HTTP"] --> C["Controller / Pydantic DTO"]
    C --> S["Domain service"]
    S --> T["Database.transaction()"]
    T --> R["Repository · SQLAlchemy"]
    R --> D[("База данных")]
    S --> IO["Redis / storage / HTTP"]
    DI["Dishka · app и request scope"] -.-> C
    DI -.-> S
```

## Ingest и граница подтверждения

```mermaid
sequenceDiagram
    participant SDK
    participant API as Ingest controller
    participant Cache as Key cache / loader
    participant VK as Valkey Stream
    participant W as Pipeline worker
    participant DB as PostgreSQL / SQLite
    SDK->>API: Envelope / legacy store
    API->>API: Размер, декомпрессия, framing
    API->>Cache: Проверка DSN и настроек проекта
    Note over Cache,DB: При cache miss loader читает настройки из БД
    API->>API: Rate limit, квоты, фильтры
    API->>VK: Lua: dedup + проверка XLEN + XADD
    VK-->>API: Принято / дубликат / буфер заполнен
    API-->>SDK: 200 / 429 / 503
    W->>VK: XREADGROUP / reclaim pending
    W->>W: Нормализация, scrub, символикация
    W->>DB: Receipt, issue, агрегаты, payload и telemetry
    DB-->>W: Commit
    W->>VK: XACK + XDEL
```

`IngestController` читает ограниченное тело, разбирает заголовки envelope и проверяет публичный ключ. Пределы по умолчанию — 20 МиБ envelope, 1 МиБ event и 20 МиБ attachment. Декомпрессия поддерживает gzip, deflate, Brotli и zstd. Raw endpoint не импортирует SQL и не разбирает JSON события за исключениями из спецификации.

`EventBuffer` использует поток `ingest:events`, группу `pipeline` и `ingest:dead`. Lua-операция объединяет dedup, проверку длины и XADD, ключ дедупликации живёт 600 секунд. Hard limit защищает буфер. События не обрезаются аварийным MAXLEN. Worker периодически забирает pending через reclaim. После двух ошибок batch делится пополам, одиночный неуспешный элемент попадает в dead-letter. Значение `PIPELINE_MAX_DELIVERIES` ограничивает повторные доставки при reclaim.

HTTP 200 подтверждает постановку в буфер. Redis/Valkey и его конфигурация определяют долговечность уже принятого пакета. В Pro Compose включает AOF с `appendfsync everysec`. При переносе в dead-letter запись исходного потока подтверждается после сохранения в dead-letter, без commit события в БД. Дополнительные сбои и недоставленные post-commit эффекты перечислены ниже.

## Pipeline и состояние данных

```mermaid
flowchart TD
    E["Batch из Stream"] --> P["Настройки проектов и Scrubber"]
    P --> A["Attachment → Local / S3"]
    P --> N["Event → символикация → normalize → fingerprint"]
    P --> T["Telemetry → модели"]
    N --> TX
    A --> TX
    T --> TX
    subgraph TX["Транзакция БД"]
        Lock["Блокировка проектов"] --> Receipt["event_receipts · дедупликация"]
        Receipt --> Group["Issues, ownership, регрессии"]
        Group --> Agg["Счётчики, теги, buckets, outbox"]
        Agg --> Store["Sampling и сохранение payload"]
        Store --> Rows["Releases, attachments, telemetry"]
    end
    TX -->|commit| Side["HLL, частоты и Live Pub/Sub"]
    Side --> Ack["ACK + удаление из Stream"]
```

Подготовка выполняется до транзакции. Вложения записываются под ключом с SHA-256, для ошибок выполняются символикация и нормализация. Ресурсоёмкая обработка и файловый I/O выносятся из event loop. В транзакции проекты блокируются в согласованном порядке. Receipt резервирует event до изменения агрегатов, fingerprint связывает событие с issue, затем обновляются счётчики, hourly buckets, теги, релизы и alert outbox. Полные payload отбираются по почасовому лимиту, агрегаты учитывают и несохранённые события.

Группировка берёт последнее исключение в цепочке и выбирает in-app кадры, если они присутствуют. Имя модуля и функции нормализуется, включая удаление хэша сборки. Исключения без стека и текстовые сообщения группируются по нормализованному тексту. Пользовательский fingerprint может включать `{{ default }}`.

PostgreSQL использует временную таблицу и COPY для событий. В SQLite используется bulk insert с `ON CONFLICT DO NOTHING`. После commit обновляются HyperLogLog пользователей, частотные ключи и Pub/Sub, а затем поток подтверждается. Эти эффекты best effort: исключение логируется, но не откатывает уже завершённую транзакцию. Файлы могут остаться без ссылки при последующем сбое транзакции.

```mermaid
erDiagram
    ORGANIZATION ||--o{ PROJECT : contains
    ORGANIZATION ||--o{ MEMBERSHIP : has
    USER ||--o{ MEMBERSHIP : joins
    PROJECT ||--o{ PROJECT_KEY : receives
    PROJECT ||--o{ ISSUE : groups
    ISSUE ||--o{ EVENT : stores
    ISSUE ||--o{ ISSUE_STAT_BUCKET : counts
    ISSUE ||--o{ ISSUE_TAG_VALUE : indexes
    ISSUE ||--o{ COMMENT : discusses
    PROJECT ||--o{ TRANSACTION : records
    PROJECT ||--o{ LOG_RECORD : records
    PROJECT ||--o{ METRIC_POINT : records
    PROJECT ||--o{ REPLAY_SEGMENT : records
    PROJECT ||--o{ PROFILE_RECORD : records
    PROJECT ||--o{ ALERT_RULE : defines
    ALERT_RULE ||--o{ ALERT_DELIVERY : schedules
    ORGANIZATION ||--o{ DASHBOARD : owns
```

Схематичные связи отражают основные области данных, полный состав полей и ограничений задан ORM-моделями и миграциями. `trace_id` связывает транзакции и логи, `span_id` хранится как 16-символьная hex-строка. Payload событий сжимается zstd. PostgreSQL разбивает таблицу событий на дневные партиции, SQLite хранит обычную таблицу.

## Символикация и релизы

Для JavaScript загружаются release files и artifact bundles с source maps. Pipeline использует debug ID или release/dist и кэш разобранных карт. Нативные debug files обрабатываются библиотекой Symbolic, SymCache размещается в FileStorage. В API доступны загрузка и список debug files. Ошибка символикации логируется и учитывается метрикой, исходное событие продолжает обработку.

Chunk upload проверяет SHA-1 частей, сборка bundle синхронная. Indexed source maps, сжатые multipart chunks и полная state machine assemble не реализованы. Реальная совместимость отдельных версий sentry-cli требует end-to-end проверки.

## Алерты и фоновые задачи

```mermaid
flowchart LR
    Event["Создание / регрессия issue"] --> Outbox[("Alert outbox")]
    Periodic["Beat / Lite maintenance"] --> Frequency["Проверка частоты и метрик"]
    Frequency --> Outbox
    Outbox --> Dispatch["Dispatcher"]
    Dispatch --> Delivery[("AlertDelivery")]
    Delivery --> Queue["Procrastinate / Lite drain"]
    Queue --> Channel["SMTP / webhook / Slack / Telegram"]
    Channel --> History["Статус, попытки, ошибка"]
```

Правила фильтруют данные, проверяют cooldown и создают доставки. Pro использует очереди Procrastinate с PostgreSQL connector. В Lite maintenance периодически выполняет drain outcomes и outbox, проверку частоты, метрик и uptime, пересчёт пользователей и retention. Uptime checker выбирает due-мониторы, проверяет URL и записывает check-in.

Доставка внешнему сервису at-least-once. Cooldown в Valkey и запись в SQL не составляют общей транзакции. URL webhook и uptime проходят сетевую проверку, в Lite demo `ALLOW_PRIVATE_WEBHOOKS=true` позволяет локальные адреса.

## Профили развёртывания

| | Lite | Pro | Pro с аналитикой |
| --- | --- | --- | --- |
| Процессы | Один `all` | `api`, `worker`, `beat`, либо `all` | Те же роли |
| Хранение | SQLite и файловый каталог | PostgreSQL, локальное или S3 | PostgreSQL с pg_duckdb |
| Буфер | In-process fakeredis | Valkey Streams | Valkey Streams |
| Схема | `create_all` | Alembic и Procrastinate | Alembic, расширение pg_duckdb |
| Сборка | `compose.lite.yaml` | `compose.yaml` | `compose.analytics.yaml` |

Lite предназначен для локального или небольшого развёртывания. In-process fakeredis не сохраняет поток при перезапуске процесса. SQLite использует WAL, foreign keys и busy timeout, без партиций, COPY, SKIP LOCKED и Procrastinate. Lite запускается с одним worker-процессом.

В Pro миграции применяются отдельным сервисом до запуска ролей. В режиме `ANALYTICS_ENGINE=duckdb` аналитические сессии используют расширение внутри PostgreSQL. Для JSONB-запросов сохраняется обычная PostgreSQL-сессия. DuckDB не поддерживается с SQLite.

Основные параметры собраны в `erivo/core/settings.py` и `.env.example`.

| Группа | Настройки |
| --- | --- |
| Процессы и доступ | `SERVER_ROLE`, `SERVER_WORKERS`, `SECRET_KEY`, `PUBLIC_URL`, `FRONTEND_ORIGINS`, `ENABLE_USER_REGISTRATION` |
| Инфраструктура | `DATABASE_URL`, `DB_POOL_SIZE`, `VALKEY_URL`, `ANALYTICS_ENGINE` |
| Файлы и уведомления | `FILE_STORAGE`, `FILE_STORAGE_PATH`, `S3_*`, `EMAIL_URL`, `ALLOW_PRIVATE_WEBHOOKS` |
| Приём | `INGEST_MAX_*`, `INGEST_BUFFER_HIGH_WATERMARK`, `INGEST_BUFFER_HARD_MAXLEN` |
| Обработка | `PIPELINE_BATCH_SIZE`, `PIPELINE_BATCH_MAX_WAIT_MS`, `PIPELINE_MAX_DELIVERIES`, `FINGERPRINT_CACHE_SIZE` |
| Хранение | `STORE_PER_ISSUE_HOURLY`, `TAG_VALUES_PER_KEY_CAP`, `EVENT_RETENTION_DAYS`, `ISSUE_RETENTION_DAYS`, `PARTITION_AHEAD_DAYS` |

## API, Live и фронтенд

Management API определён контроллерами доменов, Pydantic-схемами и генерируемым OpenAPI. Списки issues, logs, transactions, replays и profiles используют cursor pagination с `Link`. Полная совместимость всех endpoint и сортировок Sentry не заявляется. Live API подписывается на Valkey Pub/Sub и отправляет пачки обновлений по SSE.

```mermaid
flowchart LR
    User["Пользователь"] --> Router["React Router · страницы"]
    Router --> UI["Блоки и компоненты · shadcn / registry"]
    UI --> Query["TanStack Query"]
    Query --> Client["openapi-fetch · сгенерированные типы"]
    Client --> API["Management API"]
    API --> Query
    API --> SSE["SSE Live"]
    SSE --> Router
```

Исходники SPA находятся в `frontend/src`. Маршруты организованы по организации и проекту. URL хранит фильтры, курсоры и выбранные объекты. Компоненты используют Shiki для кода, Recharts для графиков, registry-компоненты для trace waterfall и flamegraph, а также лениво загружаемый rrweb-player. Сборка Rsbuild попадает в `erivo/static`, FastAPI раздаёт SPA и обрабатывает прямые клиентские маршруты. В разработке `/api` проксируется на порт 8000, `PUBLIC_API_URL` позволяет указать другой origin.

## MCP

```mermaid
sequenceDiagram
    participant Agent as MCP-клиент
    participant MCP as Erivo MCP
    participant API as Management API
    participant DB as База
    Agent->>MCP: Tool call + Bearer token
    MCP->>MCP: MCP_ORG / MCP_PROJECT
    MCP->>API: HTTP с API-токеном
    API->>API: Проверка пользователя, scopes и членства
    API->>DB: Разрешённый запрос
    DB-->>API: Данные
    API-->>MCP: DTO
    MCP-->>Agent: Ограниченный контекст
```

MCP — отдельный процесс, использующий `ERIVO_URL` и `ERIVO_TOKEN`, либо Bearer из HTTP-запроса. Поддерживаются stdio, streamable HTTP и SSE. `MCP_ORG` и `MCP_PROJECT` ограничивают контекст, `MCP_ENABLE_WRITES=false` выключает регистрацию инструментов записи. `get_issue_context` агрегирует данные несколькими HTTP-запросами, ограничивает объём и исключает raw payload и вложения.

Сначала поднимите профиль single, затем создайте токен и запустите MCP:

```sh
docker compose --profile single up -d --build all
docker compose --profile single exec all python -m erivo create-token \
  --email admin@example.com --name mcp \
  --scopes org:read,project:read,project:releases,event:read,event:write
MCP_TOKEN='<token>' MCP_ORG=demo \
  docker compose --profile single --profile ai up -d --build all mcp
```

Для Lite используется `docker compose -f compose.lite.yaml exec app ...` и запуск профиля `ai`. HTTP endpoint доступен на `http://127.0.0.1:8001/mcp`. Клиент передаёт `Authorization: Bearer <token>`:

```json
{
  "mcpServers": {
    "erivo": {
      "url": "http://127.0.0.1:8001/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

Для Claude Code используется `claude mcp add --transport http erivo http://127.0.0.1:8001/mcp --header "Authorization: Bearer <token>"`. Stdio запускается командой `python -m erivo mcp --transport stdio` с `ERIVO_URL`, `ERIVO_TOKEN` и при необходимости `MCP_ORG`. Инструменты записи также требуют соответствующих scopes в API. Телеметрия является недоверенным содержимым.

## Безопасность и хранение

Аутентификация управления использует Bearer-сессии и API-токены, membership и scopes проверяются на стороне API. Пароли хэшируются Argon2, токены хранятся в хэшированном виде. Секреты alert actions шифруются `SecretBox`, ответы API возвращают признаки наличия, а не значения. Scrubber маскирует секреты до сохранения, правила PII настраиваются на проект.

Вложения и SymCache хранятся через асинхронный интерфейс FileStorage с локальным и S3-адаптерами. Для доступа к файловой системе и boto3 используется thread offloading. Локальные файлы и volume БД требуют отдельной стратегии резервного копирования.

## Проверка и открытые ограничения

Последний зафиксированный прогон перед консолидацией документации включал `make check` с 51 unit-тестом, `make integration` с 3 тестами PostgreSQL и Valkey, `npm run typecheck`, `npm run build` и Docker build. Проверены SPA-маршруты, отдельные браузерные сценарии, cursor pagination и сохранение реквизитов каналов. Это результаты конкретного окружения, а не непрерывная гарантия для последующих изменений. Для повторной проверки используйте команды из [README](../README.md).

Ранее на одной машине без ограничений CPU/RAM скрипт `scripts/compare_profiles.py` сравнил профили на 2000 событиях и аналитическом запросе по 300 тысячам строк. В том прогоне ingest составлял 706 req/s для Lite, 653 для Pro и 679 для Pro с pg_duckdb. Аналитический запрос выполнялся за 274, 234 и 141 мс соответственно. Эти результаты отражают конкретную конфигурацию и не подтверждают нагрузочные цели.

Задачи, которые нельзя считать закрытыми только по этим прогонам:

- Нагрузочные цели исходного ТЗ 1500 RPS / 2000 EPS и устойчивое потребление памяти требуют отдельного замера.
- Реальные версии SDK JavaScript, Go, Java и sentry-cli требуют полноценного smoke/end-to-end прогона. PDB, PE и Breakpad не проверены реальными файлами, ELF проверен.
- Полный Sentry API, stats_v2, teams API и все варианты pagination не реализованы. Приглашение выдаётся токеном без SMTP-рассылки.
- Retention по настройке каждого проекта, отдельная очистка replay/profile, GC файлов и HLL ещё требуют доработки.
- Post-commit HLL, frequency и Pub/Sub best effort. Cooldown алертов не атомарен с транзакцией БД. Нужны проверки crash recovery, reclaim и сбоев внешних сервисов.
- Атрибуты source maps и artifact bundles поддерживаются частично. Нужны проверки изоляции и совместимости конкретного CLI.
- Статистика транзакций и метрик рассчитывается по ограниченному набору последних 20 тысяч записей, а не по произвольному полному объёму.
- Перед внешней эксплуатацией требуется проверить настройки доверия, egress, PII, лимиты на reverse proxy, безопасную ротацию секретов и изоляцию арендаторов.
