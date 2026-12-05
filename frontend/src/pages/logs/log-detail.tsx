import { useCopy } from "@siberiacancode/reactuse";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { CloseSquareIcon } from "@solar-icons/react/linear/close-square";
import { CopyIcon } from "@solar-icons/react/linear/copy";
import { CheckReadIcon } from "@solar-icons/react/linear/check-read";
import { MapPointWaveIcon } from "@solar-icons/react/linear/map-point-wave";
import { FilterIcon } from "@solar-icons/react/linear/filter";
import type { LogRecord } from "@/entities/log";
import { AttributeTable, flattenAttributes } from "@/components/attribute-table";
import { HighlightedCode } from "@/components/highlighted-code";
import { AnsiText, LevelLabel, stripAnsi } from "@/components/log-table";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { parseApiDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

function asJson(body: string) {
	if (!/^\s*[{[]/.test(body) || body.length > 50_000) return undefined;
	try {
		return JSON.stringify(JSON.parse(body), null, 2);
	} catch {
		return undefined;
	}
}

export function LogDetail({ record, org, project, onTrace, onClose }: {
	record: LogRecord;
	org: string;
	project?: { name: string; slug: string };
	onTrace: (trace: string) => void;
	onClose: () => void;
}) {
	const { t, i18n } = useTranslation();
	const format = useFormatters();
	const { copied, copy } = useCopy();
	const json = useMemo(() => asJson(record.body), [record.body]);
	const time = parseApiDate(record.timestamp);
	const precise = Number.isFinite(time)
		? new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "medium", hourCycle: "h23" }).format(time) + `.${String(new Date(time).getMilliseconds()).padStart(3, "0")}`
		: record.timestamp;
	const attributes = useMemo(() => flattenAttributes(record.attributes), [record.attributes]);
	const identifiers = [
		{ key: "log.id", value: record.id },
		...(record.traceId ? [{
			key: "trace_id",
			value: record.traceId,
			action: (
				<Tooltip>
					<TooltipTrigger asChild>
						<Button variant="ghost" size="icon-xs" className="text-muted-foreground hover:text-foreground" aria-label={t("logs.onlyTrace")} onClick={() => onTrace(record.traceId!)}><FilterIcon /></Button>
					</TooltipTrigger>
					<TooltipContent>{t("logs.onlyTrace")}</TooltipContent>
				</Tooltip>
			),
		}] : []),
		...(record.spanId ? [{ key: "span_id", value: record.spanId }] : []),
	];

	return (
		<aside className="flex h-full min-h-0 flex-col bg-card" aria-label={t("logs.detail")}>
			<div className="flex items-start gap-3 border-b px-4 py-3">
				<div className="min-w-0 flex-1 space-y-1">
					<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
						<LogLabel level={record.level} />
						<span className="font-mono text-xs text-foreground tabular-nums">{precise}</span>
					</div>
					<p className="text-xs text-muted-foreground">
						{[project?.name, format.relative(record.timestamp)].filter(Boolean).join(" · ")}
					</p>
				</div>
				<Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t("common.close")}><CloseSquareIcon /></Button>
			</div>
			<div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
				<section className="space-y-2">
					<div className="flex items-center justify-between gap-2">
						<h2 className="text-xs font-medium text-muted-foreground">{t("logs.message")}</h2>
						<Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => copy(json ?? stripAnsi(record.body))}>
							{copied ? <CheckReadIcon className="text-success" /> : <CopyIcon />}{t(copied ? "common.copied" : "common.copy")}
						</Button>
					</div>
					{json
						? <HighlightedCode code={json} language="json" />
						: <pre className="max-h-80 overflow-auto rounded-md border bg-background px-3 py-2.5 font-mono text-xs leading-5 break-words whitespace-pre-wrap"><AnsiText value={record.body} /></pre>}
				</section>
				{(record.traceId || project) && (
					<div className="flex flex-wrap gap-2">
						{project && record.traceId && (
							<Button variant="outline" size="sm" asChild>
								<Link to={`/o/${org}/p/${project.slug}/traces/${record.traceId}`}><MapPointWaveIcon />{t("transactions.viewTrace")}</Link>
							</Button>
						)}
						{record.traceId && <Button variant="outline" size="sm" onClick={() => onTrace(record.traceId!)}><FilterIcon />{t("logs.onlyTrace")}</Button>}
					</div>
				)}
				<section className="space-y-2">
					<h2 className="text-xs font-medium text-muted-foreground">{t("logs.attributes")} <span className="tabular-nums">· {attributes.length}</span></h2>
					{attributes.length ? <AttributeTable rows={attributes} /> : <p className="text-xs text-muted-foreground">{t("logs.noAttributes")}</p>}
				</section>
				<section className="space-y-2">
					<h2 className="text-xs font-medium text-muted-foreground">{t("logs.identifiers")}</h2>
					<AttributeTable rows={identifiers} searchable={false} />
				</section>
			</div>
		</aside>
	);
}

function LogLabel({ level }: { level: string }) {
	return <LevelLabel level={level} className="rounded border border-current/25 px-1.5 py-0.5" />;
}
