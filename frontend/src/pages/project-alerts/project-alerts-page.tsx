import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import {
	alertActionTypes,
	alertDeliveriesQuery,
	alertKeys,
	alertRuleApi,
	alertRuleKinds,
	alertRulesQuery,
	type AlertRule,
	type AlertRuleInput,
} from "@/entities/alert";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { RelativeTime } from "@/components/relative-time";
import { StatusBadge, type Tone } from "@/components/status-badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { SearchField } from "@/components/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Controller } from "react-hook-form";

const actionSchema = z.object({
	type: z.enum(alertActionTypes),
	channelId: z.string().optional(),
	configured: z.array(z.string()).optional(),
	url: z.string().optional(),
	secret: z.string().optional(),
	to: z.string().optional(),
	from: z.string().optional(),
	token: z.string().optional(),
	chat_id: z.string().optional(),
});

const schema = z.object({
	name: z.string().trim().min(1).max(100),
	kind: z.enum(alertRuleKinds),
	level: z.string(),
	environment: z.string(),
	metric: z.enum(["error_rate", "p50_ms", "p95_ms", "p99_ms", "transactions"]),
	actions: z.array(actionSchema).min(1).max(10),
	cooldown: z.number().int().min(1).max(86400),
	threshold: z.number().int().min(1),
	window_minutes: z.number().int().min(1).max(120),
	is_active: z.boolean(),
});

type FormValues = z.infer<typeof schema>;
type Row = AlertRule & { id: number };

const emptyAction: FormValues["actions"][number] = { type: "webhook", url: "", secret: "", to: "", from: "", token: "", chat_id: "" };
const emptyRule: FormValues = {
	name: "",
	kind: "new_issue",
	level: "",
	environment: "",
	metric: "error_rate",
	actions: [emptyAction],
	cooldown: 300,
	threshold: 1,
	window_minutes: 1,
	is_active: true,
};

const deliveryTone: Record<string, Tone> = { delivered: "success", sent: "success", failed: "danger", pending: "warning" };

function toInput(values: FormValues, existing: AlertRule | null): AlertRuleInput {
	const clean = (value: string | undefined) => value?.trim() || undefined;
	const filters = { ...existing?.filters };
	delete filters.level;
	delete filters.environment;
	delete filters.metric;
	if (values.kind === "metric") filters.metric = values.metric;
	if (values.level) filters.level = values.level;
	if (values.environment.trim()) filters.environment = values.environment.trim();
	return {
		name: values.name,
		kind: values.kind,
		filters,
		actions: values.actions.map((action) => ({
			id: action.channelId,
			type: action.type,
			...(["webhook", "slack"].includes(action.type) && { url: clean(action.url) }),
			...(action.type === "webhook" && { secret: clean(action.secret) }),
			...(action.type === "email" && { to: clean(action.to), from: clean(action.from) }),
			...(action.type === "telegram" && { token: clean(action.token), chat_id: clean(action.chat_id) }),
		})),
		cooldown: values.cooldown,
		threshold: values.threshold,
		window_minutes: values.window_minutes,
		is_active: values.is_active,
	};
}

function fromRule(rule: AlertRule): FormValues {
	return {
		name: rule.name,
		kind: rule.kind as FormValues["kind"],
		level: typeof rule.filters.level === "string" ? rule.filters.level : "",
		environment: typeof rule.filters.environment === "string" ? rule.filters.environment : "",
		metric: schema.shape.metric.safeParse(rule.filters.metric).data ?? "error_rate",
		actions: rule.actions.map((action) => {
			const item = action as Record<string, unknown>;
			return {
				type: (item.type ?? "webhook") as FormValues["actions"][number]["type"],
				channelId: typeof item.id === "string" ? item.id : undefined,
				configured: Array.isArray(item.configured) ? item.configured.filter((key) => typeof key === "string") : [],
				url: "",
				secret: "",
				to: typeof item.to === "string" ? item.to : "",
				from: typeof item.from === "string" ? item.from : "",
				token: "",
				chat_id: typeof item.chat_id === "string" ? item.chat_id : "",
			};
		}),
		cooldown: rule.cooldown,
		threshold: rule.threshold,
		window_minutes: rule.window_minutes,
		is_active: rule.is_active,
	};
}

