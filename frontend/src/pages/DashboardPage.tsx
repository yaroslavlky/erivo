import { useState } from "react";

import { getDashboard } from "../api";
import { formatCount } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, ErrorState, Loading, PageHeader, Panel, StatCard } from "../components/ui";

const PERIODS = [
  { value: "1h", label: "1 час" },
  { value: "24h", label: "24 часа" },
  { value: "7d", label: "7 дней" },
  { value: "30d", label: "30 дней" },
];

export function DashboardPage() {
  const { org, project } = useApp();
  const [period, setPeriod] = useState("24h");
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;

  const data = useQuery(
    orgSlug ? () => getDashboard(orgSlug, projectSlug ?? null, period) : null,
    [orgSlug, projectSlug, period],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;

  const maxOutcome = Math.max(1, ...(data.data?.outcomes.map((row) => row.count) ?? [1]));

  return (
    <>
      <PageHeader
        title="Обзор"
        description={`${org.name} · ${project ? project.name : "все проекты"} · ${period}`}
        actions={
          <>
            <select
              className="select select-sm w-auto"
              aria-label="Период"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            >
              {PERIODS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm" onClick={data.reload}>
              Обновить
            </button>
          </>
        }
      />

      {data.error ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <Loading />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            <StatCard label="Открытые issues" value={formatCount(data.data.issues.unresolved)} />
            <StatCard label="Решённые" value={formatCount(data.data.issues.resolved)} />
            <StatCard label="События" value={formatCount(data.data.events)} />
            <StatCard label="Транзакции" value={formatCount(data.data.transactions.count)} />
            <StatCard
              label="p95 latency"
              value={
                data.data.transactions.p95_ms !== null
                  ? `${data.data.transactions.p95_ms} мс`
                  : "—"
              }
            />
            <StatCard
              label="Error rate"
              value={`${(data.data.transactions.error_rate * 100).toFixed(1)}%`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Поток событий" description={`Логи: ${formatCount(data.data.logs)}`}>
              <div className="space-y-3">
                {data.data.outcomes.length === 0 ? (
                  <p className="text-sm text-base-content/55">Данных пока нет.</p>
                ) : (
                  data.data.outcomes.map((row) => (
                    <div key={row.outcome}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span>{row.outcome}</span>
                        <span className="font-mono tabular-nums">{formatCount(row.count)}</span>
                      </div>
                      <div className="h-2 rounded bg-base-300">
                        <div
                          className={`h-2 rounded ${
                            row.outcome === "accepted" ? "bg-success" : "bg-warning"
                          }`}
                          style={{ width: `${Math.max(2, (row.count / maxOutcome) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Panel>

            <Panel title="Performance" description="p50 / p95 / p99 по завершённым транзакциям">
              <div className="grid grid-cols-3 gap-3 text-center">
                {[
                  ["p50", data.data.transactions.p50_ms],
                  ["p95", data.data.transactions.p95_ms],
                  ["p99", data.data.transactions.p99_ms],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-box border border-base-300 p-4">
                    <div className="text-xs uppercase text-base-content/45">{label}</div>
                    <div className="mt-2 text-xl font-semibold tabular-nums">
                      {value !== null ? `${value} мс` : "—"}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-base-content/50">
                Сводка по последним 20 000 транзакциям за выбранный период.
              </p>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
