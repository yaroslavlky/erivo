# Erivo

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/assets/svg/erivo-logo-horizontal-white.svg">
  <img src="design/assets/svg/erivo-logo-horizontal-black.svg" alt="Логотип Erivo" width="300">
</picture>

**Sentry-совместимый error tracking и observability, который живёт у вас.**

**Open source. Бесплатно. Self-hosted. Без платы за события, места и пользователей.**

Erivo принимает ошибки, транзакции, логи, метрики, replay-сегменты, профили и check-in от официальных Sentry SDK. Достаточно поменять DSN: код приложения остаётся прежним, а данные, инфраструктура и бюджет переходят под ваш контроль.

В одном продукте: issues и триаж, поиск, алерты, релизы и source maps, APM, логи, метрики, session replay, профили, uptime, дашборды и MCP для AI-агентов.

[Быстрый старт](#быстрый-старт) · [Возможности](#возможности) · [UI](#что-видно-в-ui) · [Профили](#lite-pro-и-duckdb) · [Бенчмарки](#производительность) · [Ограничения](#статус-и-ограничения)

## Почему Erivo

- **Не нужно переписывать приложение.** Работают SDK, которые говорят на Sentry Envelope: Python, JavaScript, Go, Java и другие. Меняется только DSN.
- **Не нужно платить за каждое событие.** Нет биллинга, тарифов и квот вендора. Технические лимиты вы задаёте сами.
- **Данные остаются у вас.** PostgreSQL, Valkey и файловое хранилище в вашей инфраструктуре. Erivo не отправляет телеметрию о себе.
- **Не нужен кластер из десятков контейнеров.** Lite поднимается одним контейнером на SQLite. Pro — это приложение, PostgreSQL и Valkey.
- **Это не чёрный ящик.** Python 3.13, FastAPI, SQLAlchemy, понятная схема и миграции. Код можно доработать под свою команду.
- **Готов к AI-агентам.** MCP-сервер отдаёт Cursor, Claude Code и другим клиентам issues, трейсы, логи, релизы и дашборды.

## Быстрый старт

### Lite: один контейнер

```sh
docker compose -f compose.lite.yaml up -d --build
```

UI: `http://localhost:8000/`. Готовый демо-стенд наполняется автоматически при первом старте:

```text
demo@erivo.local / demo-password
```

Регистрация в Lite включена по умолчанию.

Lite — это Granian, SQLite и in-process `fakeredis` в одном контейнере. Хороший вариант для локальной разработки, небольшой команды и VPS на 1 ГБ RAM.

### Pro: PostgreSQL + Valkey

```sh
cp .env.example .env
# Задайте SECRET_KEY, PUBLIC_URL и POSTGRES_PASSWORD.
docker compose up -d --build
docker compose exec api python -m erivo create-user --email admin@example.com
```

UI: `http://localhost:8000/`. Compose поднимает `api`, `worker`, `beat`, PostgreSQL и Valkey; миграции применяются до старта ролей.

Один процесс для всего:

```sh
docker compose --profile single up -d --build all
```

### Подключите Sentry SDK

DSN лежит в ответе создания проекта (`keys[0].dsn.public`) и в настройках проекта в UI.

Python:

```python
import sentry_sdk

sentry_sdk.init(dsn="http://PUBLIC_KEY@localhost:8000/1", release="app@1")
sentry_sdk.capture_message("Demo error")
sentry_sdk.flush(timeout=5)
```

JavaScript:

```js
import * as Sentry from "@sentry/browser";

Sentry.init({ dsn: "http://PUBLIC_KEY@localhost:8000/1", release: "app@1" });
Sentry.captureException(new Error("Demo error"));
```

Больше про API и OpenAPI: `http://localhost:8000/docs`.

## Возможности

### Приём событий: Sentry SDK без миграции

Erivo понимает Sentry Envelope и legacy store-формат:

- Endpoint'ы `/api/{project_id}/envelope/`, `/api/{project_id}/store/` и `/api/{project_id}/security/`.
- Сжатие `gzip`, `deflate`, `br` и `zstd` с жёсткими лимитами распакованного тела.
- `event`, `attachment`, `transaction`, `session`, `check_in`, `log`, `user_report`, `replay_event`, `replay_recording`, `profile`, `profile_chunk`, `trace_metric`.
- Неизвестные и пока не поддержанные типы не ломают SDK: они принимаются и учитываются в outcomes.
- Ответ `200` только после подтверждённой записи в буфер. Ingest не ходит в PostgreSQL.
- At-least-once доставка, durable receipts, защита от повторного счёта, dead-letter для событий-отравителей.
- Backpressure: `503` при переполнении буфера, `429` с `Retry-After` и `X-Sentry-Rate-Limits` при лимитах.
- Лимиты на ключ проекта: token bucket, дневная и месячная квота, spike protection.
- Outcomes: `accepted`, `filtered`, `rate_limited`, `dropped`, `invalid` с причинами.

### Ошибки, группировка и триаж

- Группировка в issues по fingerprint: клиентский fingerprint, исключения со stacktrace, исключения без stacktrace, сообщения.
- Стабильные issues: номер строки и версия бандла не создают новую группу.
- Stack trace, breadcrumbs, tags, user, request, release, environment, platform, вложения.
- Статусы `unresolved`, `resolved`, `ignored`, назначение исполнителя, комментарии, user reports.
- Массовое изменение статуса, массовое удаление, слияние issues внутри проекта.
- Регрессии: resolved issue автоматически открывается при новом событии, ignored не открывается, но события считаются.
- Сохранённые views: личные и общие фильтры.
- Sampling при шторме: по умолчанию 25 полных payload на issue в час, остальные события увеличивают счётчики, теги и часовые бакеты. Счётчики остаются точными.
- Payload сжимается Zstd; в Pro хранится в ежедневных партициях PostgreSQL. Retention настраивается.

### Поиск как в Sentry

Поиск по issues поддерживает привычный синтаксис:

```text
is:unresolved level:error release:app@1.2 environment:production assigned:me has:user
browser:"Chrome 120" !tag:canary payment*
```

- Фильтры по проекту, окружению, периоду, статусу, уровню, релизу, платформе, исполнителю и тегам.
- Отрицание через `!`, кавычки, маски `*`.
- Свободный текст ищется по title и culprit через `pg_trgm` и GIN.
- Курсорная пагинация в формате Sentry: заголовок `Link`, без offset.

### Live-обновления

- SSE-поток `/api/stream/{org}/`.
- События `issue.created`, `issue.updated` и сводки поступивших событий.
- Один общий подписчик Valkey Pub/Sub на процесс, а не на каждого клиента.
- Страница Live показывает новые и изменённые issues в реальном времени.

### Алерты и ownership

- Правила `new_issue`, `regression`, `event_frequency` и `metric`.
- Фильтры по окружению, уровню и тегам.
- Метрические алерты по `error_rate`, `p50`, `p95`, `p99` и числу транзакций.
- Cooldown на пару «правило + issue», чтобы не заваливать канал.
- Каналы: email (SMTP), webhook, Slack, Telegram.
- Webhook подписывается HMAC-SHA256, доставки ретраятся с экспоненциальной паузой.
- История доставок: статус, попытки, ошибка, payload.
- Ownership-правила по transaction, path, culprit, title и tag автоматически назначают исполнителя нового issue.

### Релизы, source maps и символы

- Создание, просмотр, обновление и завершение релизов, привязка к проектам.
- Коммиты и suspect commits для GitHub и GitLab.
- Загрузка файлов релиза старым multipart-способом.
- Chunk-upload и artifact bundles в формате, который использует sentry-cli.
- Символикация JavaScript source maps: Source Map v3, VLQ, `sourcesContent`, кэш разобранных карт.
- Нативная символикация через `symbolic`: ELF, PDB, Breakpad и PE, SymCache в файловом хранилище.
- Debug files: upload, list, delete.
- Сбой символикации не теряет событие: payload сохраняется с исходными фреймами, ошибка уходит в метрики.

Для CI создайте API-токен и направьте `sentry-cli` на Erivo:

```sh
docker compose exec api python -m erivo create-token \
  --email admin@example.com --name ci \
  --scopes org:read,project:read,project:releases

export SENTRY_URL=http://localhost:8000
export SENTRY_AUTH_TOKEN=TOKEN_FROM_RESPONSE
export SENTRY_ORG=demo
export SENTRY_PROJECT=app
```

Роуты релизов, chunk-upload и artifact bundle уже реализованы; полный end-to-end smoke с конкретной версией `sentry-cli` — в чек-листе перед продакшеном.

### APM: транзакции, спаны и трейсы

- Приём `transaction` из Sentry SDK: name, op, status, duration, tags, measurements, spans.
- Список транзакций и детальная карточка со спанами и payload.
- Trace explorer: все транзакции одного trace, общая длительность, количество транзакций.
- Сводка p50/p95/p99 и error rate по проекту, релизу и окружению.
- Разбивка по именам транзакций.
- Performance-панель на дашборде.

### Логи

- Приём структурированных `log`-событий.
- Фильтры по уровню, тексту и периоду.
- Связь с trace_id и span_id.
- Scrubber применяется до записи.

### Метрики

- Приём `trace_metric` в стабильном Sentry-формате.
- Типы `counter`, `gauge`, `distribution`.
- Summary по имени: count, sum, avg, min, max, p50, p95.
- Список последних точек с фильтром по имени и периоду.
- Метрики доступны в UI и через MCP.

### Session Replay

- Приём `replay_event` и `replay_recording`.
- Список replay-сессий: первое и последнее событие, число сегментов.
- Просмотр сегментов и rrweb-плеер для recording-сегментов.
- Если rrweb-событий нет, показывается JSON, а не пустой экран.
- Плеер вынесен в lazy-loaded chunk и не раздувает основной bundle.

### Профили и flamegraph

- Приём `profile` и `profile_chunk`.
- Список профилей с привязкой к транзакции, релизу и окружению.
- Top-функции по числу сэмплов.
- Flamegraph из `samples`, `stacks` и `frames`.
- Если формат нестандартный, остаётся raw payload.

### Uptime-мониторы

- HTTP-проверки с интервалом, таймаутом и ожидаемым статусом.
- Проверка только due-мониторов, до 50 за проход.
- История check-in: статус, длительность, время.
- Защита от SSRF: private, loopback, link-local и metadata-адреса блокируются по умолчанию.
- Страница Uptime показывает активные мониторы и последний статус.

### Дашборды и статистика

- Сводный дашборд организации или проекта за 1 час, 24 часа, 7 или 30 дней.
- Issues по статусам, события, транзакции, p50/p95/p99, error rate, логи, outcomes.
- Кастомные дашборды с виджетами: issues, events, transactions, p50, p95, p99, logs, outcomes, metric.
- Личные и общие дашборды.
- Статистика по проекту и организации: что принято, отфильтровано, ограничено, отброшено и почему.

### MCP для AI-агентов

- Отдельный процесс `python -m erivo mcp`, не подключается к БД.
- Транспорты `streamable-http`, `stdio` и `sse`.
- 20+ read-инструментов: организации, проекты, участники, issues, события, теги, статистика, транзакции, трейсы, логи, релизы, мониторы, replay, профили, метрики, outcomes, дашборд, история доставок.
- Write-инструменты включаются только при `MCP_ENABLE_WRITES=true`: `update_issue`, `add_comment`, `merge_issues`.
- `get_issue_context` собирает issue, теги, статистику, последние события, stack trace, breadcrumbs, user reports и релиз.
- Ответы сжимаются: без сырого payload и attachment, стек до 30 фреймов, breadcrumbs до 50, лимит 256 КБ.
- Email, IP и заголовки запроса по умолчанию не попадают в контекст.
- `MCP_ORG` и `MCP_PROJECT` ограничивают агента одним тенантом.

Запуск и настройка Cursor/Claude Code: [docs/mcp.md](docs/mcp.md).

### Команда, доступ и API

- Пользователи, организации и роли `owner`, `manager`, `member`.
- Проекты, несколько ключей на проект, DSN, включение и отключение ключей.
- Индивидуальный rate limit на ключ.
- API-токены со scopes: `org:read`, `project:read`, `project:write`, `project:admin`, `project:releases`, `event:read`, `event:write`, `event:admin`, `org:ci`.
- Регистрация управляется `ENABLE_USER_REGISTRATION`; первый пользователь создаётся CLI.
- Приглашения в организацию.
- OpenAPI-схема и `/docs` для генерации клиентов.
- Management API повторяет пути и формы Sentry там, где это важно для инструментов.
- CORS настраивается списком origin.
- Health endpoints `/health/live`, `/health/ready`.
- Prometheus-метрики `/metrics` с Bearer-токеном: stream lag, pending, dead-letter, ошибки символикации.
- Файловое хранилище: локальный каталог или S3-совместимое хранилище для вложений, source maps и debug files.

### Приватность и безопасность

- Scrubber до записи в PostgreSQL: пароли, токены, cookies, authorization, API-ключи, приватные ключи, card-номера, SSN.
- Дополнительные deny-ключи на проект.
- Маскирование email и IP по настройке проекта.
- Фильтры до буфера: blocked IP, localhost, шум браузерных расширений, `ResizeObserver loop`, glob-правила по сообщению.
- Секреты в alert actions шифруются, API не отдаёт их обратно.
- Webhooks и uptime-проверки защищены от SSRF.
- Пароли хэшируются Argon2id, API-токены хранятся только в виде хэшей.
- Контейнер работает от непривилегированного пользователя.
- Нет внешней аналитики и phone-home.

## Что видно в UI

Erivo отдаёт React-интерфейс на `/`.

**Триаж ошибок с подсказками по тегам и графиками активности**

![Список Issues с автодополнением фильтров и графиками активности за 24 часа](design/screenshots/55-issues-tag-values.png)

**Стек вызовов с подсветкой Shiki, строкой ошибки и переменными кадра**

![Разбор события с исходным кодом, выделенной строкой ошибки и переменными кадра](design/screenshots/56-stack-source.png)

[Все скриншоты интерфейса](design/screenshots/README.md)

| Раздел | Что внутри |
| --- | --- |
| Обзор | Issues по статусам, события, транзакции, p50/p95/p99, error rate, outcomes |
| Дашборды | Кастомные доски с виджетами, личные и общие |
| Issues | Список, поиск, фильтры, сохранённые views, массовые действия |
| Issue detail | Stack trace, теги, события, комментарии, user reports, смена статуса и исполнителя |
| Live | SSE-поток новых и изменённых issues |
| Performance | Транзакции, сводка p50/p95/p99, trace explorer |
| Logs | Поиск по уровню, тексту и периоду |
| Metrics | Summary и последние точки |
| Replays | Список сессий, сегменты, rrweb-плеер |
| Profiles | Top-функции и flamegraph |
| Uptime | Мониторы доступности и история проверок |
| Проекты и ключи | DSN, ключи, rate limits, приватность, фильтры, native debug files |
| Релизы | Релизы, файлы, source maps |
| Алерты | Правила, каналы, история доставок |
| Статистика | Outcomes по проекту и организации |
| Организация | Участники и роли |

## Lite, Pro и DuckDB

| | Lite | Pro | Pro + DuckDB |
| --- | --- | --- | --- |
| Компоненты | 1 контейнер | app + PostgreSQL + Valkey | Pro + pg_duckdb |
| База | SQLite | PostgreSQL 17 | PostgreSQL 17 + DuckDB |
| Очередь | in-process `fakeredis` | Valkey Streams | Valkey Streams |
| Роли | `all` | `api`, `worker`, `beat`, `all` | `api`, `worker`, `beat`, `all` |
| Партиции и `COPY` | нет | да | да |
| Когда выбирать | локально, маленькая команда, VPS 1 ГБ | командная работа, стабильный p99, рост объёма | много аналитических строк |

Запуск:

```sh
# Lite
docker compose -f compose.lite.yaml up -d --build

# Pro
docker compose up -d --build

# Pro, всё в одном процессе
docker compose --profile single up -d --build all

# Pro + pg_duckdb
docker compose -f compose.yaml -f compose.analytics.yaml --profile single up -d --build
```

## Производительность

Замеры на одной машине: 24 логических ядра, 30 ГБ RAM, один процесс `SERVER_ROLE=all`, PostgreSQL 17 и Valkey 8 в Docker. Это ориентир, а не SLA.

| Сценарий | Результат |
| --- | ---: |
| Ingest, 5 клиентов | 866 RPS, p50 5.1 мс, p99 16.7 мс |
| Pipeline, batch 250 | 1287 событий/с |
| Issues API, конкурентность 20 | 267 RPS, p99 168 мс |
| Issue detail API | 290 RPS, p99 206 мс |
| Stats API | 413 RPS, p99 101 мс |

Сравнение профилей на одинаковой нагрузке:

| Профиль | Ingest RPS | Issues RPS | Аналитика 300k строк | RSS приложения |
| --- | ---: | ---: | ---: | ---: |
| Lite, SQLite | 706 | 254 | 274 мс | 200 МиБ |
| Pro, PostgreSQL + Valkey | 653 | 409 | 234 мс | 193 МиБ |
| Pro + pg_duckdb | 679 | 412 | 141 мс | 193 МиБ |

pg_duckdb ускоряет тяжёлый `GROUP BY` примерно в 1.7 раза, но добавляет память PostgreSQL. На маленьких объёмах выгоднее обычный PostgreSQL.

Подробности, графики и сырые результаты: [speed-test](speed-test/README.md) и [speed-test/profiles.md](speed-test/profiles.md). Сравнение с GlitchTip: [speed-test/comparison/README.md](speed-test/comparison/README.md).

## Архитектура

```text
Sentry SDK → Starlette ingest → Valkey Streams → worker → PostgreSQL → API / SSE / MCP
```

- `api`: ingest, management API, SSE, outcomes flush.
- `worker`: pipeline, reclaim, dead-letter, outbox, доставка алертов, символикация.
- `beat`: партиции, retention, user counts, frequency- и metric-алерты, uptime-проверки.
- `all`: всё в одном процессе.
- Lite заменяет PostgreSQL и Valkey на SQLite и in-process `fakeredis`.

Никаких Kafka, ClickHouse, Elasticsearch и Celery. Один образ для всех ролей, миграции Alembic, graceful shutdown по SIGTERM.

## Статус и ограничения

Erivo уже работает end-to-end и покрывает основные сценарии error tracking и observability. Это не полная замена Sentry «один в один»:

- Management API покрывает основные сущности, но не все: teams API пока нет, `stats_v2` неполный.
- Реальные Go/Java SDK и полный end-to-end сценарий `sentry-cli` ещё не проверены в CI. Python/JS-сценарии и фикстуры конвертов есть.
- `session`/`sessions` принимаются, но отдельного session/release health UI пока нет.
- Replay и profiles — v1: список, сегменты, плеер, top-функции и flamegraph. Полного Sentry Replay UX и непрерывного профайлера нет.
- Нативная символикация проверена на ELF. PDB, PE и Breakpad обрабатываются через `symbolic`, но реальными файлами на стенде не проверялись.
- `retention_days` хранится на проекте, но индивидуальная очистка пока не применяется: работает глобальный retention.
- Вложения сохраняются в файловом хранилище, но отдельного download API и GC orphan-файлов пока нет.
- Нет SSO/SAML/SCIM, audit log, marketplace-интеграций, биллинга и проверенной HA-конфигурации.
- MCP работает с одним токеном; OAuth и multi-tenant hosted MCP — следующий этап.
- Перед публичным продакшеном нужны TLS reverse proxy, замена секретов, ограничение egress, проверка SSRF и нагрузочный тест на вашем железе.

Полный чек-лист и известные отступления: [docs/verification.md](docs/verification.md), [docs/decisions.md](docs/decisions.md).

## Документация и разработка

```sh
make check        # format, lint, import-linter, pyright, tests
make test         # unit
make integration  # PostgreSQL 17 + Valkey 8 через testcontainers
make migrate      # Alembic
make speed-test   # ingest, pipeline, API, ресурсы
```

- [docs/decisions.md](docs/decisions.md) — архитектурные решения и отступления.
- [docs/verification.md](docs/verification.md) — что проверено, а что нет.
- [docs/mcp.md](docs/mcp.md) — MCP-сервер и настройка AI-клиентов.
- [docs/protocol-notes.md](docs/protocol-notes.md) — заметки по Sentry-протоколу.
- [docs/specification.md](docs/specification.md) — исходное ТЗ.

Фронтенд в `frontend/` использует React 19, Rsbuild и shadcn/ui.

```sh
cd frontend
npm install
npm run dev    # Rsbuild на :3000, /api проксируется на 127.0.0.1:8000
npm run build  # собирает в erivo/static, UI доступен на /
npm run api:update  # обновляет openapi.json и типы из create_app().openapi()
```

Erivo бесплатный и self-hosted. Берите код, запускайте у себя и меняйте под свою команду.