export function ProjectAlertsPage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const [editing, setEditing] = useState<AlertRule | null>(null);
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const rules = useQuery(alertRulesQuery(org, project));
	const deliveries = useQuery(alertDeliveriesQuery(org, project));
	const invalidate = () => queryClient.invalidateQueries({ queryKey: alertKeys.rules(org, project) });

	const save = useMutation({
		mutationFn: (values: FormValues) => {
			const body = toInput(values, editing);
			return editing
				? alertRuleApi.update(org, project, editing.id, body)
				: alertRuleApi.create(org, project, body);
		},
		onSuccess: async () => {
			await invalidate();
			toast.success(t("common.updated"));
			setOpen(false);
		},
	});
	const remove = useMutation({
		mutationFn: (ruleId: number) => alertRuleApi.remove(org, project, ruleId),
		onSuccess: invalidate,
	});
	const test = useMutation({
		mutationFn: (ruleId: number) => alertRuleApi.test(org, project, ruleId),
		onSuccess: () => {
			toast.success(t("alerts.testSent"));
			void queryClient.invalidateQueries({ queryKey: alertKeys.deliveries(org, project) });
		},
	});

	const openDialog = (rule: AlertRule | null) => {
		save.reset();
		setEditing(rule);
		setOpen(true);
	};

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "name", header: t("alerts.columns.name") },
		{ accessorKey: "kind", header: t("alerts.columns.kind"), cell: ({ row }) => t(`alerts.kinds.${row.original.kind}`, { defaultValue: row.original.kind }) },
		{ id: "actions", header: t("alerts.columns.channels"), cell: ({ row }) => row.original.actions.map((action) => t(`alerts.channel.types.${String(action.type)}`, { defaultValue: String(action.type) })).join(", ") || "—" },
		{ accessorKey: "is_active", header: t("alerts.columns.status"), cell: ({ row }) => <StatusBadge tone={row.original.is_active ? "success" : "neutral"}>{row.original.is_active ? t("projects.active") : t("projects.inactive")}</StatusBadge> },
		{
			id: "manage",
			header: "",
			cell: ({ row }) => (
				<div className="flex justify-end gap-2">
					<Button variant="outline" size="sm" disabled={test.isPending} onClick={() => test.mutate(row.original.id)}>
						{t("alerts.test")}
					</Button>
					<Button variant="outline" size="sm" onClick={() => openDialog(row.original)}>
						{t("common.edit")}
					</Button>
					<ConfirmDialog
						trigger={<Button variant="destructive" size="sm">{t("common.delete")}</Button>}
						title={t("alerts.removeTitle", { name: row.original.name })}
						pending={remove.isPending}
						onConfirm={() => remove.mutateAsync(row.original.id)}
					/>
				</div>
			),
		},
	];

	const deliveryColumns: ColumnDef<NonNullable<typeof deliveries.data>[number] & { id: number }, unknown>[] = [
		{ accessorKey: "rule_name", header: t("alerts.columns.name"), cell: ({ row }) => row.original.rule_name ?? "—" },
		{ accessorKey: "status", header: t("alerts.columns.status"), cell: ({ row }) => <StatusBadge tone={deliveryTone[row.original.status] ?? "neutral"}>{row.original.status}</StatusBadge> },
		{ accessorKey: "attempts", header: t("alerts.deliveries.attempts") },
		{ accessorKey: "error", header: t("alerts.deliveries.error"), cell: ({ row }) => <span className="text-xs text-destructive">{row.original.error ?? "—"}</span> },
		{ accessorKey: "created_at", header: t("alerts.deliveries.time"), cell: ({ row }) => <RelativeTime value={row.original.created_at} /> },
	];

	return (
		<div className="space-y-6">
			<PageHeader
				title={t("alerts.title")}
				description={t("alerts.description")}
				actions={
					<Button onClick={() => openDialog(null)}>{t("alerts.create")}</Button>
				}
			/>
			<Tabs defaultValue="rules">
				<TabsList><TabsTrigger value="rules">{t("alerts.rules")}</TabsTrigger><TabsTrigger value="deliveries">{t("alerts.deliveries.title")}</TabsTrigger></TabsList>
				<TabsContent value="rules" className="space-y-3">
					<SearchField className="max-w-sm" label={t("alerts.searchRules")} value={search} onChange={setSearch} />
					<ErrorAlert error={test.error} />
					<DataTable columns={columns} data={(rules.data ?? []).filter((rule) => rule.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))} isLoading={rules.isPending} error={rules.error} onRetry={() => void rules.refetch()} emptyMessage={t("alerts.empty")} />
				</TabsContent>
				<TabsContent value="deliveries">
					<DataTable columns={deliveryColumns} data={deliveries.data ?? []} isLoading={deliveries.isPending} error={deliveries.error} onRetry={() => void deliveries.refetch()} emptyMessage={t("alerts.deliveries.empty")} />
				</TabsContent>
			</Tabs>
			<AlertRuleDialog
				key={editing?.id ?? "new"}
				open={open}
				onOpenChange={setOpen}
				rule={editing}
				pending={save.isPending}
				error={save.error}
				onSubmit={(values) => save.mutate(values)}
			/>
		</div>
	);
}

