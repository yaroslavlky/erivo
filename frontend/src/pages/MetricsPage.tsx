import { useState } from "react";

import { listMetrics, metricSummary } from "../api";
import { dateTime } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, ErrorState, Loading, PageHeader, Panel, StatCard } from "../components/ui";

const PERIODS = ["1h", "24h", "7d", "30d"];

export function MetricsPage() {
  const { org, project } = useApp();
  const [period, setPeriod] = useState("24h");
  const [selected, setSelected] = useState("");
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;
  const summary = useQuery(
    orgSlug && projectSlug ? () => metricSummary(orgSlug, projectSlug, period) : null,
    [orgSlug, projectSlug, period],
  );
  const points = useQuery(
    orgSlug && projectSlug ? () => listMetrics(orgSlug, projectSlug, period, selected || undefined) : null,
    [orgSlug, projectSlug, period, selected],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;
  if (!project) return <EmptyState title="Выберите проект" description="Метрики привязаны к проекту." />;

  return (
    <>
      <PageHeader
        title="Metrics"
        description={`${project.name} · SDK trace_metric`}
        actions={
          <>
            <select className="select select-sm w-auto" value={period} onChange={(event) => setPeriod(event.target.value)}>
              {PERIODS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <button type="button" className="btn btn-sm" onClick={() => { summary.reload(); points.reload(); }}>
              Обновить
            </button>
          </>
        }
      />
      {summary.error ? (
        <ErrorState message={summary.error} onRetry={summary.reload} />
      ) : !summary.data ? (
        <Loading />
      ) : summary.data.length === 0 ? (
        <EmptyState title="Метрик пока нет" description="SDK должен присылать envelope item type=trace_metric." />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {summary.data.slice(0, 4).map((item) => (
              <StatCard
                key={item.name}
                label={item.name}
                value={item.type === "counter" ? item.sum.toFixed(0) : item.avg.toFixed(2)}
                hint={`${item.type} · n=${item.count}${item.unit ? ` · ${item.unit}` : ""}`}
              />
            ))}
          </div>
          <Panel flush title="Метрики">
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Имя</th>
                    <th>Тип</th>
                    <th className="text-right">n</th>
                    <th className="text-right">avg</th>
                    <th className="text-right">p50</th>
                    <th className="text-right">p95</th>
                    <th className="text-right">min</th>
                    <th className="text-right">max</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.data.map((item) => (
                    <tr
                      key={`${item.name}-${item.type}`}
                      className="cursor-pointer hover:bg-base-300/40"
                      onClick={() => setSelected(item.name)}
                    >
                      <td className="font-mono text-xs">{item.name}</td>
                      <td className="text-xs">{item.type}</td>
                      <td className="text-right tabular-nums">{item.count}</td>
                      <td className="text-right tabular-nums">{item.avg.toFixed(2)}</td>
                      <td className="text-right tabular-nums">{item.p50.toFixed(2)}</td>
                      <td className="text-right tabular-nums">{item.p95.toFixed(2)}</td>
                      <td className="text-right tabular-nums">{item.min.toFixed(2)}</td>
                      <td className="text-right tabular-nums">{item.max.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title={selected ? `Точки: ${selected}` : "Последние точки"}>
            {!points.data ? (
              <Loading />
            ) : points.data.length === 0 ? (
              <p className="text-sm text-base-content/55">Нет точек за период.</p>
            ) : (
              <div className="max-h-80 overflow-auto">
                <table className="table table-sm">
                  <thead>
                    <tr>
                      <th>Время</th>
                      <th>Метрика</th>
                      <th className="text-right">Значение</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.data.slice(0, 100).map((point) => (
                      <tr key={point.id}>
                        <td className="whitespace-nowrap text-xs">{dateTime(point.timestamp)}</td>
                        <td className="font-mono text-xs">{point.name}</td>
                        <td className="text-right tabular-nums">
                          {point.value} {point.unit ?? ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
