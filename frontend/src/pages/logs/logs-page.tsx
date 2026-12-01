import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { RefreshIcon } from "@solar-icons/react/linear/refresh";
import { statsPeriods, type StatsPeriod } from "@/entities/dashboard";
import { logsQuery, logLevels, type LogRecord } from "@/entities/log";
import { projectsQuery } from "@/entities/project";
import { LogsViewer, type LogLevel as ViewerLevel } from "@/components/logs-viewer/logs-viewer";
import { ProjectSelect } from "@/blocks/project-select";
import { PageHeader } from "@/components/page-header";
import { PeriodSelect } from "@/components/period-select";
import { SearchField } from "@/components/search-field";
import { CursorPagination } from "@/components/cursor-pagination";
import { JsonView } from "@/components/json-view";
import { StatusBadge } from "@/components/status-badge";
import { CopyButton } from "@/components/copy-button";
import { HighlightedCode } from "@/components/highlighted-code";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";

export function LogsPage() {
	const { org = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { params, apply, cursorHref } = useUrlFilters();
	const project = params.get("project") ?? undefined;
	const query = params.get("query") ?? "";
	const level = params.get("level") ?? "";
	const cursor = params.get("cursor") ?? undefined;
	const traceId = params.get("trace") ?? undefined;
	const requested = params.get("period") as StatsPeriod | null;
	const period = requested && statsPeriods.includes(requested) ? requested : "24h";
	const auto = params.get("refresh") === "1";
	const [selected, setSelected] = useState<string>();
	const { data: projects = [] } = useQuery(projectsQuery(org));
	const projectsById = new Map(projects.map((item) => [item.id, item]));
	const logs = useQuery({
		...logsQuery(org, project, { query: query || undefined, level: level || undefined, period, cursor, trace_id: traceId }),
		refetchInterval: auto && !cursor ? 10_000 : false,
	});
	const rows = logs.data?.items ?? [];
	const active = rows.find((row) => row.id === selected);
	const filtered = Boolean(level || query || traceId);
	const lines = rows.map((log) => ({
		id: log.id,
		message: log.body,
		level: (logLevels as readonly string[]).includes(log.level) ? log.level as ViewerLevel : undefined,
		timestamp: format.dateTime(log.timestamp),
		at: log.timestamp,
		source: projectsById.get(log.project_id)?.name,
	}));

	return (
		<div className="space-y-5">
			<PageHeader title={t("logs.title")} description={t("logs.description")} actions={
				<Button variant="outline" onClick={() => void logs.refetch()} disabled={logs.isFetching}><RefreshIcon />{t("common.refresh")}</Button>
			} />
			<section className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
				<div className="flex flex-wrap items-center gap-2">
					<ProjectSelect org={org} value={project} onValueChange={(project) => apply({ project })} allowAll />
					<PeriodSelect value={period} options={statsPeriods} onValueChange={(period) => apply({ period })} />
					<Select value={level || "all"} onValueChange={(level) => apply({ level: level === "all" ? null : level })}>
						<SelectTrigger aria-label={t("logs.level")}><SelectValue /></SelectTrigger>
						<SelectContent>
							<SelectItem value="all">{t("logs.allLevels")}</SelectItem>
							{logLevels.map((value) => <SelectItem key={value} value={value}>{value.toUpperCase()}</SelectItem>)}
						</SelectContent>
					</Select>
					<Button size="sm" variant={auto ? "secondary" : "ghost"} className="ml-auto" aria-pressed={auto} onClick={() => apply({ refresh: auto ? null : "1", cursor })}>
						{t(auto && cursor ? "logs.autoRefreshPaused" : "logs.autoRefresh")}
					</Button>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<LogSearch key={query} query={query} onApply={(query) => apply({ query: query || null })} />
					<TraceFilter key={traceId} value={traceId} onApply={(trace) => apply({ trace })} />
				</div>
			</section>
			<LogsViewer
				key={params.toString()}
				lines={lines}
				title={t("logs.viewerTitle")}
				isLoading={logs.isPending}
				error={logs.error}
				externalFilters
				filtered={filtered}
				onLineSelect={setSelected}
				rowHeight={28}
				visibleRows={17}
			/>
			<CursorPagination previous={logs.data?.previous} next={logs.data?.next} count={logs.data?.items.length} href={cursorHref} />
			{logs.isError && <Button variant="outline" onClick={() => void logs.refetch()}>{t("common.retry")}</Button>}
			<Sheet open={Boolean(active)} onOpenChange={(open) => { if (!open) setSelected(undefined); }}>
				<SheetContent className="w-full overflow-y-auto sm:max-w-xl">
					{active && <LogDetail record={active} org={org} project={projectsById.get(active.project_id)} onTrace={(trace) => {
						setSelected(undefined);
						apply({ trace, level: null, query: null });
					}} />}
				</SheetContent>
			</Sheet>
		</div>
	);
}

function LogSearch({ query, onApply }: { query: string; onApply: (query: string) => void }) {
	const { t } = useTranslation();
	const [draft, setDraft] = useState(query);
	return (
		<form className="flex min-w-0 flex-1 basis-52 items-center gap-2" onSubmit={(event) => { event.preventDefault(); onApply(draft.trim()); }}>
			<SearchField className="h-9 flex-1" label={t("logs.searchMessage")} value={draft} onChange={setDraft} onClear={() => { setDraft(""); onApply(""); }} maxLength={200} />
			<Button type="submit">{t("common.search")}</Button>
		</form>
	);
}

function TraceFilter({ value, onApply }: { value?: string; onApply: (value: string | null) => void }) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState(value ?? "");
	const normalized = draft.trim().replaceAll("-", "");
	const valid = /^[0-9a-f]{32}$/i.test(normalized);
	return (
		<Popover open={open} onOpenChange={(open) => {
			setOpen(open);
			if (open) setDraft(value ?? "");
		}}>
			<PopoverTrigger asChild>
				<Button variant={value ? "secondary" : "outline"}>{t("logs.traceId")}{value && <code>{value.slice(0, 8)}</code>}</Button>
			</PopoverTrigger>
			<PopoverContent align="end">
				<form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (valid) { onApply(normalized); setOpen(false); } }}>
					<div className="space-y-1.5">
						<Label htmlFor="log-trace-id">{t("logs.traceId")}</Label>
						<Input id="log-trace-id" className="font-mono" autoComplete="off" spellCheck={false} value={draft} onChange={(event) => setDraft(event.target.value)} />
						<p className="text-xs text-muted-foreground">{t("logs.traceIdHint")}</p>
					</div>
					<div className="flex justify-end gap-2">
						{value && <Button type="button" size="sm" variant="outline" onClick={() => { onApply(null); setOpen(false); }}>{t("common.clear")}</Button>}
						<Button size="sm" type="submit" disabled={!valid}>{t("common.search")}</Button>
					</div>
				</form>
			</PopoverContent>
		</Popover>
	);
}