function AlertRuleDialog({
	open,
	onOpenChange,
	rule,
	pending,
	error,
	onSubmit,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	rule: AlertRule | null;
	pending: boolean;
	error: unknown;
	onSubmit: (values: FormValues) => void;
}) {
	const { t } = useTranslation();
	const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: rule ? fromRule(rule) : emptyRule });
	const actions = useFieldArray({ control: form.control, name: "actions" });

	const kind = form.watch("kind");
	const errors = form.formState.errors;
	const submit = form.handleSubmit((values) => {
		let valid = true;
		values.actions.forEach((action, index) => {
			const required = action.type === "email" ? ["to"] as const
				: action.type === "telegram" ? ["chat_id", "token"] as const : ["url"] as const;
			for (const key of required) {
				if (!action[key]?.trim() && !action.configured?.includes(key)) {
					form.setError(`actions.${index}.${key}`, { message: t("common.required") });
					valid = false;
				}
			}
		});
		if (valid) onSubmit(values);
	});

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>{rule ? t("alerts.edit") : t("alerts.create")}</DialogTitle>
					<DialogDescription>{t("alerts.formDescription")}</DialogDescription>
				</DialogHeader>
				<form id="alert-rule" className="space-y-4" onSubmit={submit}>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="alert-name">{t("alerts.columns.name")}</FieldLabel>
							<Input id="alert-name" aria-invalid={Boolean(errors.name)} {...form.register("name")} />
							{errors.name && <FieldError>{t("common.required")}</FieldError>}
						</Field>
						<Field>
							<FieldLabel htmlFor="alert-kind">{t("alerts.columns.kind")}</FieldLabel>
							<Controller
								control={form.control}
								name="kind"
								render={({ field }) => (
									<Select value={field.value} onValueChange={field.onChange}>
										<SelectTrigger id="alert-kind" className="w-full">
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{alertRuleKinds.map((kind) => (
												<SelectItem key={kind} value={kind}>
													{t(`alerts.kinds.${kind}`)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								)}
							/>
						</Field>
						<div className="grid gap-3 sm:grid-cols-3">
							<Field>
								<FieldLabel htmlFor="alert-cooldown">{t("alerts.cooldown")}</FieldLabel>
								<Input id="alert-cooldown" type="number" min={1} max={86400} {...form.register("cooldown", { valueAsNumber: true })} />
							</Field>
							{(kind === "event_frequency" || kind === "metric") && <>
							<Field>
								<FieldLabel htmlFor="alert-threshold">{t("alerts.threshold")}</FieldLabel>
								<Input id="alert-threshold" type="number" min={1} {...form.register("threshold", { valueAsNumber: true })} />
							</Field>
							<Field>
								<FieldLabel htmlFor="alert-window">{t("alerts.window")}</FieldLabel>
								<Input id="alert-window" type="number" min={1} max={120} {...form.register("window_minutes", { valueAsNumber: true })} />
							</Field>
							</>}
						</div>
						<div className="grid gap-3 sm:grid-cols-2">
							{kind === "metric" ? <Field>
								<FieldLabel htmlFor="alert-metric">{t("alerts.metric")}</FieldLabel>
								<Controller name="metric" control={form.control} render={({ field }) => <Select value={field.value} onValueChange={field.onChange}>
									<SelectTrigger id="alert-metric" className="w-full"><SelectValue /></SelectTrigger>
									<SelectContent>{schema.shape.metric.options.map((type) => <SelectItem key={type} value={type}>{t(`alerts.metrics.${type}`)}</SelectItem>)}</SelectContent>
								</Select>} />
							</Field> : <>
								<Field>
									<FieldLabel htmlFor="alert-level">{t("issues.columns.level")}</FieldLabel>
									<Controller name="level" control={form.control} render={({ field }) => <Select value={field.value || "all"} onValueChange={(value) => field.onChange(value === "all" ? "" : value)}>
										<SelectTrigger id="alert-level" className="w-full"><SelectValue /></SelectTrigger>
										<SelectContent><SelectItem value="all">{t("logs.allLevels")}</SelectItem>{["fatal", "error", "warning", "info", "debug"].map((level) => <SelectItem key={level} value={level}>{level}</SelectItem>)}</SelectContent>
									</Select>} />
								</Field>
								<Field>
									<FieldLabel htmlFor="alert-environment">{t("issues.environment")}</FieldLabel>
									<Input id="alert-environment" {...form.register("environment")} />
								</Field>
							</>}
						</div>
						<Field orientation="horizontal">
							<Controller name="is_active" control={form.control} render={({ field }) => <Switch id="alert-active" checked={field.value} onCheckedChange={field.onChange} />} />
							<FieldLabel htmlFor="alert-active">{t("projects.active")}</FieldLabel>
						</Field>
					</FieldGroup>

					<div className="space-y-3">
						<p className="text-sm font-medium">{t("alerts.channels")}</p>
						{actions.fields.map((item, index) => {
							const action = form.watch(`actions.${index}`);
							const fields = action.type === "email" ? ["to", "from"] as const
								: action.type === "telegram" ? ["chat_id", "token"] as const
									: action.type === "slack" ? ["url"] as const : ["url", "secret"] as const;
							return (
							<div key={item.id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
								<Field>
									<FieldLabel htmlFor={`alert-channel-${index}`}>{t("alerts.channel.type")}</FieldLabel>
									<Controller
										control={form.control}
										name={`actions.${index}.type`}
										render={({ field }) => (
											<Select value={field.value} disabled={Boolean(action.channelId)} onValueChange={field.onChange}>
												<SelectTrigger id={`alert-channel-${index}`} className="w-full">
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{alertActionTypes.map((type) => (
														<SelectItem key={type} value={type}>
															{t(`alerts.channel.types.${type}`)}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								{fields.map((key) => (
									<Field key={key}>
										<FieldLabel htmlFor={`alert-${index}-${key}`}>{t(`alerts.channel.${key === "chat_id" ? "chatId" : key}`)}</FieldLabel>
										<Input id={`alert-${index}-${key}`} type={key === "token" || key === "secret" ? "password" : "text"} autoComplete="off" placeholder={action.configured?.includes(key) ? t("alerts.channel.configured") : undefined} aria-invalid={Boolean(errors.actions?.[index]?.[key])} {...form.register(`actions.${index}.${key}`)} />
										{action.configured?.includes(key) && <FieldDescription>{t("alerts.channel.replaceHint")}</FieldDescription>}
										<FieldError errors={[errors.actions?.[index]?.[key]]} />
									</Field>
								))}
								<div className="sm:col-span-2 flex justify-end">
									<Button type="button" variant="ghost" size="sm" disabled={actions.fields.length === 1} onClick={() => actions.remove(index)}>
										{t("alerts.channel.remove")}
									</Button>
								</div>
							</div>
							);
						})}
						<Button type="button" variant="outline" size="sm" disabled={actions.fields.length >= 10} onClick={() => actions.append(emptyAction)}>
							{t("alerts.channel.add")}
						</Button>
					</div>
					<ErrorAlert error={error} />
					{Object.keys(errors).length > 0 && <p className="text-xs text-destructive" role="alert">{t("common.checkFields")}</p>}
				</form>
				<DialogFooter>
					<Button type="submit" form="alert-rule" disabled={pending}>
						{t("common.save")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
