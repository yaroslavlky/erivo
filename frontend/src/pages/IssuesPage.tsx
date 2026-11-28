import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { createView, errorMessage, listIssues, listIssuesBulkUpdate, listViews, mergeIssues } from "../api";
import { formatCount } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import {
  EmptyState,
  ErrorState,
  LevelBadge,
  Loading,
  PageHeader,
  Panel,
  Sparkline,
  StatusBadge,
  TimeAgo,
} from "../components/ui";
import type { Issue, IssueView } from "../types";

const PAGE_SIZE = 25;

const TABS = [
  { id: "unresolved", label: "Открытые", query: "is:unresolved" },
  { id: "resolved", label: "Решённые", query: "is:resolved" },
  { id: "ignored", label: "Игнорируемые", query: "is:ignored" },
  { id: "all", label: "Все", query: "" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const HINTS = ["level:error", "level:warning", "environment:demo", "!has:release", "assigned:me", "region:eu"];

const SORTS = [
  { value: "date", label: "Недавно активные" },
  { value: "new", label: "Новые" },
  { value: "freq", label: "Чаще всего" },
  { value: "user", label: "Больше пользователей" },
];

const PERIODS = [
  { value: "", label: "Любой период" },
  { value: "24h", label: "Последние 24 часа" },
  { value: "7d", label: "Последние 7 дней" },
  { value: "30d", label: "Последние 30 дней" },
];

export function IssuesPage() {
  const { org, project, dataVersion, sendSample, notify } = useApp();
  const [tab, setTab] = useState<TabId>("unresolved");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("date");
  const [period, setPeriod] = useState("");
  const [onlyProject, setOnlyProject] = useState(true);
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [viewId, setViewId] = useState("");

  const orgSlug = org?.slug;
  const projectSlug = onlyProject && project ? project.slug : undefined;
  const tabQuery = TABS.find((item) => item.id === tab)?.query ?? "";
  const query = [tabQuery, search].filter(Boolean).join(" ");
  const cursor = cursors[cursors.length - 1] ?? null;

  const views = useQuery(orgSlug ? () => listViews(orgSlug) : null, [orgSlug]);
  const list = useQuery(
    orgSlug
      ? () =>
          listIssues(orgSlug, {
            query,
            project: projectSlug,
            statsPeriod: period || undefined,
            sort,
            limit: PAGE_SIZE,
            cursor,
          })
      : null,
    [orgSlug, query, projectSlug, period, sort, cursor, dataVersion],
  );

  const data = list.data;
  const ids = data?.issues.map((issue) => issue.id) ?? [];
  const filtered = search !== "" || tab !== "unresolved" || period !== "";

  function resetPaging() {
    setCursors([null]);
    setSelected([]);
  }

  function applySearch(event: FormEvent) {
    event.preventDefault();
    setSearch(draft.trim());
    resetPaging();
  }

  function resetFilters() {
    setDraft("");
    setSearch("");
    setTab("unresolved");
    setPeriod("");
    resetPaging();
  }

  function applyView(value: string) {
    setViewId(value);
    const view = views.data?.find((item: IssueView) => String(item.id) === value);
    if (!view) return;
    setTab("all");
    setSearch(view.query);
    setSort(view.sort);
    setPeriod(view.period ?? "");
    setOnlyProject(Boolean(view.project_slug && project && view.project_slug === project.slug));
    resetPaging();
  }

  async function saveView() {
    if (!orgSlug) return;
    const name = window.prompt("Название представления");
    if (!name?.trim()) return;
    try {
      await createView(orgSlug, {
        name: name.trim(),
        query,
        sort,
        period: period || null,
        project_slug: projectSlug ?? null,
        shared: false,
      });
      notify("Представление сохранено", "success");
      views.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  function addHint(hint: string) {
    setDraft((current) => (current ? `${current} ${hint}` : hint));
  }

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function toggleAll() {
    setSelected((current) => (current.length === ids.length ? [] : ids));
  }

  async function bulk(status: Issue["status"]) {
    if (!orgSlug || selected.length === 0) return;
    setBusy(true);
    try {
      await listIssuesBulkUpdate(orgSlug, selected, { status });
      notify(`Обновлено задач: ${selected.length}`, "success");
      setSelected([]);
      list.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function merge() {
    if (!orgSlug || selected.length < 2 || !data) return;
    const chosen = data.issues
      .filter((issue) => selected.includes(issue.id))
      .sort((left, right) => Number(right.count) - Number(left.count));
    const target = chosen[0];
    const sources = chosen.slice(1);
    if (!window.confirm(`Объединить ${sources.length} issue в ${target.shortId}?`)) return;
    setBusy(true);
    try {
      await mergeIssues(orgSlug, target.id, sources.map((issue) => issue.id));
      notify(`Объединено в ${target.shortId}: ${sources.length + 1}`, "success");
      setSelected([]);
      list.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  const scopeText = org
    ? projectSlug && project
      ? `${org.name} · ${project.name}`
      : `${org.name} · все проекты`
    : "Выберите организацию";

  return (
    <>
      <PageHeader
        title="Issues"
        description={scopeText}
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={list.reload}>
            Обновить
          </button>
        }
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" className="tabs tabs-box bg-base-200">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className={`tab ${tab === item.id ? "tab-active" : ""}`}
                onClick={() => {
                  setTab(item.id);
                  resetPaging();
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="select select-sm w-auto"
              aria-label="Сохранённое представление"
              value={viewId}
              onChange={(event) => applyView(event.target.value)}
            >
              <option value="">Представления</option>
              {views.data?.map((view) => (
                <option key={view.id} value={view.id}>
                  {view.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void saveView()}>
              Сохранить
            </button>
            <select
              className="select select-sm w-auto"
              aria-label="Сортировка"
              value={sort}
              onChange={(event) => {
                setSort(event.target.value);
                resetPaging();
              }}
            >
              {SORTS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={applySearch} className="flex flex-wrap gap-2">
          <input
            className="input input-sm min-w-0 flex-1"
            placeholder="Текст ошибки или фильтр, например level:error"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" className="btn btn-sm">
            Найти
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-1 text-base-content/45">Подсказки:</span>
          {HINTS.map((hint) => (
            <button
              key={hint}
              type="button"
              className="btn btn-xs btn-ghost font-mono font-normal"
              onClick={() => addHint(hint)}
            >
              {hint}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <select
            className="select select-sm w-auto"
            aria-label="Период"
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value);
              resetPaging();
            }}
          >
            {PERIODS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={onlyProject}
              disabled={!project}
              onChange={(event) => {
                setOnlyProject(event.target.checked);
                resetPaging();
              }}
            />
            {project ? `Только ${project.name}` : "Выберите проект для фильтра"}
          </label>
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-box border border-base-300 bg-base-300/40 px-4 py-2 text-sm">
            <span className="mr-2">Выбрано: {selected.length}</span>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void bulk("resolved")}>
              Решить
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void bulk("ignored")}>
              Игнорировать
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={busy}
              onClick={() => void bulk("unresolved")}
            >
              Открыть снова
            </button>
            <button
              type="button"
              className="btn btn-sm btn-warning"
              disabled={busy || selected.length < 2}
              onClick={() => void merge()}
            >
              Объединить
            </button>
            <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={() => setSelected([])}>
              Снять выбор
            </button>
          </div>
        )}

        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : !data ? (
          <Loading />
        ) : data.issues.length === 0 ? (
          filtered ? (
            <EmptyState
              title="Ничего не найдено"
              description="Попробуйте другой фильтр или период."
              action={
                <button type="button" className="btn btn-sm" onClick={resetFilters}>
                  Сбросить фильтры
                </button>
              }
            />
          ) : (
            <EmptyState
              title="Ошибок пока нет"
              description="Отправьте тестовую ошибку, чтобы увидеть, как она появится здесь."
              action={
                <button type="button" className="btn btn-sm" onClick={() => void sendSample()}>
                  Отправить тестовую ошибку
                </button>
              }
            />
          )
        ) : (
          <Panel flush>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th className="w-10">
                      <input
                        type="checkbox"
                        className="checkbox checkbox-sm"
                        aria-label="Выбрать все"
                        checked={selected.length > 0 && selected.length === ids.length}
                        onChange={toggleAll}
                      />
                    </th>
                    <th>Ошибка</th>
                    <th>Уровень</th>
                    <th>Статус</th>
                    <th>За 24 часа</th>
                    <th className="text-right">Событий</th>
                    <th className="hidden text-right xl:table-cell">Пользователей</th>
                    <th>Последнее</th>
                  </tr>
                </thead>
                <tbody>
                  {data.issues.map((issue) => (
                    <tr key={issue.id} className="hover:bg-base-300/40">
                      <td>
                        <input
                          type="checkbox"
                          className="checkbox checkbox-sm"
                          aria-label={`Выбрать ${issue.shortId}`}
                          checked={selected.includes(issue.id)}
                          onChange={() => toggle(issue.id)}
                        />
                      </td>
                      <td className="max-w-xs">
                        <Link to={`/issues/${issue.id}`} className="block truncate font-medium hover:underline">
                          {issue.title}
                        </Link>
                        <div className="truncate text-xs text-base-content/50">
                          {issue.shortId}
                          {issue.culprit ? ` · ${issue.culprit}` : ""}
                        </div>
                      </td>
                      <td>
                        <LevelBadge level={issue.level} />
                      </td>
                      <td>
                        <StatusBadge status={issue.status} />
                      </td>
                      <td>
                        <Sparkline points={issue.stats["24h"]} />
                      </td>
                      <td className="text-right font-mono tabular-nums">{formatCount(issue.count)}</td>
                      <td className="hidden text-right font-mono tabular-nums xl:table-cell">{formatCount(issue.userCount)}</td>
                      <td className="whitespace-nowrap text-sm text-base-content/60">
                        <TimeAgo value={issue.lastSeen} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {data && data.issues.length > 0 && (
          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              className="btn btn-sm"
              disabled={cursors.length <= 1}
              onClick={() => {
                setCursors((current) => current.slice(0, -1));
                setSelected([]);
              }}
            >
              ← Назад
            </button>
            <span className="text-base-content/50">Страница {cursors.length}</span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!data.hasNext || !data.next}
              onClick={() => {
                const next = data.next;
                if (!next) return;
                setCursors((current) => [...current, next]);
                setSelected([]);
              }}
            >
              Дальше →
            </button>
          </div>
        )}
      </div>
    </>
  );
}