function LogDetail({ record, org, project, onTrace }: {
	record: LogRecord;
	org: string;
	project?: { name: string; slug: string };
	onTrace: (trace: string) => void;
}) {
	const { t } = useTranslation();
	const format = useFormatters();
	let json: string | undefined;
	if (/^\s*[{\[]/.test(record.body) && record.body.length <= 50_000) {
		try {
			JSON.parse(record.body);
			json = record.body;
		} catch { /* Plain text stays as received. */ }
	}
	return (
		<>
			<SheetHeader className="border-b pr-12">
				<SheetTitle>{t("logs.detail")}</SheetTitle>
				<SheetDescription>{[project?.name, format.dateTime(record.timestamp)].filter(Boolean).join(" · ")}</SheetDescription>
			</SheetHeader>
			<div className="space-y-4 px-4 pb-4">
				<div className="flex flex-wrap items-center gap-2">
					<StatusBadge tone={["error", "fatal"].includes(record.level) ? "danger" : "neutral"}>{record.level.toUpperCase()}</StatusBadge>
					{!json && <CopyButton value={record.body} />}
					{project && record.traceId && <Button variant="outline" size="sm" asChild><Link to={`/o/${org}/p/${project.slug}/traces/${record.traceId}`}>{t("transactions.viewTrace")}</Link></Button>}
					{record.traceId && <Button variant="outline" size="sm" onClick={() => onTrace(record.traceId!)}>{t("logs.onlyTrace")}</Button>}
				</div>
				{json ? <HighlightedCode code={json} language="json" /> : <pre className="rounded-lg border bg-card p-3 text-xs break-words whitespace-pre-wrap">{record.body}</pre>}
				<JsonView value={record.attributes} title={t("logs.attributes")} />
			</div>
		</>
	);
}
