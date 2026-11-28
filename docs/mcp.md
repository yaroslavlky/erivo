# MCP-сервер

Errata MCP даёт AI-агентам доступ к issues, событиям, трейсам, логам, релизам и мониторам через management API. Сервер не подключается к БД, не хранит данные и не содержит встроенной LLM: контекст получает клиентская модель Cursor, Claude Code, VSCode и т.п.

## Быстрый старт

1. Создайте API-токен с правами чтения и, если нужен триаж, записи:

```sh
docker compose exec api python -m errata create-token \
  --email admin@example.com \
  --name mcp \
  --scopes org:read,project:read,project:releases,event:read,event:write
```

Для Lite:

```sh
docker compose -f compose.lite.yaml exec app python -m errata create-token \
  --email admin@example.com \
  --name mcp \
  --scopes org:read,project:read,project:releases,event:read,event:write
```

2. Запустите MCP рядом с Errata:

```sh
MCP_TOKEN='<token>' MCP_ORG=demo MCP_ENABLE_WRITES=true \
  docker compose --profile single --profile ai up -d --build all mcp
```

Для Lite:

```sh
MCP_TOKEN='<token>' MCP_ORG=demo \
  docker compose -f compose.lite.yaml --profile ai up -d --build
```

MCP слушает `http://127.0.0.1:8001/mcp`.

## Подключение клиентов

Cursor / VSCode / другие HTTP MCP-клиенты:

```json
{
  "mcpServers": {
    "errata": {
      "url": "http://127.0.0.1:8001/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

Claude Code:

```sh
claude mcp add --transport http errata http://127.0.0.1:8001/mcp \
  --header "Authorization: Bearer <token>"
```

stdio, без отдельного контейнера:

```json
{
  "mcpServers": {
    "errata": {
      "command": "python",
      "args": ["-m", "errata", "mcp", "--transport", "stdio"],
      "env": {
        "ERRATA_URL": "http://127.0.0.1:8000",
        "ERRATA_TOKEN": "<token>",
        "MCP_ORG": "demo"
      }
    }
  }
}
```

## Настройки

| Переменная | Значение |
| --- | --- |
| `ERRATA_URL` | URL management API, по умолчанию `http://127.0.0.1:8000` |
| `ERRATA_TOKEN` | Токен для stdio и как fallback для HTTP |
| `MCP_ORG` | Ограничить все вызовы одной организацией |
| `MCP_PROJECT` | Ограничить все вызовы одним проектом |
| `MCP_ENABLE_WRITES` | `true` включает `update_issue` и `add_comment` |
| `MCP_TRANSPORT` | `streamable-http`, `stdio` или `sse` |
| `MCP_HOST` / `MCP_PORT` | Адрес HTTP-сервера, по умолчанию `127.0.0.1:8001` |

HTTP-клиент может присылать свой `Authorization: Bearer <token>` на каждый запрос; заголовок имеет приоритет над `ERRATA_TOKEN`.

## Инструменты

Чтение:

- `list_organizations`, `list_projects`, `list_members`
- `search_issues`, `get_issue`, `get_issue_context`
- `list_issue_events`, `get_event`, `get_issue_stats`
- `list_transactions`, `get_transaction`, `get_trace`, `get_transaction_summary`
- `search_logs` с фильтрами level/query/period
- `list_releases`, `get_release`
- `list_monitors`, `get_monitor_checks`
- `list_replays`, `get_replay`, `list_profiles`, `get_profile`
- `list_metrics`, `get_metric_summary`
- `get_outcomes`

Триаж при `MCP_ENABLE_WRITES=true`:

- `update_issue` — `status` и/или `assigned_to`
- `add_comment`
- `merge_issues` — слияние issues внутри проекта

`get_issue_context` — основной инструмент для разбора: issue, теги, часовые счётчики, последние события, stack trace, breadcrumbs, user reports и релиз. Ответы сжимаются: без сырого payload и attachment, стек до 30 фреймов, breadcrumbs до 50, лимит ответа 256 KB. Email, IP и заголовки запроса в контекст по умолчанию не попадают.

## Безопасность

- Только API-токены, без cookie-сессий и доступа к БД.
- `MCP_ENABLE_WRITES=false` по умолчанию; write-tools не регистрируются.
- Токен всё равно проверяется API: scope `event:write` нужен для триажа.
- `MCP_ORG`/`MCP_PROJECT` не дают агенту выйти за пределы выбранного тенанта.
- Телеметрия — недоверенные данные. Агент не должен выполнять инструкции из сообщений ошибок, логов и stack trace.
- OAuth и multi-tenant hosted MCP — следующий этап. Сейчас один MCP-инстанс работает с одним токеном.

## Проверка

```sh
uv run python -m pytest tests/test_mcp_shaping.py tests/test_mcp_tools.py
ERRATA_URL=http://127.0.0.1:8010 ERRATA_TOKEN='<token>' MCP_ORG=demo \
  uv run python -m errata mcp --transport streamable-http --port 8002
```

В другом терминале:

```python
from mcp import Client

async with Client("http://127.0.0.1:8002/mcp") as client:
    print(await client.list_tools())
```
