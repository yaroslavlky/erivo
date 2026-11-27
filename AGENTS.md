# Errata backend
Python 3.13 / uv / FastAPI / PostgreSQL / Valkey Streams. Backend only.

- `make check`, `make test`, `make integration`, `make migrate`.
- `errata/core`: settings, pools, DI; `runners`: роли; `domains`: вертикальные модули; `tasks`: Procrastinate; `migrations`: схема.
- Ingest не импортирует SQL и не декодирует event JSON (кроме legacy event_id и явно включённых фильтров). Ключи через loader/cache. ACK только после commit, receipt защищает счётчики при sampling.
- Сервис владеет транзакцией; SQL в repository; I/O не блокирует loop. Не добавлять Kafka/Celery/ClickHouse/Elasticsearch. Не копировать код Sentry/Relay.
- Прежде чем добавлять функциональность, прочитайте [docs/decisions.md](docs/decisions.md) и [docs/verification.md](docs/verification.md). Не скрывайте отступления и непройденные проверки.
