import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useLocalStorage } from "@siberiacancode/reactuse";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { RefreshIcon } from "@solar-icons/react/linear/refresh";
import { TextFieldIcon } from "@solar-icons/react/linear/text-field";
import { Columns3Icon as ColumnsIcon } from "@solar-icons/react/linear/columns-3";
import { CloseCircleIcon } from "@solar-icons/react/linear/close-circle";
import { DocumentTextIcon } from "@solar-icons/react/linear/document-text";
import { statsPeriods, type StatsPeriod } from "@/entities/dashboard";
import { logsInfiniteQuery, logLevels } from "@/entities/log";
import { projectsQuery } from "@/entities/project";
import { ProjectSelect } from "@/blocks/project-select";
import { flattenAttributes } from "@/components/attribute-table";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { LogTable, severityBg, severityOf, type LogTableRow } from "@/components/log-table";
import { PeriodSelect } from "@/components/period-select";
import { SearchField } from "@/components/search-field";
import { useIsMobile } from "@/shared/hooks/use-mobile";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/shared/ui/resizable";
import { Sheet, SheetContent, SheetTitle } from "@/shared/ui/sheet";
import { Skeleton } from "@/shared/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { LogDetail } from "./log-detail";

const MAX_FIELDS = 4;

export function LogsPage() {
	const { org = "" } = useParams();
	const { t } = useTranslation();
	const isMobile = useIsMobile();
	const { params, apply } = useUrlFilters();
	const project = params.get("project") ?? undefined;
	const query = params.get("query") ?? "";
	const level = params.get("level") ?? "";
	const traceId = params.get("trace") ?? undefined;
	const requested = params.get("period") as StatsPeriod | null;
	const period = requested && statsPeriods.includes(requested) ? requested : "24h";
	const live = params.get("refresh") === "1";
	const fields = (params.get("fields") ?? "").split(",").filter(Boolean).slice(0, MAX_FIELDS);
	const wrapSetting = useLocalStorage<boolean>("erivo.logs.wrap", false);
	const wrap = Boolean(wrapSetting.value);
	const [selected, setSelected] = useState<string>();
	const { data: projects = [] } = useQuery(projectsQuery(org));
	const projectsById = useMemo(() => new Map(projects.map((item) => [item.id, item])), [projects]);

	const logs = useInfiniteQuery({
		...logsInfiniteQuery(org, project, { query: query || undefined, level: level || undefined, period, trace_id: traceId }),
		refetchInterval: live ? 5_000 : false,
	});
	const records = useMemo(() => logs.data?.pages.flatMap((page) => page.items) ?? [], [logs.data]);
	const active = records.find((row) => row.id === selected);
	const filtered = Boolean(level || query || traceId);

	const attributeKeys = useMemo(() => {
		const counts = new Map<string, number>();
		for (const record of records.slice(0, 400)) {
			for (const row of flattenAttributes(record.attributes)) counts.set(row.key, (counts.get(row.key) ?? 0) + 1);
		}
		return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([key]) => key);
	}, [records]);

	const rows: LogTableRow[] = useMemo(() => records.map((log) => ({
		id: log.id,
		timestamp: log.timestamp,
		level: log.level,
		message: log.body,
		source: projectsById.get(log.project_id)?.name,
		fields: fields.length ? Object.fromEntries(flattenAttributes(log.attributes).map((row) => [row.key, row.value])) : undefined,
	})), [records, projectsById, fields.length]);

	const loadMore = useCallback(() => {
		if (logs.hasNextPage && !logs.isFetchingNextPage) void logs.fetchNextPage();
	}, [logs]);

	function toggleField(key: string) {
		const next = fields.includes(key) ? fields.filter((item) => item !== key) : [...fields, key].slice(-MAX_FIELDS);
		apply({ fields: next.length ? next.join(",") : null }, true);
	}

	const detail = active && (
		<LogDetail
			record={active}
			org={org}
			project={projectsById.get(active.project_id)}
			onClose={() => setSelected(undefined)}
			onTrace={(trace) => { setSelected(undefined); apply({ trace, level: null, query: null }); }}
		/>
	);

	const table = (
		<LogTable
			rows={rows}
			columns={fields.map((key) => ({ key, label: key }))}
			showSource={!project}
			selectedId={selected}
			onSelect={setSelected}
			wrap={wrap}
			hasMore={Boolean(logs.hasNextPage)}
			loadingMore={logs.isFetchingNextPage}
			onEndReached={loadMore}
			empty={logs.isPending ? <LogsSkeleton /> : logs.isError ? null : (
				<div className="p-6">
					<EmptyState
						icon={<DocumentTextIcon />}
						title={t(filtered ? "logs.emptyFiltered" : "logs.empty")}
						description={t(filtered ? "logs.emptyFilteredHint" : "logs.emptyHint")}
						action={filtered
							? <Button variant="outline" size="sm" onClick={() => apply({ level: null, query: null, trace: null })}>{t("logs.resetFilters")}</Button>
							: period !== "30d" && <Button variant="outline" size="sm" onClick={() => apply({ period: "30d" })}>{t("logs.widenPeriod")}</Button>}
					/>
				</div>
			)}
		/>
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<h1 className="sr-only">{t("logs.title")}</h1>
			<div className="flex shrink-0 flex-col gap-2 border-b px-(--gutter) py-2.5">
				<div className="flex flex-wrap items-center gap-2">
					<LogSearch key={query} query={query} onApply={(next) => apply({ query: next || null })} />
					<ProjectSelect org={org} value={project} onValueChange={(next) => apply({ project: next ?? null })} allowAll />
					<PeriodSelect value={period} options={statsPeriods} onValueChange={(next) => apply({ period: next })} />
				</div>
				<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
					<ToggleGroup
						type="single"
						size="sm"
						variant="outline"
						spacing={0}
						value={level || "all"}
						onValueChange={(next) => { if (next) apply({ level: next === "all" ? null : next }); }}
						aria-label={t("logs.level")}
						className="max-w-full overflow-x-auto"
					>
						<ToggleGroupItem value="all" className="px-2.5 text-xs">{t("logs.allLevels")}</ToggleGroupItem>
						{logLevels.map((value) => (
							<ToggleGroupItem key={value} value={value} className="gap-1.5 px-2.5 font-mono text-[11px] uppercase">
								<span aria-hidden="true" className={cn("size-1.5 rounded-full", severityBg[severityOf(value)])} />
								{value}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
					{traceId && (
						<Button variant="secondary" size="sm" className="h-7 gap-1.5 font-mono text-xs" onClick={() => apply({ trace: null })} aria-label={t("logs.clearTrace")}>
							trace:{traceId.slice(0, 12)}…<CloseCircleIcon />
						</Button>
					)}
					<div className="ml-auto flex items-center gap-1">
						<span className="mr-1 text-xs text-muted-foreground tabular-nums" aria-live="polite">
							{logs.isPending ? "" : t(logs.hasNextPage ? "logs.loadedMore" : "logs.loaded", { count: records.length })}
						</span>
						<FieldsMenu keys={attributeKeys} selected={fields} onToggle={toggleField} />
						<Tooltip>
							<TooltipTrigger asChild>
								<Button variant={wrap ? "secondary" : "ghost"} size="icon-sm" aria-pressed={wrap} aria-label={t("logs.wrap")} onClick={() => wrapSetting.set(!wrap)}><TextFieldIcon /></Button>
							</TooltipTrigger>
							<TooltipContent>{t("logs.wrap")}</TooltipContent>
						</Tooltip>
						<Tooltip>
							<TooltipTrigger asChild>
								<Button variant="ghost" size="icon-sm" aria-label={t("common.refresh")} onClick={() => void logs.refetch()} disabled={logs.isFetching}>
									<RefreshIcon className={cn(logs.isFetching && !logs.isFetchingNextPage && "animate-spin")} />
								</Button>
							</TooltipTrigger>
							<TooltipContent>{t("common.refresh")}</TooltipContent>
						</Tooltip>
						<Button size="sm" variant={live ? "secondary" : "outline"} className="h-7 gap-2" aria-pressed={live} onClick={() => apply({ refresh: live ? null : "1" }, true)}>
							<span aria-hidden="true" className={cn("size-1.5 rounded-full", live ? "animate-pulse bg-success" : "bg-muted-foreground/50")} />
							{t("logs.live")}
						</Button>
					</div>
				</div>
			</div>
			{logs.isError && <div className="px-(--gutter) pt-3"><ErrorAlert error={logs.error} /></div>}
			{isMobile ? (
				<>
					{table}
					<Sheet open={Boolean(active)} onOpenChange={(open) => { if (!open) setSelected(undefined); }}>
						<SheetContent className="gap-0 p-0 data-[side=right]:w-full" showCloseButton={false} aria-describedby={undefined}>
							<SheetTitle className="sr-only">{t("logs.detail")}</SheetTitle>
							{detail}
						</SheetContent>
					</Sheet>
				</>
			) : (
				<ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
					<ResizablePanel id="logs-table" minSize="35" className="flex min-w-0 flex-col">{table}</ResizablePanel>
					{active && (
						<>
							<ResizableHandle />
							<ResizablePanel id="logs-detail" defaultSize="38" minSize="24" maxSize="65" className="min-w-0">{detail}</ResizablePanel>
						</>
					)}
				</ResizablePanelGroup>
			)}
		</div>
	);
}

function LogSearch({ query, onApply }: { query: string; onApply: (query: string) => void }) {
	const { t } = useTranslation();
	const [draft, setDraft] = useState(query);
	return (
		<form className="min-w-0 flex-1 basis-64" data-page-search onSubmit={(event) => { event.preventDefault(); onApply(draft.trim()); }}>
			<SearchField className="h-8" label={t("logs.searchMessage")} value={draft} onChange={setDraft} onClear={() => { setDraft(""); onApply(""); }} maxLength={200} enterKeyHint="search" />
		</form>
	);
}

function FieldsMenu({ keys, selected, onToggle }: { keys: string[]; selected: string[]; onToggle: (key: string) => void }) {
	const { t } = useTranslation();
	return (
		<DropdownMenu>
			<Tooltip>
				<TooltipTrigger asChild>
					<DropdownMenuTrigger asChild>
						<Button variant={selected.length ? "secondary" : "ghost"} size="icon-sm" aria-label={t("logs.fields")} disabled={keys.length === 0}><ColumnsIcon /></Button>
					</DropdownMenuTrigger>
				</TooltipTrigger>
				<TooltipContent>{t("logs.fields")}</TooltipContent>
			</Tooltip>
			<DropdownMenuContent align="end" className="max-h-80 w-64 overflow-y-auto">
				<DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("logs.fieldsHint", { count: MAX_FIELDS })}</DropdownMenuLabel>
				<DropdownMenuSeparator />
				{keys.map((key) => (
					<DropdownMenuCheckboxItem key={key} checked={selected.includes(key)} onCheckedChange={() => onToggle(key)} onSelect={(event) => event.preventDefault()} className="font-mono text-xs">
						{key}
					</DropdownMenuCheckboxItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function LogsSkeleton() {
	return (
		<div className="space-y-px" aria-hidden="true">
			{Array.from({ length: 14 }, (_, index) => (
				<div key={index} className="flex h-7 items-center gap-4 border-b border-border/50 px-3">
					<Skeleton className="h-3 w-20" />
					<Skeleton className="h-3 w-9" />
					<Skeleton className="h-3" style={{ width: `${30 + ((index * 37) % 50)}%` }} />
				</div>
			))}
		</div>
	);
}
