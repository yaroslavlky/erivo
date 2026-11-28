import { useState } from "react";

import { listLogs } from "../api";
import { dateTime } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, ErrorState, JsonBlock, Loading, PageHeader, Panel } from "../components/ui";
import type { LogRecord } from "../types";

const LEVELS = ["", "trace", "debug", "info", "warning", "error", "fatal"];

export function LogsPage() {
  const { org, project } = useApp();
  const [level, setLevel] = useState("");
  const [selected, setSelected] = useState<LogRecord | null>(null);
  const orgSlug = org?.slug;
  const rows = useQuery(
    orgSlug ? () => listLogs(orgSlug, project?.slug ?? null, level || null, 200) : null,
    [orgSlug, project?.slug, level],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;

  return (
    <>
      <PageHeader
        title="Logs"
        description={`${org.name} · ${project ? project.name : "все проекты"}`}
        actions={
          <>
            <select
              className="select select-sm w-auto"
              aria-label="Уровень логов"
              value={level}
              onChange={(event) => setLevel(event.target.value)}
            >
              {LEVELS.map((item) => (
                <option key={item} value={item}>
                  {item || "любой уровень"}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm" onClick={rows.reload}>
              Обновить
            </button>
          </>
        }
      />

      {rows.error ? (
        <ErrorState message={rows.error} onRetry={rows.reload} />
      ) : !rows.data ? (
        <Loading />
      ) : rows.data.length === 0 ? (
        <EmptyState
          title="Логов пока нет"
          description="Они появятся, когда SDK пришлёт envelope item type=log."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <Panel flush title={`Записи · ${rows.data.length}`}>
            <div className="max-h-[65vh] overflow-auto">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Время</th>
                    <th>Уровень</th>
                    <th>Сообщение</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.data.map((row) => (
                    <tr
                      key={row.id}
                      className="cursor-pointer hover:bg-base-300/40"
                      onClick={() => setSelected(row)}
                    >
                      <td className="whitespace-nowrap text-xs text-base-content/55">
                        {dateTime(row.timestamp)}
                      </td>
                      <td>
                        <span className={`badge badge-sm ${row.level === "error" ? "badge-error" : "badge-ghost"}`}>
                          {row.level}
                        </span>
                      </td>
                      <td className="max-w-md truncate font-mono text-xs">{row.body}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title={selected ? "Детали лога" : "Детали"}>
            {selected ? (
              <div className="space-y-3">
                <div className="break-words font-mono text-sm">{selected.body}</div>
                <div className="text-xs text-base-content/55">
                  {dateTime(selected.timestamp)} · trace {selected.traceId ?? "—"}
                </div>
                <JsonBlock value={selected.attributes} />
              </div>
            ) : (
              <p className="text-sm text-base-content/55">Выберите запись.</p>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
