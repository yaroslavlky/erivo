import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, useFieldArray, useForm, type Control } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { dashboardApi, dashboardKeys, dashboardSummaryQuery, dashboardsQuery, statsPeriods, widgetTypes, type DashboardConfig, type DashboardWidget, type StatsPeriod } from "@/entities/dashboard";
import { metricSummaryQuery } from "@/entities/metric";
import { meQuery } from "@/entities/session";
import { ProjectSelect } from "@/blocks/project-select";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { OptionPicker } from "@/components/option-picker";
import { PageHeader } from "@/components/page-header";
import { PeriodSelect } from "@/components/period-select";
import { SearchField } from "@/components/search-field";
import { StatCard } from "@/components/stat-card";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Skeleton } from "@/shared/ui/skeleton";
import { Switch } from "@/shared/ui/switch";

const widgetSchema = z.object({
	type: z.enum(widgetTypes),
	title: z.string().trim().min(1),
	project_slug: z.string().nullish(),
	metric_name: z.string().nullish(),
});

const schema = z.object({
	name: z.string().trim().min(1).max(100),
	shared: z.boolean(),
	widgets: z.array(widgetSchema).min(1),
});
type FormValues = z.infer<typeof schema>;
const emptyWidget: DashboardWidget = { type: "issues", title: "", project_slug: null, metric_name: null };

export function DashboardsPage() {
	const { org = "", dashboardId } = useParams();
	const { t } = useTranslation();
	const client = useQueryClient();
	const navigate = useNavigate();
	const { params, apply } = useUrlFilters();
	const requested = params.get("period") as StatsPeriod | null;
	const period = requested && statsPeriods.includes(requested) ? requested : "24h";
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const list = useQuery(dashboardsQuery(org));
	const { data: user } = useQuery(meQuery());
	const dashboards = list.data ?? [];
	const selected = dashboards.find((item) => String(item.id) === dashboardId);
	const owned = Boolean(selected && user?.id === selected.user_id);
	const path = `/o/${org}/dashboards`;
	const remove = useMutation({
		mutationFn: (id: number) => dashboardApi.remove(org, id),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: dashboardKeys.list(org) });
			navigate(path);
		},
	});

	return (
		<div className="space-y-5">
			<PageHeader title={selected?.name ?? t("dashboards.title")} description={selected ? t(selected.shared ? "dashboards.shared" : "dashboards.personal") : t("dashboards.description")} actions={
				dashboardId ? <>
					<Button asChild variant="outline"><Link to={path}>{t("dashboards.back")}</Link></Button>
					{owned && selected && <>
						<Button variant="outline" onClick={() => setOpen(true)}>{t("common.edit")}</Button>
						<ConfirmDialog trigger={<Button variant="outline">{t("common.delete")}</Button>} title={t("dashboards.deleteTitle", { name: selected.name })} pending={remove.isPending} onConfirm={() => remove.mutateAsync(selected.id)} />
					</>}
				</> : <Button onClick={() => setOpen(true)}>{t("dashboards.create")}</Button>
			} />
			<ErrorAlert error={list.error} />
			{list.isPending && <Skeleton className="h-44" />}
			{selected && <>
				<PeriodSelect value={period} options={statsPeriods} onValueChange={(period) => apply({ period })} />
				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
					{selected.widgets.flatMap((item, index) => {
						const parsed = widgetSchema.safeParse(item);
						return parsed.success ? [<WidgetValue key={index} org={org} widget={parsed.data} period={period} />] : [];
					})}
				</div>
			</>}
			{!dashboardId && !list.isPending && !list.error && <>
				{dashboards.length > 0 && <SearchField className="max-w-sm" label={t("dashboards.title")} value={search} onChange={setSearch} />}
				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
					{dashboards.filter((item) => item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map((item) => (
						<Link key={item.id} to={`${path}/${item.id}`} className="rounded-xl outline-offset-2">
							<Card className="h-full hover:border-ring">
								<CardHeader><CardTitle>{item.name}</CardTitle><CardDescription>{t(item.shared ? "dashboards.shared" : "dashboards.personal")}</CardDescription></CardHeader>
								<CardContent><Badge variant="secondary">{item.widgets.length} · {t("dashboards.widgets")}</Badge></CardContent>
							</Card>
						</Link>
					))}
				</div>
				{!dashboards.length && <EmptyState title={t("dashboards.empty")} description={t("dashboards.emptyDescription")} action={<Button onClick={() => setOpen(true)}>{t("dashboards.create")}</Button>} />}
			</>}
			{dashboardId && !selected && list.isSuccess && <EmptyState title={t("common.noResults")} action={<Button asChild variant="outline"><Link to={path}>{t("dashboards.back")}</Link></Button>} />}
			{open && <DashboardEditor org={org} dashboard={selected} period={period} onClose={() => setOpen(false)} onSaved={(item) => {
				client.setQueryData<DashboardConfig[]>(dashboardKeys.list(org), (current) => [...(current ?? []).filter((entry) => entry.id !== item.id), item]);
				void client.invalidateQueries({ queryKey: dashboardKeys.list(org) });
				setOpen(false);
				navigate(`${path}/${item.id}${params.toString() ? `?${params}` : ""}`);
			}} />}
		</div>
	);
}

