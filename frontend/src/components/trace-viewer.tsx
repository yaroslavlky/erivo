import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TraceSpanAttributes, TraceWaterfall, type TraceSpan } from "@/components/overtrue/trace-waterfall";
import { HighlightedCode } from "@/components/highlighted-code";
import { parseApiDate } from "@/shared/lib/format";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { asRecord } from "@/shared/lib/records";

type TraceTransaction = {
	id: string;
	span_id: string | null;
	parentSpanId: string | null;
	name: string;
	op: string | null;
	status: string | null;
	startedAt: string;
	durationMs: number | null;
	tags: Record<string, unknown>;
	spans: Record<string, unknown>[];
};

function milliseconds(value: unknown) {
	if (typeof value === "number") return value * 1000;
	if (typeof value !== "string" || !value) return NaN;
	const seconds = Number(value);
	return Number.isFinite(seconds) ? seconds * 1000 : parseApiDate(value);
}

function status(value: unknown): TraceSpan["status"] {
	return typeof value === "string" && value !== "ok" && value !== "success" ? "error" : "ok";
}

function attributes(value: Record<string, unknown>) {
	return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) =>
		typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean" ? [[key, entry]] : [],
	));
}

function sqlStatement(span: TraceSpan) {
	const op = span.attributes?.op;
	const statement = span.attributes?.["db.query.text"] ?? span.attributes?.["db.statement"];
	if (typeof statement === "string" && statement.trim()) return statement;
	if (typeof op === "string" && /^db(?:\.|$)/.test(op) && /^\s*(select|with|insert|update|delete|create|alter|drop|explain)\b/i.test(span.name)) return span.name;
}

function toSpans(transactions: TraceTransaction[], fallback: string): TraceSpan[] {
	const starts = transactions.map((item) => parseApiDate(item.startedAt)).filter(Number.isFinite);
	const origin = Math.min(...starts);
	const spans = new Map<string, TraceSpan>();
	for (const item of transactions) {
		const start = parseApiDate(item.startedAt);
		if (!Number.isFinite(start)) continue;
		const id = item.span_id || item.id;
		const resource = item.tags["service.name"];
		const service = typeof resource === "string" ? resource : fallback;
		spans.set(id, {
			id, parentId: item.parentSpanId, name: item.name, service, start: start - origin,
			duration: item.durationMs ?? 0, status: status(item.status), attributes: attributes(item.tags),
		});
		for (const raw of item.spans) {
			const spanId = raw.span_id;
			const at = milliseconds(raw.start_timestamp);
			const end = milliseconds(raw.timestamp);
			if (typeof spanId !== "string" || spans.has(spanId) || !Number.isFinite(at) || !Number.isFinite(end)) continue;
			const name = raw.description ?? raw.op;
			const details = asRecord(raw.data) ?? {};
			spans.set(spanId, {
				id: spanId,
				parentId: typeof raw.parent_span_id === "string" ? raw.parent_span_id : id,
				name: typeof name === "string" ? name : spanId,
				service,
				start: at - origin,
				duration: Math.max(0, end - at),
				status: status(raw.status),
				attributes: attributes({ ...details, op: raw.op }),
			});
		}
	}
	return [...spans.values()];
}

export function TraceViewer({ transactions, service, selected, onSelect }: {
	transactions: TraceTransaction[];
	service: string;
	selected: string | null;
	onSelect: (span: string | null) => void;
}) {
	const { t } = useTranslation();
	const format = useFormatters();
	const spans = useMemo(() => toSpans(transactions, service), [transactions, service]);
	return (
		<TraceWaterfall
			spans={spans}
			title={t("traces.waterfall")}
			description={t("traces.spans", { count: spans.length })}
			selectedId={selected}
			onSelectedChange={onSelect}
			durationFormatter={format.duration}
			renderDetail={(span) => {
				const sql = sqlStatement(span);
				return <div className="min-w-0 space-y-3">
					{sql && <HighlightedCode code={sql} language="sql" file={t("traces.sql")} />}
					<TraceSpanAttributes attributes={span.attributes} />
				</div>;
			}}
		/>
	);
}
