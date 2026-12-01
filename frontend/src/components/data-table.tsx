import {
	flexRender,
	getCoreRowModel,
	useReactTable,
	type ColumnDef,
	type RowSelectionState,
} from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import { DatabaseIcon } from "@solar-icons/react/linear/database";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Checkbox } from "@/shared/ui/checkbox";
import { cn } from "@/shared/lib/utils";

export function DataTable<TData extends { id: string | number }>({
	columns,
	data,
	isLoading,
	emptyMessage,
	emptyAction,
	error,
	onRetry,
	mobileHiddenColumns = [],
	selectedIds,
	onSelectedIdsChange,
	onRowClick,
}: {
	columns: ColumnDef<TData, unknown>[];
	data: TData[];
	isLoading?: boolean;
	emptyMessage?: string;
	emptyAction?: ReactNode;
	error?: unknown;
	onRetry?: () => void;
	mobileHiddenColumns?: string[];
	selectedIds?: string[];
	onSelectedIdsChange?: (ids: string[]) => void;
	onRowClick?: (row: TData) => void;
}) {
	const { t } = useTranslation();
	const selectable = Boolean(onSelectedIdsChange);
	const rowSelection: RowSelectionState = Object.fromEntries(
		(selectedIds ?? []).map((id) => [id, true])
	);

	const selectColumn: ColumnDef<TData, unknown> = {
		id: "select",
		header: ({ table }) => (
			<Checkbox
				aria-label={t("common.selectPage")}
				disabled={isLoading || data.length === 0}
				checked={table.getIsAllRowsSelected() || (table.getIsSomeRowsSelected() ? "indeterminate" : false)}
				onCheckedChange={(checked) =>
					onSelectedIdsChange?.(checked ? data.map((row) => String(row.id)) : [])
				}
			/>
		),
		cell: ({ row }) => (
			<Checkbox
				aria-label={t("common.select")}
				checked={row.getIsSelected()}
				onCheckedChange={(checked) =>
					onSelectedIdsChange?.(
						checked
							? [...(selectedIds ?? []), String(row.original.id)]
							: (selectedIds ?? []).filter((id) => id !== String(row.original.id))
					)
				}
				onClick={(event) => event.stopPropagation()}
			/>
		),
	};

	const table = useReactTable({
		data,
		columns: selectable ? [selectColumn, ...columns] : columns,
		getCoreRowModel: getCoreRowModel(),
		getRowId: (row) => String(row.id),
		state: { rowSelection },
	});

	return (
		<div className="min-w-0 overflow-hidden rounded-xl border bg-card">
			<Table aria-busy={isLoading} className={cn(mobileHiddenColumns.length > 0 && "max-sm:table-fixed")}>
				<TableHeader className="bg-muted/60">
					{table.getHeaderGroups().map((group) => (
						<TableRow key={group.id}>
							{group.headers.map((header) => (
								<TableHead key={header.id} scope="col" className={cn(
									header.id === "select" ? "w-10 pl-3" : "px-3 text-xs text-muted-foreground",
									mobileHiddenColumns.includes(header.column.id) && "hidden sm:table-cell",
								)}>
									{header.isPlaceholder
										? null
										: flexRender(header.column.columnDef.header, header.getContext())}
								</TableHead>
							))}
						</TableRow>
					))}
				</TableHeader>
				<TableBody>
					{isLoading &&
						Array.from({ length: 5 }).map((_, index) => (
							<TableRow key={`skeleton-${index}`}>
								<TableCell colSpan={table.getAllColumns().length}>
									<Skeleton className="h-5 w-full" />
								</TableCell>
							</TableRow>
						))}
					{!isLoading && table.getRowModel().rows.length === 0 && (
						<TableRow>
							<TableCell
								colSpan={table.getAllColumns().length}
								className="p-4 text-center"
							>
								{error ? (
									<div className="space-y-2"><ErrorAlert error={error} />{onRetry && <Button variant="outline" size="sm" onClick={onRetry}>{t("common.retry")}</Button>}</div>
								) : <EmptyState icon={<DatabaseIcon />} title={emptyMessage ?? t("common.empty")} action={emptyAction} />}
							</TableCell>
						</TableRow>
					)}
					{!isLoading &&
						table.getRowModel().rows.map((row) => (
							<TableRow
								key={row.id}
								data-state={row.getIsSelected() ? "selected" : undefined}
								className={cn(onRowClick && "cursor-pointer")}
							onClick={(event) => {
								if (!(event.target as HTMLElement).closest("a,button,input,[role=checkbox]")) onRowClick?.(row.original);
							}}
							>
								{row.getVisibleCells().map((cell) => (
								<TableCell key={cell.id} className={cn("px-3 py-2.5", mobileHiddenColumns.includes(cell.column.id) && "hidden sm:table-cell")}>
										{flexRender(cell.column.columnDef.cell, cell.getContext())}
									</TableCell>
								))}
							</TableRow>
						))}
				</TableBody>
			</Table>
		</div>
	);
}
