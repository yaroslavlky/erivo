import { cn } from "@/shared/lib/utils";

export type Severity = "fatal" | "error" | "warning" | "info" | "debug" | "trace";

const aliases: Record<string, Severity> = {
	fatal: "fatal",
	critical: "fatal",
	error: "error",
	err: "error",
	warn: "warning",
	warning: "warning",
	info: "info",
	log: "info",
	debug: "debug",
	trace: "trace",
	sample: "info",
};

/** Maps SDK, log and event level spellings onto one severity scale. */
export function severityOf(level: string | null | undefined): Severity {
	return aliases[(level ?? "").toLowerCase()] ?? "info";
}

export const severityText: Record<Severity, string> = {
	fatal: "text-level-fatal",
	error: "text-level-error",
	warning: "text-level-warning",
	info: "text-level-info",
	debug: "text-level-debug",
	trace: "text-level-trace",
};

export const severityBg: Record<Severity, string> = {
	fatal: "bg-level-fatal",
	error: "bg-level-error",
	warning: "bg-level-warning",
	info: "bg-level-info",
	debug: "bg-level-debug",
	trace: "bg-level-trace",
};

/** Compact uppercase level label with a leading dot; color is never the only cue. */
export function LevelLabel({ level, className, dot = true }: { level: string; className?: string; dot?: boolean }) {
	const severity = severityOf(level);
	return (
		<span className={cn("inline-flex items-center gap-1.5 font-mono text-[11px] font-medium tracking-wide uppercase", severityText[severity], className)}>
			{dot && <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", severityBg[severity])} />}
			{level}
		</span>
	);
}
