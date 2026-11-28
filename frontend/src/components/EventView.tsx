import { useState, type ReactNode } from "react";

import { dateTime, relativeTime } from "../app/format";
import type { CommitInfo, EventDetail, RepositoryConfig } from "../types";
import { JsonBlock, KeyValues } from "./ui";

interface Frame {
  filename?: string;
  abs_path?: string;
  module?: string;
  function?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
  context_line?: string;
  pre_context?: string[];
  post_context?: string[];
  vars?: Record<string, unknown>;
}

interface ExceptionValue {
  type?: string;
  value?: string;
  stacktrace?: { frames?: Frame[] };
}

interface Breadcrumb {
  timestamp?: string;
  type?: string;
  category?: string;
  level?: string;
  message?: string;
  data?: unknown;
}

const SENSITIVE = /(password|passwd|secret|token|authorization|cookie|api[_-]?key|access[_-]?key|private[_-]?key|session|card[_-]?number|ssn)/i;

function exceptionsOf(event: EventDetail): ExceptionValue[] {
  const raw = event.exception as { values?: ExceptionValue[] } | undefined;
  return raw?.values ?? [];
}

function tagsOf(event: EventDetail): Array<[string, string]> {
  const raw: unknown = event.tags;
  if (Array.isArray(raw)) {
    return raw.flatMap((item): Array<[string, string]> =>
      Array.isArray(item) && item.length === 2 ? [[String(item[0]), String(item[1])]] : [],
    );
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>).map(([key, value]) => [key, String(value)]);
  }
  return [];
}

function breadcrumbsOf(event: EventDetail): Breadcrumb[] {
  const raw: unknown = event.breadcrumbs;
  if (Array.isArray(raw)) return raw as Breadcrumb[];
  if (raw && typeof raw === "object") {
    const values = (raw as { values?: unknown }).values;
    if (Array.isArray(values)) return values as Breadcrumb[];
  }
  return [];
}

function userOf(event: EventDetail): string {
  const user = event.user as { email?: string; id?: string; ip_address?: string } | undefined;
  return user?.email ?? user?.id ?? user?.ip_address ?? "—";
}

function safeValue(key: string, value: unknown): string {
  if (SENSITIVE.test(key)) return "[Filtered]";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function fileUrl(
  repository: RepositoryConfig | null | undefined,
  commit: CommitInfo | null | undefined,
  filename: string | undefined,
  line: number | undefined,
): string | null {
  if (!repository?.url || !filename) return null;
  const ref = commit?.ref || repository.branch || "main";
  const path = filename.replace(/^\/+/, "");
  if (repository.provider === "gitlab") {
    return `${repository.url}/-/blob/${ref}/${path}${line ? `#L${line}` : ""}`;
  }
  return `${repository.url}/blob/${ref}/${path}${line ? `#L${line}` : ""}`;
}

export function EventView({
  event,
  repository = null,
  commit = null,
}: {
  event: EventDetail;
  repository?: RepositoryConfig | null;
  commit?: CommitInfo | null;
}) {
  const exceptions = exceptionsOf(event);
  const breadcrumbs = breadcrumbsOf(event);
  const tags = tagsOf(event);
  const [showSystem, setShowSystem] = useState(false);
  const frames = exceptions.flatMap((item) => item.stacktrace?.frames ?? []);
  const systemCount = frames.filter((frame) => frame.in_app === false).length;

  const facts: Array<[string, ReactNode]> = [
    ["Event ID", <code key="id" className="font-mono text-xs">{event.eventID}</code>],
    ["Время", dateTime(event.dateCreated)],
    ["Релиз", event.release ?? "—"],
    ["Окружение", event.environment ?? "—"],
    ["Платформа", event.platform || "—"],
    ["Пользователь", userOf(event)],
  ];

  return (
    <div className="space-y-5">
      <div className="break-words text-base font-medium">{event.message || event.title}</div>

      {commit || event.release ? (
        <div className="rounded-box border border-base-300 bg-base-100 px-4 py-3 text-sm">
          <div className="text-xs uppercase tracking-wide text-base-content/45">Suspect commit</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {commit?.url ? (
              <a className="link link-hover font-mono" href={commit.url} target="_blank" rel="noreferrer">
                {commit.ref.slice(0, 12)}
              </a>
            ) : (
              <span className="font-mono">{commit?.ref ?? event.release}</span>
            )}
            {commit?.author && <span className="text-base-content/70">{commit.author}</span>}
            {commit?.date && <span className="text-xs text-base-content/50">{dateTime(commit.date)}</span>}
          </div>
          {commit?.message && <div className="mt-1 text-base-content/70">{commit.message}</div>}
          {!commit && event.release && (
            <div className="mt-1 text-xs text-base-content/45">
              Коммит не найден: настройте репозиторий проекта или укажите ref релиза.
            </div>
          )}
        </div>
      ) : null}

      {breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}

      {exceptions.map((item, index) => (
        <div key={index} className="space-y-3">
          <div className="rounded-box border border-base-300 bg-base-100 p-4">
            <div className="font-mono text-sm font-semibold">{item.type ?? "Error"}</div>
            {item.value && <div className="mt-1 break-words text-sm text-base-content/70">{item.value}</div>}
          </div>

          {systemCount > 0 && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-base-content/60">
              <input
                type="checkbox"
                className="toggle toggle-sm"
                checked={showSystem}
                onChange={(change) => setShowSystem(change.target.checked)}
              />
              Показать системные фреймы ({systemCount})
            </label>
          )}

          <Frames
            frames={item.stacktrace?.frames ?? []}
            showSystem={showSystem}
            repository={repository}
            commit={commit}
          />
        </div>
      ))}

      <KeyValues items={facts} />

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map(([key, value]) => (
            <span key={key} className="badge badge-outline badge-sm font-mono">
              {key}: {value}
            </span>
          ))}
        </div>
      )}

      <details className="collapse collapse-arrow border border-base-300 bg-base-100">
        <summary className="collapse-title text-sm font-medium">Сырой JSON</summary>
        <div className="collapse-content">
          <JsonBlock value={event} />
        </div>
      </details>
    </div>
  );
}

