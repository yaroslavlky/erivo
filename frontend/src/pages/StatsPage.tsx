import { useState } from "react";

import { organizationStats, projectStats } from "../api";
import { formatCount } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, Loading, PageHeader, Panel, StatCard, TimeAgo } from "../components/ui";
import type { Outcome } from "../types";

const OUTCOMES: Array<{ id: string; label: string }> = [
  { id: "accepted", label: "Принято" },
  { id: "filtered", label: "Отфильтровано" },
  { id: "rate_limited", label: "Превышен лимит" },
  { id: "dropped", label: "Отброшено" },
  { id: "invalid", label: "Некорректные" },
];

type Scope = "organization" | "project";

function totals(rows: Outcome[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const row of rows) {
    result[row.outcome] = (result[row.outcome] ?? 0) + Number(row.count);
  }
  return result;
}

function byHour(rows: Outcome[]): Array<[string, Record<string, number>]> {
  const map = new Map<string, Record<string, number>>();
  for (const row of rows) {
    const current = map.get(row.bucket) ?? {};
    current[row.outcome] = (current[row.outcome] ?? 0) + Number(row.count);
    map.set(row.bucket, current);
  }
  return [...map.entries()].sort((left, right) => right[0].localeCompare(left[0])).slice(0, 48);
}

export function StatsPage() {
  const { org, project } = useApp();
  const [scope, setScope] = useState<Scope>("organization");
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;

  const rows = useQuery(
    orgSlug
      ? () =>
          scope === "project" && projectSlug
            ? projectStats(orgSlug, projectSlug)
            : organizationStats(orgSlug)
      : null,
    [orgSlug, projectSlug, scope],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;

  const data = rows.data ?? [];
  const sums = totals(data);
  const hours = byHour(data);
  const accepted = sums.accepted ?? 0;
  const rejected = data.reduce((total, row) => (row.outcome === "accepted" ? total : total + Number(row.count)), 0);

  return (
    <>
      <PageHeader
        title="Статистика"
        description="Что приняли сервер, что отфильтровали и что отбросили"
        actions={
          <div role="tablist" className="tabs tabs-box bg-base-200">
            <button
              type="button"
              role="tab"
              className={`tab ${scope === "organization" ? "tab-active" : ""}`}
              onClick={() => setScope("organization")}
            >
              Организация
            </button>
            <button
              type="button"
              role="tab"
              className={`tab ${scope === "project" ? "tab-active" : ""}`}
              disabled={!project}
              onClick={() => setScope("project")}
            >
              {project ? project.name : "Проект"}
            </button>
          </div>
        }
      />

      {rows.error ? (
        <p className="text-sm text-error">{rows.error}</p>
      ) : !rows.data ? (
        <Loading />
      ) : data.length === 0 ? (
        <EmptyState
          title="Данных пока нет"
          description="Статистика появится после первых событий. Отправьте тестовую ошибку из шапки."
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Принято" value={formatCount(accepted)} />
            <StatCard label="Отфильтровано" value={formatCount(sums.filtered ?? 0)} />
            <StatCard label="Превышен лимит" value={formatCount(sums.rate_limited ?? 0)} />
            <StatCard
              label="Потери"
              value={formatCount(rejected - (sums.filtered ?? 0))}
              hint="Отброшено и некорректные"
            />
          </div>

          <Panel flush title="По часам" description="Последние 48 часов с данными">
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Час</th>
                    {OUTCOMES.map((item) => (
                      <th key={item.id} className="text-right">
                        {item.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {hours.map(([bucket, counts]) => (
                    <tr key={bucket}>
                      <td className="whitespace-nowrap text-sm">
                        <TimeAgo value={bucket} />
                      </td>
                      {OUTCOMES.map((item) => (
                        <td key={item.id} className="text-right font-mono tabular-nums text-base-content/80">
                          {counts[item.id] ? formatCount(counts[item.id]) : "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
