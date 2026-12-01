import type { ColumnDef } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import type { CheckIn } from "@/entities/monitor";
import { DataTable } from "@/components/data-table";
import { RelativeTime } from "@/components/relative-time";
import { StatusBadge, type Tone } from "@/components/status-badge";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { Button } from "@/shared/ui/button";

const statusTone: Record<string, Tone> = { ok: "success", in_progress: "info", error: "danger", missed: "warning" };

export function CheckInTable({ data, pending, error, onRetry, projectName, onMonitor }: {
	data: CheckIn[];
	pending: boolean;
	error: unknown;
	onRetry: () => void;
	projectName?: (id: number) => string | undefined;
	onMonitor?: (row: CheckIn) => void;
}) {
	const { t } = useTranslation();
	const format = useFormatters();
	const columns: ColumnDef<CheckIn, unknown>[] = [
		{ accessorKey: "monitorSlug", header: t("monitors.columns.monitor"), cell: ({ row }) => (
			<div className="space-y-0.5">
				{onMonitor ? <Button size="xs" variant="link" className="p-0" onClick={() => onMonitor(row.original)}>{row.original.monitorSlug}</Button> : <span>{row.original.monitorSlug}</span>}
				{projectName && <div className="text-xs text-muted-foreground">{projectName(row.original.project_id)}</div>}
			</div>
		) },
		{ accessorKey: "status", header: t("monitors.columns.status"), cell: ({ row }) => <StatusBadge tone={statusTone[row.original.status] ?? "neutral"}>{t(`monitors.status.${row.original.status}`, { defaultValue: row.original.status })}</StatusBadge> },
		{ accessorKey: "durationMs", header: t("monitors.columns.duration"), cell: ({ row }) => format.duration(row.original.durationMs) },
		{ accessorKey: "timestamp", header: t("monitors.columns.time"), cell: ({ row }) => <RelativeTime value={row.original.timestamp} /> },
	];
	return <DataTable columns={columns} data={data} isLoading={pending} error={error} onRetry={onRetry} emptyMessage={t("monitors.empty")} />;
}
