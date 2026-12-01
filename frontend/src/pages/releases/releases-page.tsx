import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { z } from "zod";
import { releaseApi, releaseKeys, releasesQuery, type Release } from "@/entities/release";
import { projectsQuery } from "@/entities/project";
import { ProjectSelect } from "@/blocks/project-select";
import { OptionPicker } from "@/components/option-picker";
import { SearchField } from "@/components/search-field";
import { DataTable } from "@/components/data-table";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { RelativeTime } from "@/components/relative-time";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";

const schema = z.object({
	version: z.string().trim().min(1),
	ref: z.string().trim().optional(),
	projects: z.array(z.string()),
});
type FormValues = z.infer<typeof schema>;
type Row = Release & { id: string };

export function ReleasesPage() {
	const { org = "" } = useParams();
	const { t } = useTranslation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [open, setOpen] = useState(false);
	const list = useQuery(releasesQuery(org));
	const { data: projects = [] } = useQuery(projectsQuery(org));
	const [search, setSearch] = useState("");
	const [project, setProject] = useState<string>();
	const [status, setStatus] = useState<string[]>([]);
	const rows = (list.data ?? []).filter((item) =>
		item.version.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
		(!project || item.projects.some((item) => item.slug === project)) &&
		(!status.length || Boolean(item.dateReleased) === (status[0] === "released")));
	const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { version: "", ref: "", projects: [] } });

	const create = useMutation({
		mutationFn: (values: FormValues) => releaseApi.create(org, { version: values.version, ref: values.ref || null, projects: values.projects }),
		onSuccess: async (release) => {
			await queryClient.invalidateQueries({ queryKey: releaseKeys.list(org) });
			setOpen(false);
			form.reset();
			navigate(`/o/${org}/releases/${encodeURIComponent(release.version)}`);
		},
	});

	const columns: ColumnDef<Row, unknown>[] = [
		{
			accessorKey: "version",
			header: t("releases.columns.version"),
			cell: ({ row }) => (
				<Link className="font-mono text-sm hover:underline" to={`/o/${org}/releases/${encodeURIComponent(row.original.version)}`} onClick={(e) => e.stopPropagation()}>
					{row.original.version}
				</Link>
			),
		},
		{ accessorKey: "ref", header: t("releases.columns.ref"), cell: ({ row }) => row.original.ref ?? "—" },
		{
			accessorKey: "dateReleased",
			header: t("releases.columns.status"),
			cell: ({ row }) =>
				row.original.dateReleased ? <StatusBadge tone="success">{t("releases.released")}</StatusBadge> : <StatusBadge tone="warning">{t("releases.unreleased")}</StatusBadge>,
		},
		{ accessorKey: "dateCreated", header: t("releases.columns.created"), cell: ({ row }) => <RelativeTime value={row.original.dateCreated} /> },
		{
			id: "projects",
			header: t("releases.columns.projects"),
			cell: ({ row }) => row.original.projects.map((project) => project.name).join(", ") || "—",
		},
	];

	return (
		<div className="space-y-6">
			<PageHeader
				title={t("releases.title")}
				description={t("releases.description")}
				actions={
					<Dialog open={open} onOpenChange={setOpen}>
						<DialogTrigger asChild>
							<Button>{t("releases.create")}</Button>
						</DialogTrigger>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>{t("releases.create")}</DialogTitle>
								<DialogDescription>{t("releases.createDescription")}</DialogDescription>
							</DialogHeader>
							<form id="create-release" className="space-y-4" onSubmit={form.handleSubmit((values) => create.mutate(values))}>
								<FieldGroup>
									<Field>
										<FieldLabel htmlFor="release-version">{t("releases.columns.version")}</FieldLabel>
										<Input id="release-version" aria-invalid={Boolean(form.formState.errors.version)} placeholder="app@1.2.0" {...form.register("version")} />
										{form.formState.errors.version && <FieldError>{t("common.required")}</FieldError>}
									</Field>
									<Field>
										<FieldLabel htmlFor="release-ref">{t("releases.columns.ref")}</FieldLabel>
										<Input id="release-ref" {...form.register("ref")} />
									</Field>
								<Field>
										<FieldLabel htmlFor="release-projects">{t("releases.projects")}</FieldLabel>
										<Controller name="projects" control={form.control} render={({ field }) => <OptionPicker id="release-projects" label={t("projects.select")} placeholder={t("projects.select")} items={projects.map((item) => ({ value: item.slug, label: item.name }))} values={field.value} onChange={field.onChange} multiple />} />
									</Field>
								</FieldGroup>
								<ErrorAlert error={create.error} />
							</form>
							<DialogFooter>
								<Button type="submit" form="create-release" disabled={create.isPending}>
									{t("common.create")}
								</Button>
							</DialogFooter>
						</DialogContent>
					</Dialog>
				}
			/>
			<div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
				<SearchField className="max-w-sm" label={t("releases.search")} value={search} onChange={setSearch} />
				<ProjectSelect org={org} value={project} onValueChange={setProject} allowAll />
				<OptionPicker label={t("releases.filterStatus")} placeholder={t("releases.allStatuses")} items={["released", "unreleased"].map((value) => ({ value, label: t(`releases.${value}`) }))} values={status} onChange={setStatus} />
			</div>
			<DataTable
				columns={columns}
				data={rows.map((release) => ({ ...release, id: release.version }))}
				isLoading={list.isPending}
				error={list.error}
				onRetry={() => void list.refetch()}
				emptyMessage={t("releases.empty")}
				onRowClick={(row) => navigate(`/o/${org}/releases/${encodeURIComponent(row.version)}`)}
			/>
		</div>
	);
}