function DashboardEditor({ org, dashboard, period, onClose, onSaved }: {
	org: string;
	dashboard?: DashboardConfig;
	period: StatsPeriod;
	onClose: () => void;
	onSaved: (dashboard: DashboardConfig) => void;
}) {
	const { t } = useTranslation();
	const existing = dashboard?.widgets.flatMap((item) => { const result = widgetSchema.safeParse(item); return result.success ? [result.data] : []; });
	const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: {
		name: dashboard?.name ?? "",
		shared: dashboard?.shared ?? false,
		widgets: existing?.length ? existing : [{ ...emptyWidget }],
	} });
	const { fields, append, remove } = useFieldArray({ control: form.control, name: "widgets" });
	const preview = form.watch("widgets");
	const save = useMutation({
		mutationFn: (values: FormValues) => dashboard ? dashboardApi.update(org, dashboard.id, values) : dashboardApi.create(org, values),
		onSuccess: (item) => { toast.success(t("common.updated")); onSaved(item); },
	});
	return (
		<Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
			<DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
				<DialogHeader><DialogTitle>{t(dashboard ? "dashboards.edit" : "dashboards.create")}</DialogTitle><DialogDescription>{t("dashboards.createDescription")}</DialogDescription></DialogHeader>
				<form id="dashboard-editor" className="space-y-4" onSubmit={form.handleSubmit((values) => {
					for (const [index, item] of values.widgets.entries()) {
						if (item.type === "metric" && (!item.project_slug || !item.metric_name)) {
							form.setError(`widgets.${index}.metric_name`, { message: t("dashboards.widget.metricProjectRequired") });
							return;
						}
					}
					save.mutate(values);
				})}>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="dashboard-name">{t("dashboards.fields.name")}</FieldLabel>
							<Input id="dashboard-name" aria-invalid={Boolean(form.formState.errors.name)} {...form.register("name")} />
							{form.formState.errors.name && <FieldError>{t("common.required")}</FieldError>}
						</Field>
						<Field orientation="horizontal">
							<Controller name="shared" control={form.control} render={({ field }) => <Switch id="dashboard-shared" checked={field.value} onCheckedChange={field.onChange} />} />
							<FieldLabel htmlFor="dashboard-shared">{t("dashboards.fields.shared")}</FieldLabel>
						</Field>
					</FieldGroup>
					{fields.map((field, index) => <div key={field.id} className="space-y-3 rounded-xl border p-3">
						<div className="grid items-end gap-3 sm:grid-cols-2">
							<Field>
								<FieldLabel htmlFor={`widget-type-${index}`}>{t("dashboards.widget.type")}</FieldLabel>
								<Controller name={`widgets.${index}.type`} control={form.control} render={({ field }) => <Select value={field.value} onValueChange={(value) => { field.onChange(value); form.setValue(`widgets.${index}.metric_name`, null); }}>
									<SelectTrigger id={`widget-type-${index}`} className="w-full"><SelectValue /></SelectTrigger>
									<SelectContent>{widgetTypes.map((type) => <SelectItem key={type} value={type}>{t(`dashboards.widget.types.${type}`)}</SelectItem>)}</SelectContent>
								</Select>} />
							</Field>
							<Field>
								<FieldLabel htmlFor={`widget-title-${index}`}>{t("dashboards.widget.title")}</FieldLabel>
								<Input id={`widget-title-${index}`} aria-invalid={Boolean(form.formState.errors.widgets?.[index]?.title)} {...form.register(`widgets.${index}.title`)} />
								{form.formState.errors.widgets?.[index]?.title && <FieldError>{t("common.required")}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor={`widget-project-${index}`}>{t("dashboards.widget.project")}</FieldLabel>
								<Controller name={`widgets.${index}.project_slug`} control={form.control} render={({ field }) => <ProjectSelect id={`widget-project-${index}`} org={org} value={field.value ?? undefined} onValueChange={(slug) => { field.onChange(slug ?? null); form.setValue(`widgets.${index}.metric_name`, null); }} allowAll={preview[index]?.type !== "metric"} />} />
							</Field>
							{preview[index]?.type === "metric" && <MetricField org={org} period={period} project={preview[index]?.project_slug} index={index} control={form.control} />}
						</div>
						<p className="text-xs text-muted-foreground">{t("dashboards.preview")}</p>
						{preview[index] && <WidgetValue org={org} widget={preview[index]} period={period} />}
						<Button variant="ghost" size="sm" type="button" disabled={fields.length === 1} onClick={() => remove(index)}>{t("dashboards.widget.remove")}</Button>
					</div>)}
					<Button variant="outline" size="sm" type="button" onClick={() => append({ ...emptyWidget })}>{t("dashboards.widget.add")}</Button>
					<ErrorAlert error={save.error} />
				</form>
				<DialogFooter><Button type="submit" form="dashboard-editor" disabled={save.isPending}>{t("common.save")}</Button></DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function MetricField({ org, project, period, index, control }: {
	org: string; project?: string | null; period: StatsPeriod; index: number; control: Control<FormValues>;
}) {
	const { t } = useTranslation();
	const { data } = useQuery({ ...metricSummaryQuery(org, project ?? "", period), enabled: Boolean(project) });
	const names = [...new Set(data?.map((item) => item.name))];
	return <Field>
		<FieldLabel htmlFor={`widget-metric-${index}`}>{t("dashboards.widget.metric")}</FieldLabel>
		<Controller name={`widgets.${index}.metric_name`} control={control} render={({ field, fieldState }) => <>
			<OptionPicker id={`widget-metric-${index}`} label={t("metrics.select")} placeholder={t("metrics.select")} items={names.map((value) => ({ value, label: value }))} values={field.value ? [field.value] : []} onChange={([value]) => field.onChange(value ?? null)} disabled={!project} />
			<FieldError errors={[fieldState.error]} />
		</>} />
	</Field>;
}

function WidgetValue({ org, widget, period }: { org: string; widget: DashboardWidget; period: StatsPeriod }) {
	const { t } = useTranslation();
	const format = useFormatters();
	const project = widget.project_slug ?? undefined;
	const summary = useQuery({ ...dashboardSummaryQuery(org, period, project), enabled: widget.type !== "metric" });
	const metric = useQuery({ ...metricSummaryQuery(org, project ?? "", period), enabled: widget.type === "metric" && Boolean(project && widget.metric_name) });
	const label = widget.title.trim() || t(`dashboards.widget.types.${widget.type}`);
	const query = widget.type === "metric" ? metric : summary;
	if (query.error) return <ErrorAlert error={query.error} />;
	if (query.isFetching && !query.data) return <Skeleton className="h-23 rounded-xl" />;
	const data = summary.data;
	let value: string | undefined;
	if (widget.type === "metric") {
		const items = (metric.data ?? []).filter((item) => item.name === widget.metric_name);
		if (items.length === 1) value = [format.number(items[0].avg), items[0].unit].filter(Boolean).join(" ");
	} else if (data) {
		switch (widget.type) {
			case "issues": value = format.number(data.issues.unresolved); break;
			case "events": value = format.number(data.events); break;
			case "transactions": value = format.number(data.transactions.count); break;
			case "p50": value = format.duration(data.transactions.p50_ms); break;
			case "p95": value = format.duration(data.transactions.p95_ms); break;
			case "p99": value = format.duration(data.transactions.p99_ms); break;
			case "logs": value = format.number(data.logs); break;
			case "outcomes": value = format.number(data.outcomes.reduce((sum, item) => sum + item.count, 0)); break;
		}
	}
	return <StatCard label={label} value={value ?? "—"} hint={t(value ? widget.type === "issues" ? "overview.issueStatusScope" : `periods.${period}` : "dashboards.widget.noData")} />;
}
