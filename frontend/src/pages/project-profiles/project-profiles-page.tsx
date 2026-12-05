import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { profilesQuery, type ProfileSummary } from "@/entities/profile";
import { CursorPagination } from "@/components/cursor-pagination";
import { PeriodSelect } from "@/components/period-select";
import { statsPeriods, type StatsPeriod } from "@/entities/dashboard";
import { DataTable } from "@/components/data-table";
import { SearchField } from "@/components/search-field";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { PageHeader } from "@/components/page-header";
import { RelativeTime } from "@/components/relative-time";

type Row = ProfileSummary & { id: string };

const metadataColumn = { className: "w-px text-muted-foreground" };

export function ProjectProfilesPage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const { params, apply, cursorHref } = useUrlFilters();
	const search = params.get("query") ?? "";
	const requested = params.get("period") as StatsPeriod | "all" | null;
	const period = requested === "all" || (requested && statsPeriods.includes(requested)) ? requested : "all";
	const list = useQuery(profilesQuery(org, project, { query: search.trim() || undefined, period: period === "all" ? undefined : period, cursor: params.get("cursor") ?? undefined }));
	const data = list.data?.items ?? [];

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "id", header: t("profiles.columns.id"), cell: ({ row }) => <Link className="font-mono text-xs hover:underline" to={`/o/${org}/p/${project}/profiles/${row.original.id}`}>{row.original.id}</Link> },
		{ accessorKey: "platform", meta: metadataColumn, header: t("projects.columns.platform"), cell: ({ row }) => row.original.platform ?? "—" },
		{ accessorKey: "release", meta: metadataColumn, header: t("issues.events.release"), cell: ({ row }) => row.original.release ?? "—" },
		{ accessorKey: "environment", meta: metadataColumn, header: t("issues.events.environment"), cell: ({ row }) => row.original.environment ?? "—" },
		{ accessorKey: "timestamp", meta: { className: "w-px text-right text-muted-foreground" }, header: t("profiles.columns.time"), cell: ({ row }) => <RelativeTime value={row.original.timestamp} /> },
	];

	return (
		<div className="space-y-4">
			<PageHeader title={t("profiles.title")} description={t("profiles.description")} />
			<div className="flex flex-wrap items-center gap-2">
				<SearchField className="min-w-40 flex-1" maxLength={200} label={t("profiles.search")} value={search} onChange={(query) => apply({ query: query || null }, true)} />
				<PeriodSelect value={period} options={[...statsPeriods, "all"] as const} onValueChange={(period) => apply({ period })} />
			</div>
			<DataTable
				columns={columns}
				data={data.map((item) => ({ ...item, id: item.id }))}
				isLoading={list.isPending}
				error={list.error}
				onRetry={() => void list.refetch()}
				emptyMessage={t("profiles.empty")}
			/>
			<CursorPagination previous={list.data?.previous} next={list.data?.next} count={list.data?.items.length} href={cursorHref} />
		</div>
	);
}
