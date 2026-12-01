import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { z } from "zod";
import { monitorChecksQuery, monitorKeys, uptimeApi, uptimeMonitorsQuery, type UptimeMonitor } from "@/entities/monitor";
import { CheckInTable } from "@/blocks/check-in-table";
import { SearchField } from "@/components/search-field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { Switch } from "@/shared/ui/switch";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { RelativeTime } from "@/components/relative-time";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";

const schema = z.object({
	slug: z.string().trim().min(1).regex(/^[a-z0-9][a-z0-9-]*$/),
	name: z.string().trim().min(1),
	url: z.string().trim().url(),
	interval_seconds: z.number().int().min(30),
	timeout_seconds: z.number().int().min(1),
	expected_status: z.number().int().min(100).max(599),
	is_active: z.boolean(),
});
type FormValues = z.infer<typeof schema>;
type Row = UptimeMonitor & { id: number };
const initial: FormValues = { slug: "", name: "", url: "", interval_seconds: 60, timeout_seconds: 10, expected_status: 200, is_active: true };

export function ProjectUptimePage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState<UptimeMonitor | null>(null);
	const [search, setSearch] = useState("");
	const { params, apply } = useUrlFilters();
	const selected = params.get("monitor");
	const history = useQuery({ ...monitorChecksQuery(org, selected ?? "", project, "uptime"), enabled: Boolean(selected) });
	const monitors = useQuery(uptimeMonitorsQuery(org, project));
	const invalidate = () => queryClient.invalidateQueries({ queryKey: monitorKeys.uptime(org, project) });
	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: initial,
	});

	const create = useMutation({
		mutationFn: (values: FormValues) => editing ? uptimeApi.update(org, project, editing.id, values) : uptimeApi.create(org, project, values),
		onSuccess: async () => {
			await invalidate();
			setOpen(false);
			form.reset();
		},
	});
	const remove = useMutation({
		mutationFn: (id: number) => uptimeApi.remove(org, project, id),
		onSuccess: invalidate,
	});

	function openEditor(monitor: UptimeMonitor | null) {
		setEditing(monitor);
		form.reset(monitor ?? initial);
		create.reset();
		setOpen(true);
	}

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "name", header: t("uptime.columns.name"), cell: ({ row }) => (
			<div className="min-w-0">
				<Button variant="link" size="xs" className="h-auto p-0" onClick={() => apply({ monitor: row.original.slug })}>{row.original.name}</Button>
				<p className="truncate text-xs text-muted-foreground">{row.original.url}</p>
			</div>
		) },
		{ accessorKey: "interval_seconds", header: t("uptime.columns.interval"), cell: ({ row }) => `${row.original.interval_seconds}s` },
		{
			accessorKey: "last_status",
			header: t("uptime.columns.status"),
			cell: ({ row }) => (
				<StatusBadge tone={!row.original.is_active ? "neutral" : row.original.last_status === "ok" ? "success" : row.original.last_status ? "danger" : "neutral"}>
					{row.original.is_active ? row.original.last_status ? t(`monitors.status.${row.original.last_status}`, { defaultValue: row.original.last_status }) : t("uptime.notChecked") : t("projects.inactive")}
				</StatusBadge>
			),
		},
		{ accessorKey: "last_checked_at", header: t("uptime.columns.checked"), cell: ({ row }) => <RelativeTime value={row.original.last_checked_at} /> },
		{
			id: "actions",
			header: "",
			cell: ({ row }) => (
				<div className="flex items-center gap-2"><Button variant="outline" size="sm" onClick={() => openEditor(row.original)}>{t("common.edit")}</Button>
				<ConfirmDialog
					trigger={<Button variant="destructive" size="sm">{t("common.delete")}</Button>}
					title={t("uptime.removeTitle", { name: row.original.name })}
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
				title={t("uptime.title")}
				description={t("uptime.description")}
				actions={<Button onClick={() => openEditor(null)}>{t("uptime.create")}</Button>}
			/>
			<Dialog open={open} onOpenChange={setOpen}>

						<DialogContent>
							<DialogHeader>
								<DialogTitle>{t(editing ? "common.edit" : "uptime.create")}</DialogTitle>
								<DialogDescription>{t("uptime.createDescription")}</DialogDescription>
							</DialogHeader>
							<form id="create-monitor" className="space-y-4" onSubmit={form.handleSubmit((values) => create.mutate(values))}>
								<FieldGroup>
									<Field>
										<FieldLabel htmlFor="monitor-name">{t("uptime.columns.name")}</FieldLabel>
										<Input id="monitor-name" {...form.register("name")} />
									{form.formState.errors.name && <FieldError>{t("common.invalidValue")}</FieldError>}
									</Field>
									<Field>
										<FieldLabel htmlFor="monitor-slug">Slug</FieldLabel>
										<Input id="monitor-slug" readOnly={Boolean(editing)} {...form.register("slug")} />
									{form.formState.errors.slug && <FieldError>{t("common.invalidValue")}</FieldError>}
									</Field>
									<Field>
										<FieldLabel htmlFor="monitor-url">URL</FieldLabel>
										<Input id="monitor-url" type="url" {...form.register("url")} />
									{form.formState.errors.url && <FieldError>{t("common.invalidValue")}</FieldError>}
									</Field>
									<div className="grid gap-3 sm:grid-cols-3">
										<Field>
											<FieldLabel htmlFor="monitor-interval">{t("uptime.form.interval")}</FieldLabel>
											<Input id="monitor-interval" type="number" {...form.register("interval_seconds", { valueAsNumber: true })} />
									{form.formState.errors.interval_seconds && <FieldError>{t("common.invalidValue")}</FieldError>}
										</Field>
										<Field>
											<FieldLabel htmlFor="monitor-timeout">{t("uptime.form.timeout")}</FieldLabel>
											<Input id="monitor-timeout" type="number" {...form.register("timeout_seconds", { valueAsNumber: true })} />
									{form.formState.errors.timeout_seconds && <FieldError>{t("common.invalidValue")}</FieldError>}
										</Field>
										<Field>
											<FieldLabel htmlFor="monitor-status">{t("uptime.form.expectedStatus")}</FieldLabel>
											<Input id="monitor-status" type="number" {...form.register("expected_status", { valueAsNumber: true })} />
									{form.formState.errors.expected_status && <FieldError>{t("common.invalidValue")}</FieldError>}
										</Field>
									</div>
								<Field orientation="horizontal">
										<Controller name="is_active" control={form.control} render={({ field }) => <Switch id="monitor-active" checked={field.value} onCheckedChange={field.onChange} />} />
										<FieldLabel htmlFor="monitor-active">{t("uptime.state")}</FieldLabel>
									</Field>
								</FieldGroup>
								<ErrorAlert error={create.error} />
							</form>
							<DialogFooter>
								<Button type="submit" form="create-monitor" disabled={create.isPending}>
									{t(editing ? "common.save" : "common.create")}
								</Button>
							</DialogFooter>
						</DialogContent>
					</Dialog>
			<SearchField className="max-w-sm" label={t("uptime.columns.name")} value={search} onChange={setSearch} />
			<DataTable
				columns={columns}
				data={(monitors.data ?? []).filter((monitor) => [monitor.name, monitor.slug, monitor.url].some((value) => value.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())))}
				error={monitors.error}
				onRetry={() => void monitors.refetch()}
				isLoading={monitors.isPending}
				emptyMessage={t("uptime.empty")}
			/>
			<Sheet open={Boolean(selected)} onOpenChange={(open) => { if (!open) apply({ monitor: null }); }}>
				<SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
					<SheetHeader><SheetTitle>{t("uptime.history")}</SheetTitle><SheetDescription>{selected}</SheetDescription></SheetHeader>
					<div className="px-4 pb-4"><CheckInTable data={history.data ?? []} pending={history.isPending} error={history.error} onRetry={() => void history.refetch()} /></div>
				</SheetContent>
			</Sheet>
		</div>
	);
}
