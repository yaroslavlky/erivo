import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { parseApiDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Spinner } from "@/shared/ui/spinner";
import { AnsiText, stripAnsi } from "./ansi-text";
import { severityBg, severityOf, severityText } from "./level";

export type LogTableRow = {
	id: string;
	timestamp: string;
	level: string;
	message: string;
	source?: string;
	fields?: Record<string, unknown>;
	actions?: ReactNode;
};

export type LogTableColumn = { key: string; label: string };

const isTyping = (target: EventTarget | null) => {
	const element = target as HTMLElement | null;
	return Boolean(element && (element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName)));
};

function dayKey(time: number) {
	const date = new Date(time);
	return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** `HH:mm:ss.SSS` regardless of locale: log timestamps are compared digit by digit. */
export function formatClock(value: number) {
	const date = new Date(value);
	const pad = (part: number, size = 2) => String(part).padStart(size, "0");
	return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function fieldText(value: unknown) {
	if (value == null) return "";
	return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/**
 * Dense log list: fixed grid columns so timestamps, levels and messages line
 * up regardless of content, a severity stripe per row, day separators and
 * keyboard navigation (J/K, arrows, Enter, Esc). Display only — the caller
 * owns data, selection and paging.
 */
export function LogTable({
	rows,
	columns = [],
	showSource = true,
	selectedId,
	onSelect,
	wrap = false,
	hasMore = false,
	loadingMore = false,
	onEndReached,
	empty,
	className,
}: {
	rows: LogTableRow[];
	columns?: LogTableColumn[];
	showSource?: boolean;
	selectedId?: string;
	onSelect?: (id: string | undefined) => void;
	wrap?: boolean;
	hasMore?: boolean;
	loadingMore?: boolean;
	onEndReached?: () => void;
	empty?: ReactNode;
	className?: string;
}) {
	const { t, i18n } = useTranslation();
	const scrollRef = useRef<HTMLDivElement>(null);
	const sentinelRef = useRef<HTMLDivElement>(null);
	const locale = i18n.language;
	const formatters = useMemo(() => ({
		time: { format: (value: number) => formatClock(value) },
		day: new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "long", year: "numeric" }),
		full: new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "long" }),
	}), [locale]);

	const template = [
		"3px",
		"6.75rem",
		"4.25rem",
		...(showSource ? ["minmax(6rem,9rem)"] : []),
		...columns.map(() => "minmax(6rem,11rem)"),
		"minmax(0,1fr)",
	].join(" ");
	const gridStyle = { gridTemplateColumns: template } as CSSProperties;

	useEffect(() => {
		const root = scrollRef.current;
		const sentinel = sentinelRef.current;
		if (!root || !sentinel || !hasMore || !onEndReached) return;
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting)) onEndReached();
		}, { root, rootMargin: "400px 0px" });
		observer.observe(sentinel);
		return () => observer.disconnect();
	}, [hasMore, onEndReached, rows.length]);

	useEffect(() => {
		if (!selectedId) return;
		scrollRef.current?.querySelector(`[data-row-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: "nearest" });
	}, [selectedId]);

	useEffect(() => {
		if (!onSelect) return;
		function onKeyDown(event: globalThis.KeyboardEvent) {
			if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
			if (document.querySelector("[role=dialog][data-state=open]")) return;
			const index = rows.findIndex((row) => row.id === selectedId);
			if (event.key === "j" || event.key === "ArrowDown") {
				const next = rows[Math.min(rows.length - 1, index + 1)];
				if (next) { event.preventDefault(); onSelect?.(next.id); }
			} else if (event.key === "k" || event.key === "ArrowUp") {
				const previous = rows[Math.max(0, index - 1)];
				if (previous && index > -1) { event.preventDefault(); onSelect?.(previous.id); }
			} else if (event.key === "Escape" && selectedId) {
				onSelect?.(undefined);
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [rows, selectedId, onSelect]);

	function onRowKey(event: KeyboardEvent<HTMLDivElement>, id: string) {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			onSelect?.(id === selectedId ? undefined : id);
		}
	}

	let previousDay = "";
	return (
		<div ref={scrollRef} role="grid" aria-rowcount={rows.length} className={cn("relative min-h-0 flex-1 overflow-auto overscroll-contain scroll-pt-[3.75rem] font-mono text-xs", className)}>
			<div role="row" className="sticky top-0 z-10 grid h-8 items-center border-b bg-background/95 pr-4 font-sans text-[11px] font-medium text-muted-foreground backdrop-blur" style={gridStyle}>
				<span aria-hidden="true" />
				<span role="columnheader" className="pl-3">{t("logs.columns.time")}</span>
				<span role="columnheader" className="pl-2">{t("logs.columns.level")}</span>
				{showSource && <span role="columnheader" className="pl-2">{t("logs.columns.source")}</span>}
				{columns.map((column) => <span key={column.key} role="columnheader" className="truncate pl-2">{column.label}</span>)}
				<span role="columnheader" className="pl-2">{t("logs.columns.message")}</span>
			</div>
			{rows.length === 0 && empty}
			{rows.map((row) => {
				const time = parseApiDate(row.timestamp);
				const day = Number.isFinite(time) ? dayKey(time) : "";
				const separator = day && day !== previousDay ? formatters.day.format(time) : undefined;
				previousDay = day;
				const severity = severityOf(row.level);
				const selected = row.id === selectedId;
				return (
					<div key={row.id} className="contents">
						{separator && (
							<div role="row" className="sticky top-8 z-[5] flex h-7 items-center gap-2 border-b bg-muted/80 px-3 font-sans text-[11px] font-medium text-muted-foreground backdrop-blur">
								<span role="gridcell">{separator}</span>
							</div>
						)}
						<div
							role="row"
							aria-selected={selected}
							tabIndex={selected ? 0 : -1}
							data-row-id={row.id}
							onClick={() => onSelect?.(selected ? undefined : row.id)}
							onKeyDown={(event) => onRowKey(event, row.id)}
							className={cn(
								"group/row grid cursor-default items-stretch border-b border-border/50 pr-4 outline-none [contain-intrinsic-size:auto_28px] [content-visibility:auto]",
								"hover:bg-accent/50 focus-visible:bg-accent/60",
								selected && "bg-primary/10 hover:bg-primary/12",
								wrap ? "min-h-7" : "h-7",
							)}
							style={gridStyle}
						>
							<span aria-hidden="true" className={cn(severityBg[severity], severity === "info" || severity === "debug" || severity === "trace" ? "opacity-45" : "")} />
							<span role="gridcell" className="flex items-center pl-3 text-muted-foreground tabular-nums" title={Number.isFinite(time) ? formatters.full.format(time) : row.timestamp}>
								{Number.isFinite(time) ? formatters.time.format(time) : row.timestamp}
							</span>
							<span role="gridcell" className={cn("flex items-center pl-2 text-[11px] font-medium uppercase", severityText[severity])}>{row.level}</span>
							{showSource && <span role="gridcell" className="flex min-w-0 items-center truncate pl-2 font-sans text-muted-foreground">{row.source && <span className="truncate">{row.source}</span>}</span>}
							{columns.map((column) => {
								const value = fieldText(row.fields?.[column.key]);
								return <span key={column.key} role="gridcell" className="flex min-w-0 items-center pl-2 text-muted-foreground" title={value}><span className="truncate">{value}</span></span>;
							})}
							<span role="gridcell" className={cn("flex min-w-0 items-center gap-2 pl-2 text-foreground", wrap && "py-1.5")}>
								<span className={cn("min-w-0 flex-1", wrap ? "break-words whitespace-pre-wrap" : "truncate")} title={wrap ? undefined : stripAnsi(row.message).slice(0, 500)}>
									<AnsiText value={row.message} />
								</span>
								{row.actions && <span className="hidden shrink-0 items-center gap-0.5 group-hover/row:flex group-aria-selected/row:flex">{row.actions}</span>}
							</span>
						</div>
					</div>
				);
			})}
			<div ref={sentinelRef} className="flex h-10 items-center justify-center font-sans text-xs text-muted-foreground">
				{loadingMore ? <Spinner className="size-4" /> : rows.length > 0 && !hasMore ? t("logs.end") : null}
			</div>
		</div>
	);
}
