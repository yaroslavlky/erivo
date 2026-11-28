import { listCheckIns } from "../api";
import { dateTime } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, ErrorState, Loading, PageHeader, Panel, TimeAgo } from "../components/ui";

export function UptimePage() {
  const { org } = useApp();
  const orgSlug = org?.slug;
  const rows = useQuery(orgSlug ? () => listCheckIns(orgSlug, 200) : null, [orgSlug]);

  if (!org) return <EmptyState title="Сначала создайте организацию" />;

  return (
    <>
      <PageHeader
        title="Uptime"
        description={`${org.name} · check-in мониторов`}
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
          title="Check-in пока нет"
          description="Они появятся, когда SDK пришлёт envelope item type=check_in."
        />
      ) : (
        <Panel flush title="Последние проверки">
          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Монитор</th>
                  <th>Статус</th>
                  <th className="text-right">Длительность</th>
                  <th>Когда</th>
                </tr>
              </thead>
              <tbody>
                {Array.from(
                  new Map(rows.data.map((row) => [row.monitorSlug, row])).values(),
                ).map((row) => (
                  <tr key={row.id}>
                    <td className="font-mono text-xs">{row.monitorSlug}</td>
                    <td>
                      <span className={`badge badge-sm ${row.status === "error" ? "badge-error" : "badge-success"}`}>
                        {row.status}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">
                      {row.durationMs !== null ? `${row.durationMs} мс` : "—"}
                    </td>
                    <td className="whitespace-nowrap text-xs text-base-content/55">
                      <TimeAgo value={row.timestamp} />
                    </td>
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
