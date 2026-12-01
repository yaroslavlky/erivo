import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { statsPeriods, type StatsPeriod } from "@/entities/dashboard";
import { metricPointsQuery, metricSummaryQuery, type MetricSummary } from "@/entities/metric";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { OptionPicker } from "@/components/option-picker";
import { PageHeader } from "@/components/page-header";
import { PeriodSelect } from "@/components/period-select";
import { TimeSeriesChart } from "@/components/time-series-chart";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { parseApiDate } from "@/shared/lib/format";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";

function metricId(item: MetricSummary) {
	return JSON.stringify([item.name, item.type, item.unit]);
}

export function ProjectMetricsPage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { params, apply } = useUrlFilters();
	const requested = params.get("period") as StatsPeriod | null;
	const period = requested && statsPeriods.includes(requested) ? requested : "24h";
	const summary = useQuery(metricSummaryQuery(org, project, period));
	const metrics = summary.data ?? [];
	const active = metrics.find((item) => metricId(item) === params.get("metric")) ?? metrics[0];
	const identity = active ? { name: active.name, type: active.type, unit: active.unit } : undefined;
	const points = useQuery({ ...metricPointsQuery(org, project, period, identity), enabled: Boolean(active) });
	const chart = (points.data ?? []).map((point) => ({
		at: parseApiDate(point.timestamp),
		value: point.value,
	})).filter(({ at }) => Number.isFinite(at)).sort((left, right) => left.at - right.at);
	const columns: ColumnDef<MetricSummary & { id: string }, unknown>[] = [
		{
			accessorKey: "name",
			header: t("metrics.columns.name"),
			cell: ({ row }) => <Button variant="link" size="xs" className="font-mono" onClick={() => apply({ metric: row.original.id })}>{row.original.name}</Button>,
		},
		{ accessorKey: "type", header: t("metrics.columns.type") },
		{ accessorKey: "unit", header: t("metrics.columns.unit"), cell: ({ row }) => row.original.unit || "—" },
		{ accessorKey: "count", header: t("metrics.columns.count"), cell: ({ row }) => format.number(row.original.count) },
		{ accessorKey: "avg", header: "avg", cell: ({ row }) => format.number(row.original.avg) },
		{ accessorKey: "p95", header: "p95", cell: ({ row }) => format.number(row.original.p95) },
		{ accessorKey: "max", header: "max", cell: ({ row }) => format.number(row.original.max) },
	];

	return (
		<div className="space-y-5">
			<PageHeader title={t("metrics.title")} description={t("metrics.description")} />
			<div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
				<OptionPicker label={t("metrics.select")} placeholder={t("metrics.select")} items={metrics.map((item) => ({ value: metricId(item), label: [item.name, item.type, item.unit].filter(Boolean).join(" · ") }))} values={active ? [metricId(active)] : []} onChange={([metric]) => apply({ metric })} allowClear={false} disabled={summary.isPending || !metrics.length} />
				<PeriodSelect value={period} options={statsPeriods} onValueChange={(period) => apply({ period })} />
			</div>
			{active && <Card>
				<CardHeader>
					<CardTitle>{[active.name, active.unit].filter(Boolean).join(" · ")}</CardTitle>
					<CardDescription>{t("metrics.pointsLimit")}</CardDescription>
				</CardHeader>
				<CardContent>
					{points.isPending ? <Skeleton className="h-64" /> : points.error ? <ErrorAlert error={points.error} /> : chart.length ? <TimeSeriesChart key={JSON.stringify([metricId(active), period])} data={chart} label={active.unit || active.name} explore /> : <EmptyState title={t("metrics.noPoints")} />}
				</CardContent>
			</Card>}
			<DataTable columns={columns} data={metrics.map((item) => ({ ...item, id: metricId(item) }))} isLoading={summary.isPending} error={summary.error} onRetry={() => void summary.refetch()} emptyMessage={t("metrics.empty")} />
		</div>
	);
}
