import type { ReactNode } from "react";

import { dateTime } from "../app/format";
import type { EventDetail } from "../types";
import { JsonBlock, KeyValues } from "./ui";

interface Frame {
  filename?: string;
  module?: string;
  function?: string;
  lineno?: number;
  in_app?: boolean;
}

interface ExceptionValue {
  type?: string;
  value?: string;
  stacktrace?: { frames?: Frame[] };
}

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

function userOf(event: EventDetail): string {
  const user = event.user as { email?: string; id?: string; ip_address?: string } | undefined;
  return user?.email ?? user?.id ?? user?.ip_address ?? "—";
}

export function EventView({ event }: { event: EventDetail }) {
  const exceptions = exceptionsOf(event);
  const tags = tagsOf(event);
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

      {exceptions.map((item, index) => (
        <div key={index} className="rounded-box border border-base-300 bg-base-100 p-4">
          <div className="font-mono text-sm font-semibold">{item.type ?? "Error"}</div>
          {item.value && <div className="mt-1 break-words text-sm text-base-content/70">{item.value}</div>}
          <Frames frames={item.stacktrace?.frames ?? []} />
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

function Frames({ frames }: { frames: Frame[] }) {
  if (frames.length === 0) return null;
  const newestFirst = [...frames].reverse();
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="table table-xs">
        <thead>
          <tr>
            <th>Функция</th>
            <th>Файл</th>
            <th className="text-right">Строка</th>
          </tr>
        </thead>
        <tbody>
          {newestFirst.map((frame, index) => (
            <tr key={index} className={frame.in_app === false ? "text-base-content/45" : ""}>
              <td className="font-mono">{frame.function ?? "?"}</td>
              <td className="font-mono">{frame.filename ?? frame.module ?? "?"}</td>
              <td className="text-right font-mono">{frame.lineno ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
