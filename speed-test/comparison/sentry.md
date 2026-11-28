# Errata vs Sentry self-hosted

Проверено 2026-11-28 по документации Sentry self-hosted и продуктовой документации. Это сравнение возможностей и требований, а не head-to-head нагрузочный тест: Sentry на этом стенде не запускался.

## Короткий вывод

- **По инфраструктуре Errata выигрывает в десятки раз.** Sentry требует минимум 4 CPU, 16 GB RAM + 16 GB swap и 20 GB диска и поднимает несколько десятков контейнеров. Errata Lite — один контейнер и SQLite, Pro — приложение, PostgreSQL и Valkey.
- **По функциям Sentry выигрывает с большим отрывом.** Replay, profiling, метрики, полноценный APM, нативная символикация, SSO/SCIM, интеграции и AI — у Errata этого нет.
- **По базовому error tracking Errata конкурентоспособна.** Приём ошибок, группировка, теги, поиск, релизы, source maps, алерты, комментарии и user feedback работают. Для небольшой команды, которой нужен именно error tracker, этого достаточно.
- **Sentry — зрелый продукт, Errata — лёгкий специализированный сервер.** Это не замена Sentry «один в один», а другой компромисс.

## Инфраструктура

| | Errata Lite | Errata Pro | Sentry self-hosted |
| --- | --- | --- | --- |
| Контейнеры | 1 | 3: app, PostgreSQL, Valkey | Несколько десятков: nginx, relay, web, workers, Kafka, ClickHouse, Snuba, Redis, PostgreSQL, Memcached, Symbolicator, Vroom, Taskbroker, SeaweedFS и др. |
| Минимум CPU | 1 ядро | 1–2 ядра | 4 ядра |
| Минимум RAM | целевой VPS 1 GB | целевой VPS 1–2 GB | 16 GB + 16 GB swap, рекомендуется 32 GB |
| Диск | гигабайты по потребности | гигабайты по потребности | минимум 20 GB свободно |
| Измеренный RSS | ~200 MiB | ~330 MiB (app + PostgreSQL + Valkey) | не измерялся; минимум по документации — 16 GB |
| Очередь | in-process fake Redis / Valkey Streams | Valkey Streams | Kafka + Redis + Taskbroker |
| Аналитика | PostgreSQL, опционально pg_duckdb | PostgreSQL, опционально pg_duckdb | ClickHouse + Snuba |
| Установка | `docker compose up` | `docker compose up` | `./install.sh`, затем `docker compose up --wait` |
| Обновления | Alembic / автосхема SQLite | Alembic | ежемесячные CalVer-релизы, hard stops, иногда проблемные версии |
| Поддержка | нет | нет | self-hosted — только community |

По памяти разница примерно **50–80×** относительно официального минимума Sentry. По количеству компонентов и точек отказа — тоже на порядок.

## Функции

| Область | Errata | Sentry self-hosted |
| --- | --- | --- |
| Приём Sentry envelopes | да, error/attachment/transaction/session/check-in/log/user_report | да, все типы |
| Группировка ошибок в issues | да, fingerprint + эвристики | да, зрелая группировка |
| Теги, поиск, фильтры | базовый query DSL | богатый поиск, saved views, Discover |
| Триаж issues | статус, assignee, комментарии, bulk, удаление | статусы, assignee, merge, ignore, ownership, custom views |
| Releases | да, версии, файлы, chunk upload, artifact bundle | да, релизы, deploy tracking, release health |
| Source maps | JavaScript/Node | JS и нативная символикация (с ограничениями self-hosted) |
| APM / traces | хранение транзакций и спанов, список/детали | полноценный trace explorer, агрегации, span search |
| Логи | приём и список с фильтром по level | полноценный поиск, связь с трейсами, алерты |
| Метрики приложения | нет | да |
| Session Replay | нет | да |
| Profiling | нет | да (Vroom) |
| Cron / uptime | приём check-in и список мониторов | полноценные мониторы, uptime checker, алерты |
| Алерты | email, webhook, Slack, Telegram; new issue, regression, frequency | много каналов, metric alerts, digests, routing, integrations |
| User feedback | да | да, связано с replay и ошибками |
| Интеграции | нет marketplace | GitHub, GitLab, Jira, Slack, PagerDuty и др. |
| SSO / SCIM / audit | нет | да |
| AI / Seer | нет | в self-hosted недоступен, в SaaS есть |
| Мобильная символикация | нет | ограниченно в self-hosted |
| UI | базовый React/DaisyUI | зрелый продукт |

