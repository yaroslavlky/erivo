import { useState } from "react";

import { getTransaction, listTransactions } from "../api";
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
  TimeAgo,
} from "../components/ui";
import type { Transaction } from "../types";

export function TransactionsPage() {
  const { org, project } = useApp();
  const [selected, setSelected] = useState<Transaction | null>(null);
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;
  const rows = useQuery(
    orgSlug && projectSlug
      ? () => listTransactions(orgSlug, projectSlug, 100)
      : null,
    [orgSlug, projectSlug],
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
          <button type="button" className="btn btn-sm" onClick={rows.reload}>
            Обновить
          </button>
        }
      />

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
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <Panel flush title="Транзакции">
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
                      className="cursor-pointer hover:bg-base-300/40"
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
                <JsonBlock value={selected.payload ?? selected} />
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
