import { useEffect, useRef, type ReactNode } from "react";

import { dateTime, relativeTime } from "../app/format";

export type ToastKind = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <div className="mt-1 text-sm text-base-content/60">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  flush = false,
  className = "",
  children,
}: {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-box border border-base-300 bg-base-200 ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-base-300 px-5 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {description && <div className="text-xs text-base-content/55">{description}</div>}
          </div>
          {actions}
        </header>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-box border border-dashed border-base-300 px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-md text-sm text-base-content/55">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Loading({ label = "Загрузка" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-base-content/55">
      <span className="loading loading-spinner loading-sm" />
      {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="alert alert-error alert-soft">
      <span className="text-sm">{message}</span>
      {onRetry && (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          Повторить
        </button>
      )}
    </div>
  );
}

export function LevelBadge({ level }: { level: string }) {
  const tone =
    level === "fatal" || level === "error"
      ? "badge-error"
      : level === "warning"
        ? "badge-warning"
        : "badge-neutral";
  return <span className={`badge badge-soft badge-sm ${tone}`}>{level}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    unresolved: "Открыта",
    resolved: "Решена",
    ignored: "Игнорируется",
  };
  const tone = status === "resolved" ? "badge-success" : status === "ignored" ? "" : "badge-warning";
  return <span className={`badge badge-soft badge-sm ${tone}`}>{labels[status] ?? status}</span>;
}

export function TimeAgo({ value }: { value: string }) {
  return (
    <time dateTime={value} title={dateTime(value)} className="tabular-nums">
      {relativeTime(value)}
    </time>
  );
}

export function Sparkline({
  points,
  full = false,
  height = "h-8",
}: {
  points: Array<[number, number]>;
  full?: boolean;
  height?: string;
}) {
  if (points.length === 0) return <span className="text-xs text-base-content/40">нет данных</span>;
  const max = Math.max(1, ...points.map(([, count]) => count));
  return (
    <div className={`flex ${height} ${full ? "w-full gap-1" : "w-32 gap-0.5"} items-end justify-start`}>
      {points.map(([timestamp, count], index) => (
        <div
          key={`${timestamp}-${index}`}
          className={`${full ? "w-3" : "w-1.5"} flex-none rounded-sm bg-base-content/30 hover:bg-base-content/60`}
          style={{ height: `${Math.max(6, (count / max) * 100)}%` }}
          title={`${dateTime(new Date(timestamp * 1000).toISOString())}: ${count}`}
        />
      ))}
    </div>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-box border border-base-300 bg-base-200 p-5">
      <div className="text-xs uppercase tracking-wide text-base-content/50">{label}</div>
      <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-base-content/50">{hint}</div>}
    </div>
  );
}

export function KeyValues({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-2 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-base-content/50">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="flex w-full flex-col gap-1.5">
      <span className="text-sm font-medium text-base-content/80">{label}</span>
      {children}
      {hint && <span className="text-xs text-base-content/50">{hint}</span>}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm">
      <input
        type="checkbox"
        className="toggle toggle-sm"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export function Modal({
  open,
  title,
  onClose,
  footer,
  wide = false,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  wide?: boolean;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className="modal" onClose={onClose}>
      <div className={`modal-box border border-base-300 bg-base-200 ${wide ? "max-w-3xl" : ""}`}>
        <h3 className="text-lg font-semibold">{title}</h3>
        <div className="mt-4">{children}</div>
        {footer && <div className="modal-action">{footer}</div>}
      </div>
      <form method="dialog" className="modal-backdrop">
        <button type="submit" aria-label="Закрыть">
          close
        </button>
      </form>
    </dialog>
  );
}

export function ConfirmModal({
  state,
  onAnswer,
}: {
  state: ConfirmOptions | null;
  onAnswer: (ok: boolean) => void;
}) {
  return (
    <Modal
      open={state !== null}
      title={state?.title ?? ""}
      onClose={() => onAnswer(false)}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => onAnswer(false)}>
            Отмена
          </button>
          <button
            type="button"
            className={`btn ${state?.danger ? "btn-error" : "btn-primary"}`}
            onClick={() => onAnswer(true)}
          >
            {state?.confirmLabel ?? "Подтвердить"}
          </button>
        </>
      }
    >
      {state?.message && <p className="text-sm text-base-content/70">{state.message}</p>}
    </Modal>
  );
}

export function Toasts({ items }: { items: ToastItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="toast toast-end toast-bottom z-[100]">
      {items.map((item) => (
        <div
          key={item.id}
          role="status"
          className={`alert py-2 text-sm shadow-lg ${
            item.kind === "error"
              ? "alert-error"
              : item.kind === "success"
                ? "alert-success"
                : "alert-info"
          }`}
        >
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  );
}

export function CopyButton({ value, label = "Копировать" }: { value: string; label?: string }) {
  return (
    <button
      type="button"
      className="btn btn-ghost btn-xs"
      onClick={() => void navigator.clipboard.writeText(value)}
    >
      {label}
    </button>
  );
}

export function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-96 overflow-auto rounded-box bg-base-100 p-4 text-xs leading-relaxed text-base-content/75">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
