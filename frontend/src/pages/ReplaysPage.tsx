import { useState } from "react";

import { getReplay, listReplays } from "../api";
import { dateTime } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, ErrorState, JsonBlock, Loading, PageHeader, Panel, TimeAgo } from "../components/ui";
import type { ReplayDetail } from "../types";

export function ReplaysPage() {
  const { org, project } = useApp();
  const [selected, setSelected] = useState<ReplayDetail | null>(null);
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;
  const rows = useQuery(
    orgSlug && projectSlug ? () => listReplays(orgSlug, projectSlug) : null,
    [orgSlug, projectSlug],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;
  if (!project) return <EmptyState title="Выберите проект" description="Replay привязан к проекту." />;

  async function open(replayId: string) {
    if (!orgSlug || !projectSlug) return;
    setSelected(await getReplay(orgSlug, projectSlug, replayId));
  }

  return (
    <>
      <PageHeader
        title="Replays"
        description={`${project.name} · сессий: ${rows.data?.length ?? 0}`}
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
          title="Replay пока нет"
          description="SDK должен присылать envelope items replay_event и replay_recording."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <Panel flush title="Сессии">
            <div className="max-h-[65vh] overflow-auto">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Replay</th>
                    <th className="text-right">Сегментов</th>
                    <th>Последний</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.data.map((row) => (
                    <tr
                      key={row.replay_id}
                      className="cursor-pointer hover:bg-base-300/40"
                      onClick={() => void open(row.replay_id)}
                    >
                      <td className="font-mono text-xs">{row.replay_id.slice(0, 12)}…</td>
                      <td className="text-right tabular-nums">{row.segment_count}</td>
                      <td className="whitespace-nowrap text-xs text-base-content/55">
                        <TimeAgo value={row.last_seen} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title={selected ? "Сегменты replay" : "Детали"}>
            {!selected ? (
              <p className="text-sm text-base-content/55">Выберите replay.</p>
            ) : (
              <div className="space-y-3">
                <div className="text-xs text-base-content/55">
                  {selected.replay_id} · {selected.segments.length} сегментов
                </div>
                {selected.segments.map((segment) => (
                  <details key={`${segment.kind}-${segment.segment_id}`} className="rounded-box border border-base-300 p-3">
                    <summary className="cursor-pointer text-sm">
                      {segment.kind} · сегмент {segment.segment_id} · {dateTime(segment.timestamp)}
                    </summary>
                    <div className="mt-2">
                      <JsonBlock value={segment.payload} />
                    </div>
                  </details>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
