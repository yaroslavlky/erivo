import { useState, type FormEvent } from "react";

import {
  createDashboard,
  deleteDashboard,
  errorMessage,
  getDashboard,
  listDashboards,
  metricSummary,
} from "../api";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, Field, Loading, Modal, PageHeader, Panel, StatCard } from "../components/ui";
import type { DashboardConfig, DashboardWidget } from "../types";

const WIDGET_TYPES: DashboardWidget["type"][] = [
  "issues",
  "events",
  "transactions",
  "p50",
  "p95",
  "p99",
  "logs",
  "outcomes",
  "metric",
];

const DEFAULT_WIDGETS: DashboardWidget[] = [
  { type: "issues", title: "Открытые issues", project_slug: null, metric_name: null },
  { type: "events", title: "События", project_slug: null, metric_name: null },
  { type: "p95", title: "p95 latency", project_slug: null, metric_name: null },
  { type: "logs", title: "Логи", project_slug: null, metric_name: null },
];

function widgetValue(widget: DashboardWidget, summary: Record<string, unknown>, metrics: Array<Record<string, unknown>>): string {
  const transactions = summary.transactions as Record<string, unknown> | undefined;
  switch (widget.type) {
    case "issues": return String((summary.issues as Record<string, unknown>)?.unresolved ?? "—");
    case "events": return String(summary.events ?? "—");
    case "transactions": return String(transactions?.count ?? "—");
    case "p50": return transactions?.p50_ms != null ? `${transactions.p50_ms} мс` : "—";
    case "p95": return transactions?.p95_ms != null ? `${transactions.p95_ms} мс` : "—";
    case "p99": return transactions?.p99_ms != null ? `${transactions.p99_ms} мс` : "—";
    case "logs": return String(summary.logs ?? "—");
    case "outcomes": return String((summary.outcomes as Array<Record<string, unknown>> | undefined)?.reduce((sum, row) => sum + Number(row.count ?? 0), 0) ?? "—");
    case "metric": {
      const row = metrics.find((item) => item.name === widget.metric_name);
      return row ? `${Number(row.avg).toFixed(2)}${row.unit ? ` ${row.unit}` : ""}` : "—";
    }
    default: return "—";
  }
}

export function DashboardsPage() {
  const { org, project, notify, confirm } = useApp();
  const orgSlug = org?.slug;
  const dashboards = useQuery(orgSlug ? () => listDashboards(orgSlug) : null, [orgSlug]);
  const [selected, setSelected] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [widgets, setWidgets] = useState<DashboardWidget[]>(DEFAULT_WIDGETS);
  const [busy, setBusy] = useState(false);

  const current: DashboardConfig | null =
    dashboards.data?.find((item) => item.id === selected) ?? dashboards.data?.[0] ?? null;
  const summary = useQuery(
    orgSlug && current ? () => getDashboard(orgSlug, project?.slug ?? null, "24h") : null,
    [orgSlug, project?.slug, current?.id],
  );
  const metrics = useQuery(
    orgSlug && current && project?.slug && current.widgets.some((w) => w.type === "metric")
      ? () => metricSummary(orgSlug, project.slug, "24h")
      : null,
    [orgSlug, project?.slug, current?.id],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;

  function patchWidget(index: number, changes: Partial<DashboardWidget>) {
    setWidgets((currentWidgets) =>
      currentWidgets.map((widget, itemIndex) => (itemIndex === index ? { ...widget, ...changes } : widget)),
    );
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!orgSlug || !name.trim()) return;
    setBusy(true);
    try {
      const created = await createDashboard(orgSlug, {
        name: name.trim(),
        widgets,
        shared: false,
      });
      dashboards.reload();
      setSelected(created.id);
      setCreateOpen(false);
      setName("");
      setWidgets(DEFAULT_WIDGETS);
      notify("Дашборд создан", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(dashboard: DashboardConfig) {
    if (!orgSlug) return;
    const ok = await confirm({ title: `Удалить «${dashboard.name}»?`, confirmLabel: "Удалить", danger: true });
    if (!ok) return;
    try {
      await deleteDashboard(orgSlug, dashboard.id);
      dashboards.reload();
      setSelected(null);
      notify("Дашборд удалён", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  return (
    <>
      <PageHeader
        title="Дашборды"
        description={`${org.name} · сохранённых: ${dashboards.data?.length ?? 0}`}
        actions={
          <button type="button" className="btn btn-sm" onClick={() => setCreateOpen(true)}>
            Новый дашборд
          </button>
        }
      />
      {!dashboards.data ? (
        <Loading />
      ) : dashboards.data.length === 0 ? (
        <EmptyState title="Дашбордов пока нет" action={<button type="button" className="btn btn-sm" onClick={() => setCreateOpen(true)}>Создать</button>} />
      ) : (
        <div className="space-y-4">
          <div className="tabs tabs-box bg-base-200">
            {dashboards.data.map((dashboard) => (
              <button
                key={dashboard.id}
                type="button"
                className={`tab ${current?.id === dashboard.id ? "tab-active" : ""}`}
                onClick={() => setSelected(dashboard.id)}
              >
                {dashboard.name}
              </button>
            ))}
          </div>
          {current && (
            <Panel
              title={current.name}
              actions={
                <button type="button" className="btn btn-ghost btn-sm text-error" onClick={() => void remove(current)}>
                  Удалить
                </button>
              }
            >
              {!summary.data ? (
                <Loading />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {current.widgets.map((widget, index) => (
                    <StatCard
                      key={`${widget.type}-${index}`}
                      label={widget.title || widget.type}
                      value={widgetValue(
                        widget,
                        summary.data as unknown as Record<string, unknown>,
                        (metrics.data ?? []) as unknown as Array<Record<string, unknown>>,
                      )}
                    />
                  ))}
                </div>
              )}
            </Panel>
          )}
        </div>
      )}

      <Modal
        open={createOpen}
        title="Новый дашборд"
        onClose={() => setCreateOpen(false)}
        wide
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setCreateOpen(false)}>Отмена</button>
            <button type="submit" form="dashboard-form" className="btn btn-primary" disabled={busy}>Создать</button>
          </>
        }
      >
        <form id="dashboard-form" className="space-y-4" onSubmit={(event) => void save(event)}>
          <Field label="Название">
            <input className="input w-full" value={name} onChange={(event) => setName(event.target.value)} required />
          </Field>
          <div className="space-y-2">
            {widgets.map((widget, index) => (
              <div key={index} className="grid gap-2 md:grid-cols-[10rem_1fr_1fr_auto]">
                <select className="select select-sm" value={widget.type} onChange={(event) => patchWidget(index, { type: event.target.value as DashboardWidget["type"] })}>
                  {WIDGET_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <input className="input input-sm" value={widget.title} placeholder="Заголовок" onChange={(event) => patchWidget(index, { title: event.target.value })} />
                <input className="input input-sm font-mono" value={widget.metric_name ?? ""} placeholder={widget.type === "metric" ? "metric.name" : "не используется"} disabled={widget.type !== "metric"} onChange={(event) => patchWidget(index, { metric_name: event.target.value || null })} />
                <button type="button" className="btn btn-ghost btn-sm text-error" onClick={() => setWidgets(widgets.filter((_, itemIndex) => itemIndex !== index))}>×</button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setWidgets([...widgets, { type: "metric", title: "Метрика", project_slug: null, metric_name: "" }])}>
              Добавить виджет
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
