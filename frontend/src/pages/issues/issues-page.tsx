import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import {
	issueApi,
	hourlyActivity,
	issueSorts,
	issueViewsQuery,
	issuesQuery,
	type Issue,
	type IssueListFilters,
	type IssueSort,
} from "@/entities/issue";
import { statsPeriods, type StatsPeriod } from "@/entities/dashboard";
import { membersQuery } from "@/entities/organization";
import { projectsQuery } from "@/entities/project";
import { releasesQuery } from "@/entities/release";
import { issueFilterValuesQuery } from "@/entities/issue";
import { meQuery } from "@/entities/session";
import { CursorPagination } from "@/components/cursor-pagination";
import { OptionPicker } from "@/components/option-picker";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { ApiError } from "@/shared/api/unwrap";
import { IssueSearch } from "./issue-search";
import { toast } from "sonner";
import { useInvalidateIssues } from "@/blocks/issue-actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { PeriodSelect } from "@/components/period-select";
import { Sparkline } from "@/components/overtrue/sparkline";
import { RelativeTime } from "@/components/relative-time";
import { StatusBadge, type Tone } from "@/components/status-badge";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { Label } from "@/shared/ui/label";

const levelTone: Record<string, Tone> = { fatal: "danger", error: "danger", warning: "warning", info: "info", debug: "neutral" };
const statusTone: Record<string, Tone> = { unresolved: "danger", resolved: "success", ignored: "neutral" };

const defaultQuery = "is:unresolved";
const presets = [
	{ query: defaultQuery, label: "issues.status.unresolved" },
	{ query: "assigned:me", label: "issues.assignedToMe" },
	{ query: "assigned:none", label: "issues.unassigned" },
	{ query: "", label: "issues.allStatuses" },
] as const;

type Row = Issue & { id: string };

export function IssuesPage() {
	const { org = "" } = useParams();
	return <IssueList key={org} org={org} />;
}

