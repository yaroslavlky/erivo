import { useState } from "react";

import { getProfile, listProfiles } from "../api";
import { dateTime } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, ErrorState, JsonBlock, Loading, PageHeader, Panel, TimeAgo } from "../components/ui";
import type { Profile } from "../types";

interface FlameNode {
  name: string;
  file: string;
  count: number;
  children: FlameNode[];
}

interface FlameFrame {
  node: FlameNode;
  depth: number;
  offset: number;
  width: number;
}

function flamegraph(payload: Record<string, unknown>): { frames: FlameFrame[]; total: number } {
  const profile = (payload.profile ?? payload) as Record<string, unknown>;
  const frames = Array.isArray(profile.frames) ? profile.frames : [];
  const stacks = Array.isArray(profile.stacks) ? profile.stacks : [];
  const samples = Array.isArray(profile.samples) ? profile.samples : [];
  if (frames.length === 0 || stacks.length === 0 || samples.length === 0) {
    return { frames: [], total: 0 };
  }

  const root: FlameNode = { name: "root", file: "", count: 0, children: [] };
  for (const sample of samples) {
    const stackId = Number((sample as Record<string, unknown>).stack_id);
    const stack = stacks[stackId];
    if (!Array.isArray(stack)) continue;
    root.count += 1;
    let node = root;
    for (const frameId of [...stack].reverse()) {
      const frame = (frames[Number(frameId)] ?? {}) as Record<string, unknown>;
      const name = String(frame.function ?? "unknown");
      const file = String(frame.filename ?? frame.module ?? "");
      let child = node.children.find((item) => item.name === name && item.file === file);
      if (!child) {
        child = { name, file, count: 0, children: [] };
        node.children.push(child);
      }
      child.count += 1;
      node = child;
    }
  }

  const total = root.count;
  const result: FlameFrame[] = [];
  function layout(node: FlameNode, depth: number, offset: number, width: number) {
    if (depth > 18 || width < 0.5) return;
    result.push({ node, depth, offset, width });
    let childOffset = offset;
    for (const child of [...node.children].sort((left, right) => right.count - left.count)) {
      const childWidth = (child.count / total) * 100;
      layout(child, depth + 1, childOffset, childWidth);
      childOffset += childWidth;
    }
  }
  layout(root, 0, 0, 100);
  return { frames: result, total };
}

function Flamegraph({ payload }: { payload: Record<string, unknown> }) {
  const { frames, total } = flamegraph(payload);
  if (frames.length === 0) return null;
  const maxDepth = Math.max(...frames.map((frame) => frame.depth));
  return (
    <div className="overflow-x-auto rounded-box border border-base-300 p-3">
      <div className="relative" style={{ height: `${(maxDepth + 1) * 22}px`, minWidth: "640px" }}>
        {frames.map((frame, index) => (
          <div
            key={`${frame.node.name}-${frame.depth}-${index}`}
            className="absolute h-5 overflow-hidden rounded-sm border border-base-100/20 px-1 text-[10px] leading-5 text-base-content/80 hover:z-10 hover:ring-2 hover:ring-primary"
            title={`${frame.node.name} · ${frame.node.file} · ${((frame.node.count / total) * 100).toFixed(1)}%`}
            style={{
              left: `${frame.offset}%`,
              width: `${Math.max(0.4, frame.width)}%`,
              top: `${frame.depth * 22}px`,
              backgroundColor: `hsl(${(frame.node.name.length * 67 + frame.depth * 29) % 360} 45% 42%)`,
            }}
          >
            {frame.node.name}
          </div>
        ))}
      </div>
    </div>
  );
}

function topFunctions(payload: Record<string, unknown>) {
  const profile = (payload.profile ?? payload) as Record<string, unknown>;
  const frames = Array.isArray(profile.frames) ? profile.frames : [];
  const stacks = Array.isArray(profile.stacks) ? profile.stacks : [];
  const samples = Array.isArray(profile.samples) ? profile.samples : [];
  if (frames.length === 0 || stacks.length === 0 || samples.length === 0) return [];

  const counts = new Map<number, number>();
  for (const sample of samples) {
    const stackId = Number((sample as Record<string, unknown>).stack_id);
    const stack = stacks[stackId];
    if (!Array.isArray(stack)) continue;
    for (const frameId of stack) {
      const id = Number(frameId);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([frameId, count]) => {
      const frame = (frames[frameId] ?? {}) as Record<string, unknown>;
      return {
        function: String(frame.function ?? "unknown"),
        file: String(frame.filename ?? frame.module ?? ""),
        count,
      };
    })
    .sort((left, right) => right.count - left.count)
    .slice(0, 20);
}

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
                <div>
                  <div className="mb-2 text-xs uppercase tracking-wide text-base-content/45">
                    Flamegraph
                  </div>
                  <Flamegraph payload={selected.payload} />
                </div>
                {(() => {
                  const functions = topFunctions(selected.payload);
                  return functions.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="table table-sm">
                        <thead>
                          <tr>
                            <th>Функция</th>
                            <th>Файл</th>
                            <th className="text-right">Сэмплов</th>
                          </tr>
                        </thead>
                        <tbody>
                          {functions.map((row, index) => (
                            <tr key={`${row.function}-${index}`}>
                              <td className="font-mono text-xs">{row.function}</td>
                              <td className="max-w-xs truncate font-mono text-xs text-base-content/55">
                                {row.file || "—"}
                              </td>
                              <td className="text-right tabular-nums">{row.count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-base-content/55">
                      В payload нет стандартных samples/stacks/frames.
                    </p>
                  );
                })()}
                <details>
                  <summary className="cursor-pointer text-xs text-base-content/55">Raw payload</summary>
                  <div className="mt-2">
                    <JsonBlock value={selected.payload} />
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
