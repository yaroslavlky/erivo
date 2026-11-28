import { useState } from "react";

import { getProfile, listProfiles } from "../api";
import { dateTime } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, ErrorState, JsonBlock, Loading, PageHeader, Panel, TimeAgo } from "../components/ui";
import type { Profile } from "../types";

export function ProfilesPage() {
  const { org, project } = useApp();
  const [selected, setSelected] = useState<Profile | null>(null);
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;
  const rows = useQuery(
    orgSlug && projectSlug ? () => listProfiles(orgSlug, projectSlug) : null,
    [orgSlug, projectSlug],
  );

  if (!org) return <EmptyState title="Сначала создайте организацию" />;
  if (!project) return <EmptyState title="Выберите проект" description="Профили привязаны к проекту." />;

  async function open(profileId: string) {
    if (!orgSlug || !projectSlug) return;
    setSelected(await getProfile(orgSlug, projectSlug, profileId));
  }

  return (
    <>
      <PageHeader
        title="Profiles"
        description={`${project.name} · профилей: ${rows.data?.length ?? 0}`}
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
          title="Профилей пока нет"
          description="SDK должен присылать envelope item profile."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <Panel flush title="Профили">
            <div className="max-h-[65vh] overflow-auto">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Время</th>
                    <th>Платформа</th>
                    <th>Релиз</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.data.map((row) => (
                    <tr
                      key={row.id}
                      className="cursor-pointer hover:bg-base-300/40"
                      onClick={() => void open(row.id)}
                    >
                      <td className="whitespace-nowrap text-xs">
                        <TimeAgo value={row.timestamp} />
                      </td>
                      <td className="text-xs">{row.platform ?? "—"}</td>
                      <td className="text-xs">{row.release ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title={selected ? "Профиль" : "Детали"}>
            {!selected ? (
              <p className="text-sm text-base-content/55">Выберите профиль.</p>
            ) : (
              <div className="space-y-3">
                <div className="text-xs text-base-content/55">
                  {dateTime(selected.timestamp)} · {selected.platform ?? "unknown"}
                </div>
                <JsonBlock value={selected.payload} />
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
