import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { openLive } from "../api";
import { useApp } from "../app/session";
import { EmptyState, PageHeader, Panel, TimeAgo } from "../components/ui";
import type { LiveBatch } from "../types";

interface FeedRow {
  key: string;
  at: string;
  type: string;
  issueId: string;
  projectId: string;
  count: number;
}

const MAX_ROWS = 300;

const TYPE_LABELS: Record<string, string> = {
  "issue.created": "Новая ошибка",
  "issue.updated": "Обновлена",
};

function rowsFrom(batch: LiveBatch, at: string): FeedRow[] {
  return batch.issues.map((item, index) => ({
    key: `${at}-${index}-${String(item.id)}`,
    at,
    type: String(item.type ?? ""),
    issueId: String(item.id ?? ""),
    projectId: String(item.projectId ?? ""),
    count: Number(item.count ?? 0),
  }));
}

export function LivePage() {
  const { org, project, sendSample } = useApp();
  const orgSlug = org?.slug;
  const [active, setActive] = useState(true);
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<FeedRow[]>([]);

  useEffect(() => {
    if (!orgSlug || !active) {
      setStatus("idle");
      return;
    }
    setStatus("connecting");
    setError(null);
    const close = openLive(
      orgSlug,
      (batch) => {
        setStatus("live");
        const at = new Date().toISOString();
        setRows((current) => [...rowsFrom(batch, at), ...current].slice(0, MAX_ROWS));
      },
      (message) => {
        setStatus("error");
        setError(message);
      },
      () => setStatus("live"),
    );
    return close;
  }, [orgSlug, active]);

  if (!org) return <EmptyState title="Сначала создайте организацию" />;

  const statusText = {
    idle: "Отключено",
    connecting: "Подключение…",
    live: "Подключено, ждём события",
    error: "Соединение потеряно",
  }[status];

  return (
    <>
      <PageHeader
        title="Live"
        description={statusText}
        actions={
          <>
            <button type="button" className="btn btn-sm" disabled={!project} onClick={() => void sendSample()}>
              Тестовая ошибка
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRows([])} disabled={rows.length === 0}>
              Очистить
            </button>
            <button type="button" className={`btn btn-sm ${active ? "" : "btn-primary"}`} onClick={() => setActive((value) => !value)}>
              {active ? "Отключить" : "Подключить"}
            </button>
          </>
        }
      />

      {error && (
        <div role="alert" className="alert alert-error alert-soft mb-4 text-sm">
          <span>{error}. Нажмите «Подключить», чтобы переподключиться.</span>
        </div>
      )}

      <Panel flush>
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Пока тихо"
              description="Здесь появляются изменения задач в реальном времени, как только pipeline сохранит события."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Когда</th>
                  <th>Что произошло</th>
                  <th>Задача</th>
                  <th>Проект</th>
                  <th className="text-right">Событий в пачке</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className="whitespace-nowrap text-xs text-base-content/60">
                      <TimeAgo value={row.at} />
                    </td>
                    <td>
                      <span className="badge badge-outline badge-sm">{TYPE_LABELS[row.type] ?? row.type}</span>
                    </td>
                    <td>
                      <Link to={`/issues/${row.issueId}`} className="link link-hover font-mono text-xs">
                        #{row.issueId}
                      </Link>
                    </td>
                    <td className="font-mono text-xs">{row.projectId}</td>
                    <td className="text-right font-mono tabular-nums">+{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
