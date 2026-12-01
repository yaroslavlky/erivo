import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { replaysQuery, type ReplaySummary } from "@/entities/replay";
import { CursorPagination } from "@/components/cursor-pagination";
import { PeriodSelect } from "@/components/period-select";
import { statsPeriods, type StatsPeriod } from "@/entities/dashboard";
import { DataTable } from "@/components/data-table";
import { SearchField } from "@/components/search-field";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { PageHeader } from "@/components/page-header";
import { RelativeTime } from "@/components/relative-time";
import { parseApiDate } from "@/shared/lib/format";
import { useFormatters } from "@/shared/hooks/use-formatters";

type Row = ReplaySummary & { id: string };

export function ProjectReplaysPage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { params, apply, cursorHref } = useUrlFilters();
	const search = params.get("query") ?? "";
	const requested = params.get("period") as StatsPeriod | "all" | null;
	const period = requested === "all" || (requested && statsPeriods.includes(requested)) ? requested : "all";
	const list = useQuery(replaysQuery(org, project, { query: search.trim() || undefined, period: period === "all" ? undefined : period, cursor: params.get("cursor") ?? undefined }));
	const data = list.data?.items ?? [];

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "replay_id", header: t("replays.columns.id"), cell: ({ row }) => <Link className="font-mono text-xs hover:underline" to={`/o/${org}/p/${project}/replays/${row.original.replay_id}`}>{row.original.replay_id}</Link> },
		{ accessorKey: "segment_count", header: t("replays.columns.segments"), cell: ({ row }) => format.number(row.original.segment_count) },
		{ accessorKey: "first_seen", header: t("replays.columns.first"), cell: ({ row }) => <RelativeTime value={row.original.first_seen} /> },
		{ id: "duration", header: t("replays.durationColumn"), cell: ({ row }) => format.duration(Math.max(0, parseApiDate(row.original.last_seen) - parseApiDate(row.original.first_seen))) },
		{ accessorKey: "last_seen", header: t("replays.columns.last"), cell: ({ row }) => <RelativeTime value={row.original.last_seen} /> },
	];

	return (
		<div className="space-y-6">
			<PageHeader title={t("replays.title")} description={t("replays.description")} />
			<div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
				<SearchField className="min-w-40 flex-1" maxLength={200} label={t("replays.search")} value={search} onChange={(query) => apply({ query: query || null }, true)} />
				<PeriodSelect value={period} options={[...statsPeriods, "all"] as const} onValueChange={(period) => apply({ period })} />
			</div>
			<DataTable
				columns={columns}
				data={data.map((item) => ({ ...item, id: item.replay_id }))}
				isLoading={list.isPending}
				error={list.error}
				onRetry={() => void list.refetch()}
				emptyMessage={t("replays.empty")}
			/>
			<CursorPagination previous={list.data?.previous} next={list.data?.next} count={list.data?.items.length} href={cursorHref} />
		</div>
	);
}
