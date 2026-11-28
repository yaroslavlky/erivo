import { useState } from "react";

import {
  createUptimeMonitor,
  deleteUptimeMonitor,
  errorMessage,
  listCheckIns,
  listUptimeMonitors,
} from "../api";
import { dateTime } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, ErrorState, Field, Loading, PageHeader, Panel, TimeAgo } from "../components/ui";
import type { UptimeMonitor } from "../types";

export function UptimePage() {
  const { org, project, notify } = useApp();
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;
  const [form, setForm] = useState({ slug: "", name: "", url: "", interval: "300" });
  const rows = useQuery(orgSlug ? () => listCheckIns(orgSlug, 200) : null, [orgSlug]);
  const monitors = useQuery(
    orgSlug && projectSlug ? () => listUptimeMonitors(orgSlug, projectSlug) : null,
    [orgSlug, projectSlug],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;

  async function add() {
    if (!orgSlug || !projectSlug) return;
    try {
      await createUptimeMonitor(orgSlug, projectSlug, {
        slug: form.slug.trim() || form.name.trim().toLowerCase().replace(/\s+/g, "-"),
        name: form.name.trim() || form.url.trim(),
        url: form.url.trim(),
        interval_seconds: Number(form.interval) || 300,
        timeout_seconds: 10,
        expected_status: 200,
        is_active: true,
      });
      setForm({ slug: "", name: "", url: "", interval: "300" });
      monitors.reload();
      notify("Монитор создан", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function remove(monitor: UptimeMonitor) {
    if (!orgSlug || !projectSlug) return;
    try {
      await deleteUptimeMonitor(orgSlug, projectSlug, monitor.id);
      monitors.reload();
      notify("Монитор удалён", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  return (
    <>
      <PageHeader
        title="Uptime"
        description={`${org.name} · ${project ? project.name : "check-in мониторы"}`}
        actions={
          <button type="button" className="btn btn-sm" onClick={() => { rows.reload(); monitors.reload(); }}>
            Обновить
          </button>
        }
      />

      {project && (
        <Panel title="Активные проверки" description="Сервер периодически делает HTTP GET и пишет check-in." className="mb-4">
          <div className="mb-4 grid gap-3 md:grid-cols-[1fr_1fr_2fr_8rem_auto]">
            <Field label="Slug"><input className="input input-sm" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} /></Field>
            <Field label="Название"><input className="input input-sm" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
            <Field label="URL"><input className="input input-sm font-mono" value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} placeholder="https://example.com/health" /></Field>
            <Field label="Интервал, с"><input className="input input-sm" type="number" min={30} value={form.interval} onChange={(event) => setForm({ ...form, interval: event.target.value })} /></Field>
            <div className="flex items-end"><button type="button" className="btn btn-sm" onClick={() => void add()}>Добавить</button></div>
          </div>
          {monitors.data && monitors.data.length > 0 ? (
            <ul className="divide-y divide-base-300">
              {monitors.data.map((monitor) => (
                <li key={monitor.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <code className="font-mono text-xs">{monitor.slug}</code>
                  <span className="truncate text-base-content/70">{monitor.url}</span>
                  <span className={`badge badge-sm ${monitor.last_status === "error" ? "badge-error" : monitor.last_status === "ok" ? "badge-success" : "badge-ghost"}`}>
                    {monitor.last_status ?? "нет данных"}
                  </span>
                  <span className="text-xs text-base-content/45">{monitor.interval_seconds} с</span>
                  <button type="button" className="btn btn-ghost btn-xs ml-auto text-error" onClick={() => void remove(monitor)}>Удалить</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-base-content/55">Мониторов пока нет.</p>
          )}
        </Panel>
      )}

      {rows.error ? (
        <ErrorState message={rows.error} onRetry={rows.reload} />
      ) : !rows.data ? (
        <Loading />
      ) : rows.data.length === 0 ? (
        <EmptyState title="Check-in пока нет" description="Они появятся, когда SDK пришлёт check_in или сработает активный монитор." />
      ) : (
        <Panel flush title="Последние проверки">
          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead><tr><th>Монитор</th><th>Статус</th><th className="text-right">Длительность</th><th>Когда</th></tr></thead>
              <tbody>
                {Array.from(new Map(rows.data.map((row) => [row.monitorSlug, row])).values()).map((row) => (
                  <tr key={row.id}>
                    <td className="font-mono text-xs">{row.monitorSlug}</td>
                    <td><span className={`badge badge-sm ${row.status === "error" ? "badge-error" : "badge-success"}`}>{row.status}</span></td>
                    <td className="text-right tabular-nums">{row.durationMs !== null ? `${row.durationMs} мс` : "—"}</td>
                    <td className="whitespace-nowrap text-xs text-base-content/55"><TimeAgo value={row.timestamp} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-base-300 p-4 text-xs text-base-content/45">
            Последняя проверка на монитор. История: {rows.data.length} записей.
            {rows.data[0] && ` Обновлено ${dateTime(rows.data[0].timestamp)}.`}
          </div>
        </Panel>
      )}
    </>
  );
}
