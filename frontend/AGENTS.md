# Erivo frontend

Фронтенд Erivo. React 19, Rsbuild, TypeScript, Tailwind v4, shadcn/ui (стиль `radix-nova`, база `neutral`, тёмная тема). Бэкенд — FastAPI в корне репозитория (`../erivo`).

Стек:
- shadcn/ui: все компоненты импортированы в `src/shared/ui`; базовый каркас приложения — блок `@efferd/app-shell-4`.
- Иконки: Solar Icons, стиль `linear` (`@solar-icons/react/linear/<name>`).
- Хуки: `@siberiacancode/reactuse`.
- Данные: TanStack Query + `openapi-fetch`, типы из `openapi-typescript`.
- Роутинг: React Router.
- Подсветка кода: shiki.
- i18n: i18next + react-i18next, русский (по умолчанию) и английский.
- Сборка: Rsbuild.

## Команды

```bash
npm install
npm run dev          # dev-сервер Rsbuild
npm run build        # tsc --noEmit + production-сборка
npm run typecheck
npm run api:update   # выгрузка схемы бэкенда и генерация типов API
```

Перед завершением задачи запускайте `npm run typecheck` и `npm run build`. Непройденные проверки указывайте явно.

`rsbuild.config.ts` проксирует `/api` на `http://127.0.0.1:8000`. Бэкенд раздаёт файлы из `../erivo/static`. Docker-сборка задаёт `ERIVO_FRONTEND_DIST=dist`.

## Архитектура

Слои (см. правила клиентской архитектуры): `app → pages → blocks → components → entities → shared`. Нижний слой не импортирует верхний.

| Путь | Что лежит |
| --- | --- |
| `src/app` | точка сборки приложения: провайдеры, роутер, layout маршрутов, глобальные стили |
| `src/pages/<route>` | экраны по маршрутам; страница собирает экран из блоков и компонентов |
| `src/blocks` | законченные части с бизнес-данными (запросы, состояние, формы). Пока пусто |
| `src/components` | переиспользуемые компоненты без бизнес-логики, получают данные через props |
| `src/entities` | бизнес-сущности: типы, API сущности, селекторы. Пока пусто |
| `src/shared/ui` | shadcn-примитивы |
| `src/shared/lib`, `src/shared/hooks` | техническая логика без знаний о бизнесе |
| `src/shared/api` | HTTP-клиент, QueryClient, сгенерированная схема `schema.ts` |
| `src/shared/i18n` | i18next, словари `ru.json` и `en.json` |

Куда класть код — первый подходящий вариант:
1. Настраивает приложение — `src/app`.
2. Маршрут или используется только одним маршрутом — `src/pages/<route>` (рядом со страницей).
3. Законченная работа с бизнес-данными — `src/blocks`.
4. Только отображает переданные данные — `src/components`.
5. Описывает сущность или преобразует её данные — `src/entities`.
6. Не знает о предметной области — `src/shared`.

Правила:
- Страницы не импортируют другие страницы.
- Кросс-импорты между блоками и сущностями допустимы, циклы запрещены.
- Файлы и директории в kebab-case (`rooms-table.tsx`, `use-room-filters.ts`). React-компоненты в PascalCase, функции и хуки в camelCase.
- `index.ts` — только публичный API директории. Импорт внутренних файлов чужого модуля запрещён. Исключение: `src/shared/ui` — плоский набор shadcn-примитивов, импортируется по путям файлов.
- Код, нужный одной странице, держится рядом с ней, пока не появится повторное использование.

## shadcn/ui — обязательно

- Любой UI-примитив (кнопка, инпут, карточка, диалог, select, таблица, sidebar, tooltip, skeleton и т. д.) берётся из `src/shared/ui`. Собственные аналоги запрещены, пока нужный компонент есть в shadcn.
- Если компонента нет в `src/shared/ui`, добавьте его через CLI: `npx shadcn@latest add <name>`. Не копируйте код руками.
- Перед написанием UI-компонента сверяйтесь с `src/shared/ui` и `components.json`.
- Файлы в `src/shared/ui` не правьте вручную без причины. Обновление — `npx shadcn@latest add <name> -o`.
- Каркас приложения (`src/components/app-shell.tsx`, `app-sidebar.tsx`, `app-header.tsx`, `nav-group.tsx`, `app-breadcrumbs.tsx`, `app-shared.tsx`) построен из блока `@efferd/app-shell-4`. Меняйте навигацию через `useNavGroups()` и props, а не через жёсткую вёрстку.
- Дополнительные registry в `components.json`: `@efferd`, `@neon`, `@overtrue`. Прежде чем писать свой компонент, проверьте их каталоги: `npx shadcn@latest add @neon/<name>` или `@overtrue/<name>`. Подключённый компонент становится нашим кодом и живёт по тем же правилам.
- Внутренние иконки готовых компонентов (lucide, tabler, hugeicons) не трогаем. Прикладные иконки вне готовых компонентов — только Solar.

## Готовые компоненты: используем, а не пишем

Правило по умолчанию: если задача закрывается готовым компонентом из подключённых registry, берём его. Свой код пишем только когда готового нет или он не подходит по контракту.

Уже подключены и используются:

