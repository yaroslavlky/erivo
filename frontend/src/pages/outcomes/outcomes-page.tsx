import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { organizationOutcomesQuery, projectOutcomesQuery, statsPeriods, type Outcome, type StatsPeriod } from "@/entities/dashboard";
import { ProjectSelect } from "@/blocks/project-select";
import { DataTable } from "@/components/data-table";
import { OptionPicker } from "@/components/option-picker";
import { PageHeader } from "@/components/page-header";
import { PeriodSelect } from "@/components/period-select";
import { SearchField } from "@/components/search-field";
import { StatCard } from "@/components/stat-card";
import { TimeSeriesChart } from "@/components/time-series-chart";
import { parseApiDate } from "@/shared/lib/format";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";

type Row = Outcome & { id: string };
const periodHours = { "1h": 1, "24h": 24, "7d": 168, "30d": 720 };

export function OutcomesPage() {
	const { org = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { params, apply } = useUrlFilters();
	const project = params.get("project") ?? undefined;
	const search = params.get("query") ?? "";
	const outcome = params.get("outcome") ?? undefined;
	const requested = params.get("period") as StatsPeriod | "all" | null;
	const period = requested && (requested === "all" || statsPeriods.includes(requested)) ? requested : "all";
	const query = useQuery(project ? projectOutcomesQuery(org, project) : organizationOutcomesQuery(org));
	const cutoff = period === "all" ? -Infinity : Math.floor((Date.now() - periodHours[period] * 3600000) / 3600000) * 3600000;
	const data = (query.data ?? []).filter((row) => parseApiDate(row.bucket) >= cutoff);
	const totals = new Map<string, number>();
	for (const row of data) totals.set(row.outcome, (totals.get(row.outcome) ?? 0) + row.count);
	const rows: Row[] = data.filter((row) =>
		(!outcome || row.outcome === outcome) &&
		[row.category, row.reason].join(" ").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
	).map((row, index) => ({ ...row, id: `${row.bucket}/${index}` }));
	const hourly = new Map<number, number>();
	let oldest = Infinity;
	let newest = -Infinity;
	for (const row of rows) {
		const at = parseApiDate(row.bucket);
		if (!Number.isFinite(at)) continue;
		oldest = Math.min(oldest, at);
		newest = Math.max(newest, at);
		hourly.set(at, (hourly.get(at) ?? 0) + row.count);
	}
	const interval = newest - oldest > 168 * 3_600_000 ? 86_400_000 : 3_600_000;
	const buckets = new Map<number, number>();
	for (const [timestamp, count] of hourly) {
		const at = Math.floor(timestamp / interval) * interval;
		buckets.set(at, (buckets.get(at) ?? 0) + count);
	}
	const first = Math.floor(oldest / interval) * interval;
	const last = Math.floor(newest / interval) * interval;
	const chart = Array.from({ length: buckets.size ? (last - first) / interval + 1 : 0 }, (_, index) => {
		const at = first + index * interval;
		return { at, value: buckets.get(at) ?? 0 };
	});

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "bucket", header: t("outcomes.columns.bucket"), cell: ({ row }) => format.dateTime(row.original.bucket) },
		{ accessorKey: "category", header: t("outcomes.columns.category") },
		{ accessorKey: "outcome", header: t("outcomes.columns.outcome"), cell: ({ row }) => t(`outcomes.${row.original.outcome}`, { defaultValue: row.original.outcome }) },
		{ accessorKey: "reason", header: t("outcomes.columns.reason"), cell: ({ row }) => row.original.reason || "—" },
		{ accessorKey: "count", header: t("outcomes.columns.count"), cell: ({ row }) => format.number(row.original.count) },
	];

	return (
		<div className="space-y-5">
			<PageHeader title={t("outcomes.title")} description={t("outcomes.description")} />
			<div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
				<ProjectSelect org={org} value={project} onValueChange={(project) => apply({ project, outcome: null })} allowAll />
				<PeriodSelect value={period} options={[...statsPeriods, "all"] as const} onValueChange={(period) => apply({ period })} />
				<OptionPicker label={t("outcomes.outcome")} placeholder={t("outcomes.everyOutcome")} items={[...totals.keys()].map((value) => ({ value, label: t(`outcomes.${value}`, { defaultValue: value }) }))} values={outcome ? [outcome] : []} onChange={([outcome]) => apply({ outcome })} />
				<SearchField className="min-w-48 flex-1" label={t("outcomes.search")} value={search} onChange={(query) => apply({ query: query || null }, true)} />
			</div>
			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				{[...totals].map(([kind, count]) => (
					<button key={kind} type="button" className="rounded-xl text-left outline-offset-2 focus-visible:outline-2" aria-pressed={kind === outcome} onClick={() => apply({ outcome: kind === outcome ? null : kind })}>
						<StatCard label={t(`outcomes.${kind}`, { defaultValue: kind })} value={format.number(count)} hint={t(`periods.${period}`)} />
					</button>
				))}
			</div>
			{chart.length > 0 && <Card>
				<CardHeader><CardTitle>{t(interval === 86_400_000 ? "outcomes.byDay" : "outcomes.byHour")}</CardTitle></CardHeader>
				<CardContent><TimeSeriesChart key={JSON.stringify([project, period, outcome, search])} data={chart} label={t("outcomes.columns.count")} variant="bars" explore className="h-52" /></CardContent>
			</Card>}
			<DataTable columns={columns} data={rows} isLoading={query.isPending} error={query.error} onRetry={() => void query.refetch()} emptyMessage={t("outcomes.empty")} emptyAction={outcome || search ? <Button variant="outline" size="sm" onClick={() => apply({ query: null, outcome: null })}>{t("common.resetFilters")}</Button> : undefined} />
		</div>
	);
}
