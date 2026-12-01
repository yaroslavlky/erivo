import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { z } from "zod";
import { projectApi, projectKeys, projectKeysQuery, type ProjectKey } from "@/entities/project";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { DataTable } from "@/components/data-table";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { Badge } from "@/shared/ui/badge";
import type { ColumnDef } from "@tanstack/react-table";

const schema = z.object({
	label: z.string().trim().min(1),
	rate_limit_count: z.number().int().min(0).optional(),
	rate_limit_window: z.number().int().min(1).optional(),
});
type FormValues = z.infer<typeof schema>;
type Row = ProjectKey & { id: string };

export function ProjectKeysPage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState<ProjectKey | null>(null);
	const { data = [], isPending, error } = useQuery(projectKeysQuery(org, project));
	const invalidate = () => queryClient.invalidateQueries({ queryKey: projectKeys.keys(org, project) });
	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: { label: "", rate_limit_count: 0, rate_limit_window: 60 },
	});

	const create = useMutation({
		mutationFn: (values: FormValues) => {
			const body = { label: values.label, is_active: editing?.isActive ?? true, rate_limit_count: values.rate_limit_count ?? 0, rate_limit_window: values.rate_limit_window ?? 60 };
			return editing ? projectApi.updateKey(org, project, editing.id, body) : projectApi.createKey(org, project, body);
		},
		onSuccess: async () => {
			await invalidate();
			setOpen(false);
			form.reset();
		},
	});
	const toggle = useMutation({
		mutationFn: (key: ProjectKey) =>
			projectApi.updateKey(org, project, key.id, {
				label: key.name,
				is_active: !key.isActive,
				rate_limit_count: key.rateLimit.count,
				rate_limit_window: key.rateLimit.window,
			}),
		onSuccess: invalidate,
	});
	const remove = useMutation({
		mutationFn: (keyId: string) => projectApi.removeKey(org, project, keyId),
		onSuccess: invalidate,
	});

	function openEditor(key: ProjectKey | null) {
		setEditing(key);
		form.reset({ label: key?.name ?? "", rate_limit_count: key?.rateLimit.count ?? 0, rate_limit_window: key?.rateLimit.window ?? 60 });
		create.reset();
		setOpen(true);
	}

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "name", header: t("projects.keys.label") },
		{
			accessorKey: "dsn",
			header: "DSN",
			cell: ({ row }) => (
				<div className="flex items-center gap-2">
					<span className="max-w-72 truncate font-mono text-xs">{row.original.dsn.public}</span>
					<CopyButton value={row.original.dsn.public} />
				</div>
			),
		},
		{
			id: "rate",
			header: t("projects.keys.rateLimit"),
			cell: ({ row }) => (
				<Badge variant="secondary">
					{row.original.rateLimit.count ? `${row.original.rateLimit.count} / ${row.original.rateLimit.window}s` : t("projects.keys.noLimit")}
				</Badge>
			),
		},
		{
			id: "active",
			header: t("projects.keys.active"),
			cell: ({ row }) => (
				<Switch aria-label={t("projects.keys.active") + " " + row.original.name} checked={row.original.isActive} disabled={toggle.isPending} onCheckedChange={() => toggle.mutate(row.original)} />
			),
		},
		{
			id: "actions",
			header: "",
			cell: ({ row }) => (
				<div className="flex items-center gap-2"><Button variant="outline" size="sm" onClick={() => openEditor(row.original)}>{t("common.edit")}</Button>
				<ConfirmDialog
					trigger={<Button variant="destructive" size="sm">{t("common.delete")}</Button>}
					title={t("projects.keys.removeTitle", { name: row.original.name })}
					pending={remove.isPending}
					onConfirm={() => remove.mutateAsync(row.original.id)}
				/>
				</div>
			),
		},
	];

	return (
		<div className="space-y-6">
			<PageHeader
				title={t("projects.keys.title")}
				description={t("projects.keys.description")}
				actions={
					<Dialog open={open} onOpenChange={setOpen}>
						<DialogTrigger asChild>
							<Button onClick={() => openEditor(null)}>{t("projects.keys.create")}</Button>
						</DialogTrigger>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>{t(editing ? "common.edit" : "projects.keys.create")}</DialogTitle>
								<DialogDescription>{t("projects.keys.createDescription")}</DialogDescription>
							</DialogHeader>
							<form id="create-key" className="space-y-4" onSubmit={form.handleSubmit((values) => create.mutate(values))}>
								<FieldGroup>
									<Field>
										<FieldLabel htmlFor="key-label">{t("projects.keys.label")}</FieldLabel>
										<Input id="key-label" {...form.register("label")} />
										{form.formState.errors.label && <FieldError>{t("common.invalidValue")}</FieldError>}
									</Field>
									<Field>
										<FieldLabel htmlFor="key-count">{t("projects.keys.rateCount")}</FieldLabel>
										<Input id="key-count" type="number" {...form.register("rate_limit_count", { valueAsNumber: true })} />
										{form.formState.errors.rate_limit_count && <FieldError>{t("common.invalidValue")}</FieldError>}
									</Field>
									<Field>
										<FieldLabel htmlFor="key-window">{t("projects.keys.rateWindow")}</FieldLabel>
										<Input id="key-window" type="number" {...form.register("rate_limit_window", { valueAsNumber: true })} />
										{form.formState.errors.rate_limit_window && <FieldError>{t("common.invalidValue")}</FieldError>}
									</Field>
								</FieldGroup>
								<ErrorAlert error={create.error} />
							</form>
							<DialogFooter>
								<Button type="submit" form="create-key" disabled={create.isPending}>
									{t(editing ? "common.save" : "common.create")}
								</Button>
							</DialogFooter>
						</DialogContent>
					</Dialog>
				}
			/>
			<ErrorAlert error={toggle.error} />
			<DataTable
				columns={columns}
				data={data.map((key) => ({ ...key, id: key.id }))}
				isLoading={isPending}
				error={error}
				emptyMessage={t("projects.keys.empty")}
			/>
		</div>
	);
}