function IssueList({ org }: { org: string }) {
	const { t } = useTranslation();
	const format = useFormatters();
	const navigate = useNavigate();
	const location = useLocation();
	const queryClient = useQueryClient();
	const invalidate = useInvalidateIssues(org);
	const { params, apply, cursorHref } = useUrlFilters();
	const query = params.get("query") ?? defaultQuery;
	const projects = params.getAll("project");
	const environments = params.getAll("environment");
	const requestedPeriod = params.get("period") as StatsPeriod | "all" | null;
	const period = requestedPeriod === "all" || (requestedPeriod && statsPeriods.includes(requestedPeriod)) ? requestedPeriod : "24h";
	const requestedSort = params.get("sort") as IssueSort | null;
	const sort = requestedSort && issueSorts.includes(requestedSort) ? requestedSort : "date";
	const viewId = params.get("view");
	const cursor = params.get("cursor") ?? undefined;

	const filters: IssueListFilters = { query, projects: projects.length ? projects : undefined, environments: environments.length ? environments : undefined, statsPeriod: period === "all" ? undefined : period, sort };
	const selectionKey = params.toString();
	const [selection, setSelection] = useState({ key: "", ids: [] as string[] });
	const [mergeTarget, setMergeTarget] = useState("");
	const [viewOpen, setViewOpen] = useState(false);

	const list = useQuery(issuesQuery(org, filters, cursor));
	const { data, isPending, error } = list;
	const { data: views = [] } = useQuery(issueViewsQuery(org));
	const { data: allProjects = [] } = useQuery(projectsQuery(org));
	const { data: allEnvironments = [] } = useQuery(issueFilterValuesQuery(org, projects, "environment"));
	const { data: tags = [] } = useQuery(issueFilterValuesQuery(org, projects));
	const { data: members = [] } = useQuery(membersQuery(org));
	const { data: releases = [] } = useQuery(releasesQuery(org));
	const { data: user } = useQuery(meQuery());

	const selected = selection.key === selectionKey
		? selection.ids.filter((id) => data?.items.some((item) => item.id === id))
		: [];
	const setSelected = (ids: string[]) => setSelection({ key: selectionKey, ids });
	const activeView = views.find((view) => String(view.id) === viewId);
	const invalid = error instanceof ApiError && error.code === "invalid_query" ? error.message : undefined;
	const selectedRows = (data?.items ?? []).filter((item) => selected.includes(item.id));
	const canMerge = selectedRows.length > 1 && selectedRows.every((item) => item.project.id === selectedRows[0].project.id);
	const target = selected.includes(mergeTarget) ? mergeTarget : selected[0];
	const backTo = location.pathname + location.search;

	const bulk = useMutation({
		mutationFn: (status: "resolved" | "unresolved" | "ignored") =>
			issueApi.bulkUpdate(org, selected.map(Number), { status }),
		onSuccess: () => {
			setSelected([]);
			void invalidate();
			toast.success(t("common.updated"));
		},
	});
	const bulkRemove = useMutation({
		mutationFn: () => issueApi.bulkRemove(org, selected.map(Number)),
		onSuccess: () => {
			setSelected([]);
			void invalidate();
		},
	});
	const merge = useMutation({
		mutationFn: () => {
			return issueApi.merge(org, { target: Number(target), sources: selected.filter((id) => id !== target).map(Number) });
		},
		onSuccess: () => {
			setSelected([]);
			void invalidate();
		},
	});

	const rows: Row[] = (data?.items ?? []).map((issue) => ({ ...issue, id: issue.id }));
	const now = Date.now();
	const platforms = [...new Set([...allProjects.map((project) => project.platform), ...rows.map((row) => row.platform)])]
		.flatMap((value) => value ? [{ value, label: value }] : []);
	const issueStatus = (status: string) => (
		<StatusBadge tone={statusTone[status] ?? "neutral"}>
			{t(`issues.status.${status}`, { defaultValue: status })}
		</StatusBadge>
	);

	const columns: ColumnDef<Row, unknown>[] = [
		{
			accessorKey: "title",
			header: t("issues.columns.issue"),
			cell: ({ row }) => (
				<div className="min-w-0 space-y-0.5">
					<Link
						to={`/o/${org}/issues/${row.original.id}`}
						state={{ from: backTo }}
						title={row.original.title}
						className="line-clamp-2 whitespace-normal break-words font-medium hover:underline"
						onClick={(event) => event.stopPropagation()}
					>
						{row.original.title}
					</Link>
					<p className="truncate text-xs text-muted-foreground" title={row.original.project.name}>
						{row.original.shortId}{row.original.culprit && ` · ${row.original.culprit}`}
					</p>
					<div className="pt-1 sm:hidden">{issueStatus(row.original.status)}</div>
				</div>
			),
		},
		{
			accessorKey: "level",
			header: t("issues.columns.level"),
			cell: ({ row }) => <StatusBadge tone={levelTone[row.original.level] ?? "neutral"}>{row.original.level}</StatusBadge>,
		},
		{
			accessorKey: "status",
			header: t("issues.columns.status"),
			cell: ({ row }) => issueStatus(row.original.status),
		},
		{
			id: "activity",
			header: t("issues.activity24h"),
			cell: ({ row }) => {
				const hours = hourlyActivity(row.original.stats["24h"], now).map(({ value }) => value);
				const total = hours.reduce((sum, count) => sum + count, 0);
				const label = t("issues.activityTotal", { total: format.number(total) });
				return <div className="flex items-center gap-2" title={label}>
					{total > 0
						? <Sparkline data={hours} label={label} color="var(--chart-2)" className="h-6 w-20" endpoint={false} animate={false} />
						: <span className="w-20 text-muted-foreground/60" aria-label={label}>—</span>}
					<span aria-hidden="true" className="text-xs tabular-nums text-muted-foreground">{format.number(total)}</span>
				</div>;
			},
		},
		{ accessorKey: "count", header: t("issues.columns.events"), cell: ({ row }) => format.number(Number(row.original.count)) },
		{ accessorKey: "userCount", header: t("issues.columns.users"), cell: ({ row }) => format.number(row.original.userCount) },
		{ accessorKey: "lastSeen", header: t("issues.columns.lastSeen"), cell: ({ row }) => <RelativeTime value={row.original.lastSeen} /> },
		{
			id: "assignee",
			header: t("issues.columns.assignee"),
			cell: ({ row }) => members.find((member) => String(member.id) === row.original.assignedTo?.id)?.email ?? (row.original.assignedTo?.id || t("issues.unassigned")),
		},
	];

	const applyView = (id: string) => {
		const view = views.find((item) => String(item.id) === id);
		if (view) apply({ view: id, query: view.query, sort: view.sort, period: view.period, project: view.project_slugs?.length ? view.project_slugs : view.project_slug, environment: view.environments });
	};
	const deleteView = useMutation({
		mutationFn: (id: number) => issueApi.removeView(org, id),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["issues", org, "views"] });
			apply({ view: null });
		},
	});
	const reset = () => apply({ query: null, project: null, environment: null, period: null, sort: null, view: null });
	return (
		<div className="space-y-6">
			<PageHeader
				title={t("issues.title")}
				description={t("issues.description")}
				actions={
					<Button variant="outline" onClick={() => setViewOpen(true)}>
						{t("issues.views.save")}
					</Button>
				}
			/>
			<section className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
				<div className="flex flex-wrap items-center gap-2">
					<OptionPicker
						label={t("projects.select")}
						placeholder={t("projects.all")}
						items={allProjects.map((project) => ({ value: project.slug, label: project.name }))}
						values={projects}
						onChange={(project) => apply({ project, environment: null, view: null })}
						multiple
					/>
					<OptionPicker
						label={t("issues.environment")}
						placeholder={t("issues.allEnvironments")}
						items={allEnvironments.map((value) => ({ value, label: value }))}
						values={environments}
						onChange={(environment) => apply({ environment, view: null })}
						multiple
					/>
					<PeriodSelect value={period} options={[...statsPeriods, "all"] as const} onValueChange={(period) => apply({ period, view: null })} />
					<div className="ml-auto flex flex-wrap items-center gap-2">
						{views.length > 0 && <OptionPicker
							label={t("issues.views.title")}
							placeholder={t("issues.views.title")}
							items={views.map((view) => ({ value: String(view.id), label: `${view.name} · ${t(view.shared ? "dashboards.shared" : "dashboards.personal")}` }))}
							values={viewId ? [viewId] : []}
							onChange={([id]) => id ? applyView(id) : apply({ view: null })}
						/>}
						{activeView && activeView.user_id === user?.id && (
							<ConfirmDialog
								trigger={<Button variant="ghost" size="sm">{t("issues.views.delete")}</Button>}
								title={t("issues.views.delete")}
								pending={deleteView.isPending}
								onConfirm={() => deleteView.mutateAsync(activeView.id)}
							/>
						)}
					</div>
				</div>
				<IssueSearch
					org={org}
					projects={projects}
					query={query}
					onApply={(next) => apply({ query: next, view: null })}
					invalid={invalid}
					tags={tags}
					assignees={members.map((member) => ({ value: String(member.id), label: member.email }))}
					releases={releases.map((release) => ({ value: release.version, label: release.version }))}
					platforms={platforms}
				/>
				<div className="flex flex-wrap items-center gap-1">
					{presets.map((preset) => (
						<Button key={preset.query} type="button" variant={query === preset.query ? "secondary" : "ghost"} size="xs" aria-pressed={query === preset.query} onClick={() => apply({ query: preset.query, view: null })}>
							{t(preset.label)}
						</Button>
					))}
					<Button type="button" variant="ghost" size="xs" className="ml-auto" onClick={reset}>{t("common.resetFilters")}</Button>
				</div>
			</section>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="text-sm font-semibold">{t("issues.results")}</h2>
				<Select value={sort} onValueChange={(value) => apply({ sort: value, view: null })}>
					<SelectTrigger aria-label={t("common.sort")} className="w-auto"><SelectValue /></SelectTrigger>
					<SelectContent>
						{issueSorts.map((item) => <SelectItem key={item} value={item}>{t(`issues.sort.${item}`)}</SelectItem>)}
					</SelectContent>
				</Select>
			</div>

			{selected.length > 0 && (
				<div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-3">
					<span className="text-sm">{t("issues.selected", { count: selected.length })}</span>
					<Button size="sm" variant="outline" onClick={() => bulk.mutate("resolved")}>{t("issues.status.resolved")}</Button>
					<Button size="sm" variant="outline" onClick={() => bulk.mutate("ignored")}>{t("issues.status.ignored")}</Button>
					<Button size="sm" variant="outline" onClick={() => bulk.mutate("unresolved")}>{t("issues.status.unresolved")}</Button>
					{canMerge && (
						<>
							<OptionPicker label={t("issues.mergeTarget")} placeholder={t("issues.mergeTarget")} items={selectedRows.map((item) => ({value: item.id, label: item.shortId}))} values={target ? [target] : []} onChange={([id]) => setMergeTarget(id ?? "")} allowClear={false} />
							<ConfirmDialog
							trigger={<Button size="sm" variant="outline">{t("issues.merge")}</Button>}
							title={t("issues.mergeTitle")}
							description={t("issues.mergeDescription")}
							confirmLabel={t("issues.merge")}
							pending={merge.isPending}
							onConfirm={() => merge.mutateAsync()}
						/>
						</>
					)}
					<ConfirmDialog
						trigger={<Button size="sm" variant="destructive">{t("common.delete")}</Button>}
						title={t("issues.deleteTitle", { count: selected.length })}
						description={t("issues.deleteDescription")}
						pending={bulkRemove.isPending}
						onConfirm={() => bulkRemove.mutateAsync()}
					/>
				</div>
			)}
			<ErrorAlert error={bulk.error} />

			{!invalid && (
				<DataTable
					columns={columns}
					data={rows}
					isLoading={isPending}
					error={error}
					onRetry={() => void list.refetch()}
					mobileHiddenColumns={["level", "status", "activity", "count", "userCount", "lastSeen", "assignee"]}
					selectedIds={selected}
					onSelectedIdsChange={setSelected}
					onRowClick={(row) => navigate(`/o/${org}/issues/${row.id}`, { state: { from: backTo } })}
					emptyMessage={t("issues.empty")}
					emptyAction={<Button variant="outline" size="sm" onClick={() => apply({ query: "", project: null, environment: null, period: "all", view: null })}>{t("issues.clearSearch")}</Button>}
				/>
			)}
			<CursorPagination previous={data?.previous} next={data?.next} count={data?.items.length} href={cursorHref} />
			<SaveViewDialog
				open={viewOpen}
				onOpenChange={setViewOpen}
				org={org}
				query={query}
				sort={sort}
				period={period}
				projects={projects}
				environments={environments}
				onSaved={() => void queryClient.invalidateQueries({ queryKey: ["issues", org, "views"] })}
			/>
		</div>
	);
}

