# Проверка сборки

Среда: Python 3.13.5, uv установлен. Попытка `uv lock` остановилась на сетевой ошибке `Failed to fetch https://pypi.org/simple/orjson/ ... operation timed out`. Отсутствуют msgspec, redis, asyncpg, zstandard, procrastinate, aiosmtplib, ruff, pyright и Docker. Поэтому полный dependency resolution, lock, Docker build, migration against running PostgreSQL, integration, lint, strict typing и нагрузочные тесты не выполнялись. Не выдаём их за пройденные.

Выполнены:

- `python -m compileall -q errata migrations tests` — успешно.
- `python -m pytest -q tests/test_fingerprint.py tests/test_search.py tests/test_sourcemap.py tests/test_sampling_partitions.py` — 15 passed.
- Сгенерирован настоящий Python SDK envelope из установленного sentry-sdk с custom transport, без отправки в сеть; gzip версия сохранена отдельно.

Синтетические fingerprint фикстуры Go/Java/JS не являются реальными SDK envelopes. Интеграционный тест приложен, но не запускался.
