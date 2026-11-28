# GlitchTip для сравнения

Стенд поднимается отдельно от Errata на порту `8020`:

```sh
docker compose -p glitchtip-bench -f speed-test/glitchtip/compose.yml up -d
```

После старта создать пользователя, организацию, проект и DSN:

```sh
docker cp speed-test/glitchtip/create.py glitchtip-bench-web-1:/tmp/create.py
docker exec -w /code glitchtip-bench-web-1 \
  python manage.py shell -c "exec(open('/tmp/create.py').read())"
```

Скрипт печатает `project_id`, `public_key` и API token. Их нужно передать в compare-скрипт:

```sh
uv run python scripts/compare_glitchtip.py \
  --glitchtip-key PUBLIC_KEY \
  --glitchtip-token API_TOKEN
```

Остановить:

```sh
docker compose -p glitchtip-bench -f speed-test/glitchtip/compose.yml down
```