function SaveViewDialog({
	open,
	onOpenChange,
	org,
	query,
	sort,
	period,
	projects,
	environments,
	onSaved,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	org: string;
	query: string;
	sort: IssueSort;
	period: StatsPeriod | "all";
	projects: string[];
	environments: string[];
	onSaved: () => void;
}) {
	const { t } = useTranslation();
	const form = useForm<{ name: string; shared: boolean }>({ defaultValues: { name: "", shared: false } });
	const save = useMutation({
		mutationFn: (values: { name: string; shared: boolean }) =>
			issueApi.createView(org, {
				name: values.name,
				query,
				sort,
				period,
				project_slug: projects.length === 1 ? projects[0] : null,
				project_slugs: projects,
				environments,
				shared: values.shared,
			}),
		onSuccess: () => {
			onSaved();
			onOpenChange(false);
			form.reset();
		},
	});

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("issues.views.save")}</DialogTitle>
					<DialogDescription>{[query || t("issues.allStatuses"), projects.join(", "), environments.join(", "), t(`periods.${period}`)].filter(Boolean).join(" · ")}</DialogDescription>
				</DialogHeader>
				<form id="save-view" className="space-y-4" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="view-name">{t("issues.views.name")}</FieldLabel>
							<Input id="view-name" aria-invalid={Boolean(form.formState.errors.name)} {...form.register("name", { required: t("common.required"), maxLength: 100 })} />
								<FieldError errors={[form.formState.errors.name]} />
						</Field>
						<Field orientation="horizontal">
							<Switch id="view-shared" checked={form.watch("shared")} onCheckedChange={(checked) => form.setValue("shared", checked)} />
							<Label htmlFor="view-shared">{t("issues.views.shared")}</Label>
						</Field>
					</FieldGroup>
					<ErrorAlert error={save.error} />
				</form>
				<DialogFooter>
					<Button type="submit" form="save-view" disabled={save.isPending}>
						{t("common.save")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
