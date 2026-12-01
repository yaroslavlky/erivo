import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { traceQuery, type TraceDetail } from "@/entities/transaction";
import { TraceViewer } from "@/components/trace-viewer";
import { Button } from "@/shared/ui/button";
import { CopyButton } from "@/components/copy-button";
import { DataTable } from "@/components/data-table";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { RelativeTime } from "@/components/relative-time";
import { StatCard } from "@/components/stat-card";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { Skeleton } from "@/shared/ui/skeleton";

type Row = TraceDetail["transactions"][number] & { id: string };

export function TraceDetailPage() {
	const { org = "", project = "", traceId = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { params, apply } = useUrlFilters();
	const { data, isPending, error } = useQuery(traceQuery(org, project, traceId));

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "name", header: t("transactions.columns.name"), cell: ({ row }) => <Link className="font-medium hover:underline" to={`/o/${org}/p/${project}/transactions/${row.original.id}`}>{row.original.name}</Link> },
		{ accessorKey: "op", header: t("transactions.columns.op"), cell: ({ row }) => row.original.op ?? "—" },
		{ accessorKey: "durationMs", header: t("transactions.columns.duration"), cell: ({ row }) => format.duration(row.original.durationMs) },
		{ accessorKey: "startedAt", header: t("transactions.columns.started"), cell: ({ row }) => <RelativeTime value={row.original.startedAt} /> },
	];

	return (
		<div className="space-y-6">
			<PageHeader title={t("traces.title")} description={traceId} actions={<><CopyButton value={traceId} /><Button asChild variant="outline"><Link to={`/o/${org}/logs?project=${encodeURIComponent(project)}&trace=${traceId}`}>{t("logs.title")}</Link></Button></>} />
			<ErrorAlert error={error} />
			{isPending && <Skeleton className="h-24 w-full" />}
			{data && (
				<>
					<div className="grid gap-4 sm:grid-cols-2">
						<StatCard label={t("traces.transactions")} value={format.number(data.transaction_count)} />
						<StatCard label={t("traces.totalDuration")} value={format.duration(data.total_duration_ms)} />
					</div>
					<TraceViewer transactions={data.transactions} service={project} selected={params.get("span")} onSelect={(span) => apply({ span }, true)} />
				</>
			)}
			<DataTable
				columns={columns}
				data={(data?.transactions ?? []).map((item) => ({ ...item, id: item.id }))}
				isLoading={isPending}
				emptyMessage={t("traces.empty")}
			/>
		</div>
	);
}
