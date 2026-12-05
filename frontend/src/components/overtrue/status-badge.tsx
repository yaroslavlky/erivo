import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

const dots = {
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-danger",
  info: "bg-info",
  neutral: "bg-muted-foreground/70",
};
const styles = `@keyframes status-badge-pulse{0%{transform:scale(1);opacity:.6}70%,100%{transform:scale(2.75);opacity:0}}`;

export interface StatusBadgeProps
  extends Omit<ComponentProps<"span">, "children"> {
  children: ReactNode;
  variant?: keyof typeof dots;
  /** Pulse the dot softly for states that are happening right now. */
  live?: boolean;
}

export function StatusBadge({
  children,
  variant = "neutral",
  live = false,
  className,
  ...props
}: StatusBadgeProps) {
  return (
    <span
      data-slot="status-badge"
      data-variant={variant}
      data-live={live || undefined}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-xs leading-5 text-foreground",
        variant === "neutral" && "text-muted-foreground",
        className,
      )}
      {...props}
    >
      {live ? (
        <style href="overtrue-status-badge" precedence="default">
          {styles}
        </style>
      ) : null}
      <span
        aria-hidden="true"
        data-slot="status-badge-dot"
        className="relative flex size-1.5 shrink-0"
      >
        {live ? (
          <span
            className={cn(
              "absolute inset-0 rounded-full motion-safe:animate-[status-badge-pulse_2s_cubic-bezier(0.22,1,0.36,1)_infinite] motion-reduce:hidden",
              dots[variant],
            )}
          />
        ) : null}
        <span className={cn("relative size-1.5 rounded-full", dots[variant])} />
      </span>
      {children}
    </span>
  );
}
