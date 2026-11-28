# Сравнение профилей Errata

Lite, Pro и Pro+pg_duckdb на одинаковой нагрузке. Визуализация построена из [`profiles.json`](profiles.json).

## Ingest

![Ingest](charts/profiles_ingest.png)

| Профиль | RPS | p50, мс | p95, мс | p99, мс |
| --- | ---: | ---: | ---: | ---: |
| Lite SQLite | 706 | 27.9 | 123.4 | 199.0 |
| Pro Postgres+Valkey | 653 | 28.4 | 139.5 | 196.5 |
| Pro+DuckDB Postgres+Valkey+DuckDB | 679 | 28.6 | 125.7 | 203.3 |

## Management API

По 100 запросов на эндпоинт, конкурентность 10.

![API RPS](charts/profiles_api_rps.png)

![API p99](charts/profiles_api_p99.png)

| Профиль | issues | issue detail | issue tags | issue events | event detail | org stats |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lite SQLite | 254 | 459 | 404 | 290 | 369 | 432 |
| Pro Postgres+Valkey | 409 | 470 | 345 | 266 | 399 | 421 |
| Pro+DuckDB Postgres+Valkey+DuckDB | 412 | 499 | 345 | 287 | 408 | 199 |

RPS по эндпоинтам. Для p99 смотрите график выше.

## Аналитика и ресурсы

![Resources](charts/profiles_resources.png)

| Профиль | Аналитика 300k, мс | RSS app, MiB | RSS БД, MiB | RSS Valkey, MiB | Данные, MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lite SQLite | 274 | 200 | 0 | 0 | 77.5 |
| Pro Postgres+Valkey | 234 | 193 | 130 | 5 | 65.2 |
| Pro+DuckDB Postgres+Valkey+DuckDB | 141 | 193 | 236 | 6 | 65.3 |

## Как читать

- Ingest и обычные API почти не отличаются: доминирует не база, а один процесс приложения.
- pg_duckdb ускоряет `GROUP BY` на 300k строк примерно в 1.7 раза, но добавляет память PostgreSQL.
- Пока аналитических строк мало, DuckDB проигрывает обычному PostgreSQL на маленьких запросах.
- Lite дешевле по инфраструктуре, но хуже держит p99 списка issues.

Замеры локальные, без ограничения CPU/RAM и без TLS/reverse proxy. Это ориентир, не SLA.
