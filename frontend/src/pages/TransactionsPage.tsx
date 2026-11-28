import { useState } from "react";

import { getTrace, getTransaction, getTransactionSummary, listTransactions } from "../api";
import { dateTime } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import {
  EmptyState,
  ErrorState,
  JsonBlock,
  Loading,
  PageHeader,
  Panel,
  StatCard,
  TimeAgo,
} from "../components/ui";
import type { Transaction } from "../types";

interface SpanRecord {
  span_id?: unknown;
  parent_span_id?: unknown;
  op?: unknown;
  description?: unknown;
  start_timestamp?: unknown;
  timestamp?: unknown;
  status?: unknown;
  tags?: unknown;
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function spanLabel(span: SpanRecord): string {
  const op = typeof span.op === "string" ? span.op : "";
  const description = typeof span.description === "string" ? span.description : "";
  return [op, description].filter(Boolean).join(" · ") || "span";
}

function Waterfall({ transaction }: { transaction: Transaction }) {
  const spans = (transaction.spans ?? []) as SpanRecord[];
  if (spans.length === 0) {
    return <p className="text-sm text-base-content/55">У транзакции нет спанов.</p>;
  }

  const starts = spans.map((span) => numberValue(span.start_timestamp));
  const ends = spans.map((span) => numberValue(span.timestamp));
  const base = Math.min(...starts);
  const total = Math.max(...ends) - base || 1;
  const ordered = [...spans].sort(
    (left, right) => numberValue(left.start_timestamp) - numberValue(right.start_timestamp),
  );

  return (
    <div className="space-y-1.5">
      {ordered.map((span, index) => {
        const start = numberValue(span.start_timestamp);
        const end = numberValue(span.timestamp);
        const offset = Math.max(0, ((start - base) / total) * 100);
        const width = Math.max(1, ((end - start) / total) * 100);
        const failed = span.status === "internal_error" || span.status === "error";
        return (
          <div key={String(span.span_id ?? index)} className="grid grid-cols-[minmax(0,16rem)_1fr_4.5rem] items-center gap-2 text-xs">
            <div className="truncate font-mono text-base-content/70" title={spanLabel(span)}>
              {spanLabel(span)}
            </div>
            <div className="relative h-4 rounded bg-base-300/50">
              <div
                className={`absolute top-0 h-4 rounded ${failed ? "bg-error" : "bg-primary"}`}
                style={{ left: `${offset}%`, width: `${width}%` }}
              />
            </div>
            <div className="text-right tabular-nums text-base-content/55">
              {Math.max(0, Math.round(end - start))} мс
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function TransactionsPage() {
  const { org, project } = useApp();
  const [selected, setSelected] = useState<Transaction | null>(null);
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;

  const rows = useQuery(
    orgSlug && projectSlug ? () => listTransactions(orgSlug, projectSlug, 100) : null,
    [orgSlug, projectSlug],
  );
  const summary = useQuery(
    orgSlug && projectSlug ? () => getTransactionSummary(orgSlug, projectSlug, "24h") : null,
    [orgSlug, projectSlug],
  );
  const trace = useQuery(
    selected?.trace_id && orgSlug && projectSlug
      ? () => getTrace(orgSlug, projectSlug, selected.trace_id as string)
      : null,
    [selected?.trace_id, orgSlug, projectSlug],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;
  if (!project) return <EmptyState title="Выберите проект" description="Транзакции привязаны к проекту." />;

  async function open(row: Transaction) {
    if (!orgSlug || !projectSlug) return;
    setSelected(await getTransaction(orgSlug, projectSlug, row.id));
  }

  return (
    <>
      <PageHeader
        title="Performance"
        description={`${project.name} · транзакций: ${rows.data?.length ?? 0}`}
        actions={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              rows.reload();
              summary.reload();
            }}
          >
            Обновить
          </button>
        }
      />

      {summary.data && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard label="Транзакций за 24ч" value={summary.data.count} />
          <StatCard label="p50" value={summary.data.p50_ms !== null ? `${summary.data.p50_ms} мс` : "—"} />
          <StatCard label="p95" value={summary.data.p95_ms !== null ? `${summary.data.p95_ms} мс` : "—"} />
          <StatCard label="p99" value={summary.data.p99_ms !== null ? `${summary.data.p99_ms} мс` : "—"} />
          <StatCard
            label="Ошибки"
            value={`${(summary.data.error_rate * 100).toFixed(1)}%`}
            hint="статус не ok"
          />
        </div>
      )}

      {rows.error ? (
        <ErrorState message={rows.error} onRetry={rows.reload} />
      ) : !rows.data ? (
        <Loading />
      ) : rows.data.length === 0 ? (
        <EmptyState
          title="Транзакций пока нет"
          description="Они появятся, когда SDK пришлёт envelope item type=transaction."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <Panel flush title="Последние транзакции">
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Название</th>
                    <th>Статус</th>
                    <th className="text-right">Длительность</th>
                    <th>Когда</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.data.map((row) => (
                    <tr
                      key={row.id}
                      className={`cursor-pointer hover:bg-base-300/40 ${selected?.id === row.id ? "bg-base-300/60" : ""}`}
                      onClick={() => void open(row)}
                    >
                      <td className="max-w-xs truncate font-mono text-xs">{row.name}</td>
                      <td>
                        <span className={`badge badge-sm ${row.status === "internal_error" ? "badge-error" : "badge-ghost"}`}>
                          {row.status ?? "—"}
                        </span>
                      </td>
                      <td className="text-right tabular-nums">
                        {row.durationMs !== null ? `${row.durationMs} мс` : "—"}
                      </td>
                      <td className="whitespace-nowrap text-xs text-base-content/55">
                        <TimeAgo value={row.startedAt} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title={selected ? selected.name : "Детали транзакции"}>
            {!selected ? (
              <p className="text-sm text-base-content/55">Выберите транзакцию.</p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-xs text-base-content/45">Начало</div>
                    {dateTime(selected.startedAt)}
                  </div>
                  <div>
                    <div className="text-xs text-base-content/45">Длительность</div>
                    {selected.durationMs ?? "—"} мс
                  </div>
                  <div>
                    <div className="text-xs text-base-content/45">Trace</div>
                    <code className="text-xs">{selected.trace_id ?? "—"}</code>
                  </div>
                  <div>
                    <div className="text-xs text-base-content/45">Span</div>
                    <code className="text-xs">{selected.span_id ?? "—"}</code>
                  </div>
                </div>

                {trace.data && (
                  <div className="rounded-box border border-base-300 p-3 text-xs text-base-content/60">
                    В трейсе {trace.data.transaction_count} транзакций, общая длительность{" "}
                    {trace.data.total_duration_ms} мс
                  </div>
                )}

                <div>
                  <div className="mb-2 text-xs uppercase tracking-wide text-base-content/45">
                    Waterfall спанов
                  </div>
                  <Waterfall transaction={selected} />
                </div>

                <details>
                  <summary className="cursor-pointer text-xs text-base-content/55">Payload</summary>
                  <div className="mt-2">
                    <JsonBlock value={selected.payload ?? selected} />
                  </div>
                </details>
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