Важно: «Sentry SDK compatible» здесь означает, что официальный SDK можно направить на DSN Errata и базовые ошибки/часть телеметрии примутся. Неизвестные и пока не поддержанные типы (например, replay и profile) принимаются, но отбрасываются. Полной совместимости со всеми возможностями Sentry нет.

## Производительность

Свои замеры на одном хосте:

- Errata Lite: ~706 ingest RPS, p99 ~199 ms; issues ~254 RPS, p99 ~195 ms.
- Errata Pro: ~653 ingest RPS, p99 ~197 ms; issues ~409 RPS, p99 ~40 ms.
- Errata Pro + pg_duckdb: ~679 ingest RPS; аналитика 300k строк — 141 ms против 234 ms у PostgreSQL.
- GlitchTip как Sentry-совместимый аналог: Errata показала ~1.8× выше ingest RPS в предыдущем сравнении.

С Sentry прямого замера нет. У Sentry архитектура рассчитана на существенно больший масштаб за счёт Kafka, ClickHouse и Snuba, но цена этого — инфраструктура и десятки сервисов. Для маленькой инсталляции Errata быстрее и проще; для больших объёмов и сложной аналитики архитектура Sentry проверена лучше.

## Где Errata лучше

- Запуск на VPS за 1–2 GB RAM вместо 16–32 GB.
- Один compose-файл и 1–3 контейнера вместо нескольких десятков.
- Нет Kafka, ClickHouse, Memcached, Snuba, Symbolicator, Vroom и Taskbroker.
- SQLite-режим для локальной разработки и совсем маленьких установок.
- Простая схема и миграции, без ежемесячных hard stops.
- Нет per-event биллинга и ограничений FSL-лицензии Sentry.
- Понятный код на Python/FastAPI, который можно доработать под себя.

## Где Errata хуже

- Нет replay, profiling, метрик, дашбордов, Discover и полноценного APM.
- Нет нативной символики для iOS/Android и сложной символики для мобильных стеков.
- Нет SSO/SAML/SCIM, audit log и зрелой модели ролей.
- Нет marketplace-интеграций и готовых каналов вроде PagerDuty/Jira.
- Нет AI/Seer.
- Нет проверенной горизонтальной масштабируемости и HA.
- Меньше SDK- и протокольных сценариев проверено вживую.
- Нет публичной лицензии и поддержки; проект молодой.
- UI и API — подмножество Sentry, не полная совместимость.

## Когда что выбирать

**Errata Lite/Pro**, если:

- нужен self-hosted error tracker без Kafka/ClickHouse;
- есть VPS 1–2 GB или локальная разработка;
- важны простой деплой, низкая стоимость и контроль над кодом;
- достаточно базовых issues, релизов, source maps и алертов.

**Sentry self-hosted**, если:

- нужны replay, profiling, APM, метрики, дашборды и интеграции;
- есть 16–32 GB RAM и человек, готовый обслуживать десятки сервисов;
- важны SSO, аудит, мобильная символикация и зрелая экосистема;
- нужна проверенная архитектура для больших объёмов.

**Sentry SaaS**, если не хочется обслуживать инфраструктуру вообще и есть бюджет на per-event тарификацию.

## Лицензии

Sentry распространяется по FSL: использовать и разворачивать можно, но нельзя продавать self-hosted Sentry как сервис и использовать код для конкуренции с Sentry; через два года версия становится Apache 2.0. У Errata публичная лицензия пока не заявлена — это стоит исправить до внешнего распространения.

## Источники

- [Sentry Self-Hosted](https://develop.sentry.dev/self-hosted/): минимальные ресурсы, отличия от SaaS, лицензия.
- [Sentry self-hosted data flow](https://develop.sentry.dev/self-hosted/data-flow/): состав сервисов и путь события.
- [Sentry product docs](https://docs.sentry.io/product/): issues, traces, logs, replay, profiling, metrics, dashboards, monitors, Seer.
- [Sentry self-hosted releases](https://develop.sentry.dev/self-hosted/releases/): CalVer, hard stops, известные проблемы версий.
- Собственные замеры: `speed-test/profiles.json`, `speed-test/comparison/README.md`.