function Frames({
  frames,
  showSystem,
  repository,
  commit,
}: {
  frames: Frame[];
  showSystem: boolean;
  repository: RepositoryConfig | null;
  commit: CommitInfo | null;
}) {
  if (frames.length === 0) return null;
  const visible = frames
    .filter((frame) => showSystem || frame.in_app !== false)
    .slice()
    .reverse();
  if (visible.length === 0) {
    return <p className="text-sm text-base-content/50">Только системные фреймы. Включите их отображение.</p>;
  }

  return (
    <div className="space-y-3">
      {visible.map((frame, index) => (
        <FrameCard
          key={index}
          frame={frame}
          repository={repository}
          commit={commit}
        />
      ))}
    </div>
  );
}

function FrameCard({
  frame,
  repository,
  commit,
}: {
  frame: Frame;
  repository: RepositoryConfig | null;
  commit: CommitInfo | null;
}) {
  const inApp = frame.in_app !== false;
  const filename = frame.filename ?? frame.abs_path ?? frame.module ?? "?";
  const link = fileUrl(repository, commit, frame.filename ?? frame.abs_path, frame.lineno);
  const locals = Object.entries(frame.vars ?? {});
  const pre = frame.pre_context ?? [];
  const post = frame.post_context ?? [];
  const hasContext = frame.context_line !== undefined || pre.length > 0 || post.length > 0;
  const firstLine = Math.max(1, (frame.lineno ?? 1) - pre.length);

  return (
    <div className={`rounded-box border bg-base-100 ${inApp ? "border-base-300" : "border-base-300/50"}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-base-300 px-4 py-2.5">
        <span className={`badge badge-sm ${inApp ? "badge-outline" : "badge-ghost text-base-content/50"}`}>
          {inApp ? "In-App" : "System"}
        </span>
        <span className="font-mono text-sm">{frame.function ?? "?"}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-base-content/55">
          {filename}
          {frame.lineno ? `:${frame.lineno}` : ""}
          {frame.colno ? `:${frame.colno}` : ""}
        </span>
        {link && (
          <a className="link link-hover text-xs" href={link} target="_blank" rel="noreferrer">
            Открыть в репозитории
          </a>
        )}
      </div>

      {hasContext && (
        <div className="overflow-x-auto bg-base-200/60 px-4 py-3 font-mono text-xs leading-6">
          {pre.map((line, index) => (
            <CodeLine key={`pre-${index}`} number={firstLine + index} text={line} />
          ))}
          {frame.context_line !== undefined && (
            <CodeLine number={frame.lineno ?? firstLine + pre.length} text={frame.context_line} highlight />
          )}
          {post.map((line, index) => (
            <CodeLine
              key={`post-${index}`}
              number={(frame.lineno ?? firstLine + pre.length) + 1 + index}
              text={line}
            />
          ))}
        </div>
      )}

      {locals.length > 0 && (
        <details className="border-t border-base-300 px-4 py-2">
          <summary className="cursor-pointer text-xs text-base-content/60">
            Локальные переменные ({locals.length})
          </summary>
          <table className="table table-xs mt-2">
            <tbody>
              {locals.map(([key, value]) => (
                <tr key={key}>
                  <td className="w-40 font-mono text-xs align-top text-base-content/60">{key}</td>
                  <td className="break-all font-mono text-xs">
                    {safeValue(key, value) === "[Filtered]" ? (
                      <span className="badge badge-ghost badge-sm">[Filtered]</span>
                    ) : (
                      <span>{safeValue(key, value)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

function CodeLine({ number, text, highlight = false }: { number: number; text: string; highlight?: boolean }) {
  return (
    <div className={`flex gap-4 ${highlight ? "-mx-4 bg-base-300/70 px-4" : ""}`}>
      <span className="w-10 select-none text-right text-base-content/35">{number}</span>
      <span className={highlight ? "text-base-content" : "text-base-content/70"}>{text}</span>
    </div>
  );
}

function Breadcrumbs({ items }: { items: Breadcrumb[] }) {
  const ordered = items.slice().reverse();
  return (
    <details open className="collapse collapse-arrow border border-base-300 bg-base-100">
      <summary className="collapse-title text-sm font-medium">
        Breadcrumbs ({items.length})
      </summary>
      <div className="collapse-content">
        <ol className="relative ml-2 space-y-3 border-l border-base-300 pl-5">
          {ordered.map((item, index) => (
            <li key={index} className="relative">
              <span
                className={`absolute -left-[25px] top-1.5 h-2 w-2 rounded-full ${
                  item.level === "error" ? "bg-error" : "bg-base-content/30"
                }`}
              />
              <div className="flex flex-wrap items-baseline gap-2 text-xs">
                <span className="font-mono text-base-content/45">
                  {item.timestamp ? relativeTime(item.timestamp) : ""}
                </span>
                <span className="badge badge-outline badge-xs">{item.category ?? item.type ?? "log"}</span>
                {item.level && <span className="text-base-content/45">{item.level}</span>}
              </div>
              {item.message && <div className="mt-0.5 text-sm text-base-content/80">{item.message}</div>}
              {item.data !== undefined && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-base-content/45">данные</summary>
                  <div className="mt-1">
                    <JsonBlock value={item.data} />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