| Область | Компонент | Откуда | Где |
| --- | --- | --- | --- |
| Логи | `LogsViewer` | `@neon/logs-viewer` | `src/components/logs-viewer/` |
| JSON / payload | `JsonViewer` | `@overtrue/json-viewer` | `src/components/json-view.tsx` |
| Trace | `TraceWaterfall` | `@overtrue/trace-waterfall` | страница trace |
| Профили | `FlameGraph` | `@overtrue/flame-graph` | страница профиля |
| Лента событий | `ActivityFeed` | `@overtrue/activity-feed` | страница Live |
| Заголовок страницы | `PageHeader` | `@overtrue/page-header` | `src/components/page-header.tsx` |
| Статусы | `StatusBadge` | `@overtrue/status-badge` | `src/components/status-badge.tsx` |
| Метрики-карточки | `StatCard` | `@overtrue/stat-card` | `src/components/stat-card.tsx` |
| Панель свойств | `DetailList` | `@overtrue/detail-list` | обзор проекта |
| Каркас | `app-shell-4` | `@efferd/app-shell-4` | `src/components/app-*.tsx` |

Готовые компоненты лежат в `src/components/overtrue/`, `src/components/logs-viewer/` и `src/shared/ui/`. Тонкие обёртки в `src/components/` адаптируют их пропсы под наши страницы — это допустимо.

Проверенные каталоги для новых задач:
- Neon UI: `branch-picker`, `compute-status`, `usage-card`, `activity-feed`, `metric-card`, `auth-form`, `logs-viewer`, `query-history`, `sql-runner`.
- Overtrue: `data-table`, `advanced-data-table`, `filter-bar`, `date-range-picker`, `timeline`, `event-timeline`, `kanban-board`, `tree-view`, `log-stream`, `flame-graph`, `gantt-chart`, `service-map`.

При добавлении через CLI отвечайте `n` на перезапись существующих файлов (`printf "n\n" | npx shadcn@latest add ...`), иначе затрётся наш `card.tsx` и другие примитивы.

## Иконки

- Только Solar Icons, стиль `linear`: `import { HomeIcon } from "@solar-icons/react/linear/home";`.
- Не добавляйте `lucide-react` в прикладной код.

## Данные и API

- Серверные запросы — через TanStack Query и клиент `apiClient` из `src/shared/api/client.ts`. Не вызывайте `fetch` напрямую в компонентах.
- Типы API берутся из `src/shared/api/schema.ts`, файл не редактируйте вручную.
- При изменении контракта бэкенда запускайте `npm run api:update`. Скрипт выгружает схему из `create_app().openapi()` в `openapi.json` и генерирует `schema.ts`. Файлы коммитятся вместе с изменением бэкенда.
- Адрес API задаётся переменной `PUBLIC_API_URL`. По умолчанию используется текущий origin: в Docker UI и API живут на одном порту, а dev-сервер проксирует `/api` на `127.0.0.1:8000`.

## Хуки

- Сначала ищите готовый хук в `@siberiacancode/reactuse`, например `useLocalStorage`, `useMediaQuery`, `useDocumentTitle`, `useOnline`. Свой хук пишите только если в reactuse его нет.

## Код и подсветка

- Подсветка кода — через `HighlightedCode` (`src/components/highlighted-code.tsx`) и `useHighlightedCode` (shiki). Не используйте `dangerouslySetInnerHTML`.

## i18n

- Весь пользовательский текст выводится через `t()`. Захардкоженные строки в JSX запрещены.
- Ключи добавляются одновременно в `src/shared/i18n/ru.json` и `src/shared/i18n/en.json`.
- Язык по умолчанию — `ru`, запасной — `en`.

## Тема и стили

- Тёмная нейтральная тема задана в `src/app/styles/globals.css` (oklch, токены shadcn). Цвета берите из токенов (`bg-card`, `text-muted-foreground`, `border`), сырые hex и `rgb` в компонентах не используйте.
- В `globals.css` объявлены `@custom-variant` для коротких вариантов shadcn (`data-checked`, `data-unchecked`, `data-active`, `data-open`, `data-closed`, `data-selected`, `data-horizontal`, `data-vertical`, `data-popup-open`). Они мапятся на `data-state`/`data-orientation` Radix. Не удаляйте: без них переключатели, вкладки и аккордеоны становятся прозрачными.
- Для `LogsViewer` добавлены `--status-active` и `--status-scaling`.

## Логотип и favicon

- Источник правды — `../design` (`design/assets/svg`, `design/assets/favicon`). Копии лежат в `public/` (`favicon.ico`, `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`) и `public/brand/`.
- При обновлении дизайн-ассетов копируйте файлы заново. Не рисуйте логотип вручную.
- Логотип в шапке: `src/components/logo.tsx`.

## Логотипы внешних интеграций

- Для любой внешней интеграции (сервис, мессенджер, провайдер, база, CI и т. д.) используйте реальный логотип бренда: официальный брендбук, официальный SVG или открытый набор иконок брендов (например, simple-icons). Заглушки и нарисованные вручную знаки не допускаются.
- Логотипы интеграций храните в `public/brand/integrations/` с именем сервиса (`telegram.svg`, `sentry.svg`) и указывайте источник в комментарии к компоненту, если он не очевиден.
