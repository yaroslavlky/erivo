import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { debugFilesQuery, projectApi, projectKeys, type DebugFile } from "@/entities/project";
import { toast } from "sonner";
import { FileUpload } from "@/components/file-upload";
import { CopyButton } from "@/components/copy-button";
import { SearchField } from "@/components/search-field";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";

type Row = DebugFile & { id: number };

export function ProjectDebugFilesPage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const queryClient = useQueryClient();
	const [file, setFile] = useState<File | null>(null);
	const [search, setSearch] = useState("");
	const files = useQuery(debugFilesQuery(org, project));
	const invalidate = () => queryClient.invalidateQueries({ queryKey: projectKeys.debugFiles(org, project) });

	const upload = useMutation({
		mutationFn: () => projectApi.uploadDebugFile(org, project, file as File),
		onSuccess: async () => {
			setFile(null);
			toast.success(t("files.uploaded"));
			await invalidate();
		},
	});
	const remove = useMutation({
		mutationFn: (id: number) => projectApi.removeDebugFile(org, project, id),
		onSuccess: invalidate,
	});

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "debug_id", header: "Debug ID", cell: ({ row }) => <div className="flex items-center gap-2"><span className="font-mono text-xs">{row.original.debug_id}</span><CopyButton value={row.original.debug_id} /></div> },
		{ accessorKey: "arch", header: t("debugFiles.columns.arch") },
		{ accessorKey: "file_format", header: t("debugFiles.columns.format") },
		{ accessorKey: "size", header: t("debugFiles.columns.size"), cell: ({ row }) => format.number(row.original.size) },
		{
			id: "actions",
			header: "",
			cell: ({ row }) => (
				<ConfirmDialog
					trigger={<Button variant="destructive" size="sm">{t("common.delete")}</Button>}
					title={t("debugFiles.removeTitle")}
					pending={remove.isPending}
					onConfirm={() => remove.mutateAsync(row.original.id)}
				/>
			),
		},
	];

	return (
		<div className="space-y-6">
			<PageHeader title={t("debugFiles.title")} description={t("debugFiles.description")} />
			<Card>
				<CardHeader>
					<CardTitle>{t("debugFiles.upload")}</CardTitle>
					<CardDescription>{t("files.debugHelp")}</CardDescription>
				</CardHeader>
				<CardContent>
					<FileUpload id="debug-file" label={t("debugFiles.file")} file={file} onFile={setFile} onUpload={() => upload.mutate()} pending={upload.isPending} error={upload.error} />
				</CardContent>
			</Card>
			<SearchField className="max-w-sm" label={t("debugFiles.title")} value={search} onChange={setSearch} />
			<DataTable
				columns={columns}
				data={(files.data ?? []).filter((item) => [item.debug_id, item.arch, item.file_format].join(" ").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))}
				error={files.error}
				onRetry={() => void files.refetch()}
				isLoading={files.isPending}
				emptyMessage={t("debugFiles.empty")}
			/>
		</div>
	);
}
