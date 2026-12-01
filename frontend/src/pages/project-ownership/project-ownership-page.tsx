import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { z } from "zod";
import { membersQuery } from "@/entities/organization";
import { ownershipMatchers, ownershipQuery, projectApi, projectKeys, type Ownership } from "@/entities/project";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { OptionPicker } from "@/components/option-picker";
import { DataTable } from "@/components/data-table";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

const schema = z.object({
	matcher: z.enum(ownershipMatchers),
	pattern: z.string().trim().min(1),
	assignee_user_id: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;
type Row = Ownership & { id: number };

export function ProjectOwnershipPage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const [open, setOpen] = useState(false);
	const rules = useQuery(ownershipQuery(org, project));
	const members = useQuery(membersQuery(org));
	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: { matcher: "path", pattern: "", assignee_user_id: "" },
	});
	const invalidate = () => queryClient.invalidateQueries({ queryKey: projectKeys.ownership(org, project) });

	const create = useMutation({
		mutationFn: (values: FormValues) =>
			projectApi.createOwnership(org, project, {
				matcher: values.matcher,
				pattern: values.pattern,
				assignee_user_id: Number(values.assignee_user_id),
				is_active: true,
			}),
		onSuccess: async () => {
			await invalidate();
			setOpen(false);
			form.reset();
		},
	});
	const remove = useMutation({
		mutationFn: (ruleId: number) => projectApi.removeOwnership(org, project, ruleId),
		onSuccess: invalidate,
	});

	const memberEmail = (id: number) => members.data?.find((member) => member.id === id)?.email ?? `#${id}`;

	const columns: ColumnDef<Row, unknown>[] = [
		{ accessorKey: "matcher", header: t("projects.ownership.matcher"), cell: ({ row }) => t(`projects.ownership.matchers.${row.original.matcher}`, { defaultValue: row.original.matcher }) },
		{ accessorKey: "pattern", header: t("projects.ownership.pattern"), cell: ({ row }) => <span className="font-mono text-xs">{row.original.pattern}</span> },
		{ accessorKey: "assignee_user_id", header: t("projects.ownership.assignee"), cell: ({ row }) => memberEmail(row.original.assignee_user_id) },
		{
			accessorKey: "is_active",
			header: t("projects.ownership.status"),
			cell: ({ row }) => (row.original.is_active ? <StatusBadge tone="success">{t("projects.active")}</StatusBadge> : <StatusBadge>{t("projects.inactive")}</StatusBadge>),
		},
		{
			id: "actions",
			header: "",
			cell: ({ row }) => (
				<ConfirmDialog
					trigger={<Button variant="destructive" size="sm">{t("common.delete")}</Button>}
					title={t("projects.ownership.removeTitle")}
					pending={remove.isPending}
					onConfirm={() => remove.mutateAsync(row.original.id)}
				/>
			),
		},
	];

	return (
		<div className="space-y-6">
			<PageHeader
				title={t("projects.ownership.title")}
				description={t("projects.ownership.description")}
				actions={
					<Dialog open={open} onOpenChange={setOpen}>
						<DialogTrigger asChild>
							<Button>{t("projects.ownership.create")}</Button>
						</DialogTrigger>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>{t("projects.ownership.create")}</DialogTitle>
								<DialogDescription>{t("projects.ownership.createDescription")}</DialogDescription>
							</DialogHeader>
							<form id="create-ownership" className="space-y-4" onSubmit={form.handleSubmit((values) => {
									if (!values.assignee_user_id) {
										form.setError("assignee_user_id", { message: t("projects.ownership.pickMember") });
										return;
									}
									create.mutate(values);
								})}>
								<FieldGroup>
									<Field>
										<FieldLabel>{t("projects.ownership.matcher")}</FieldLabel>
										<Controller
											control={form.control}
											name="matcher"
											render={({ field }) => (
												<Select value={field.value} onValueChange={field.onChange}>
													<SelectTrigger className="w-full">
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														{ownershipMatchers.map((matcher) => (
															<SelectItem key={matcher} value={matcher}>
																{t(`projects.ownership.matchers.${matcher}`)}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											)}
										/>
									</Field>
									<Field>
										<FieldLabel htmlFor="ownership-pattern">{t("projects.ownership.pattern")}</FieldLabel>
										<Input id="ownership-pattern" placeholder="src/checkout/*" {...form.register("pattern")} />
										<FieldDescription>{t("projects.ownership.matcherHint")}</FieldDescription>
										{form.formState.errors.pattern && <FieldError>{t("common.invalidValue")}</FieldError>}
									</Field>
									<Field>
										<FieldLabel>{t("projects.ownership.assignee")}</FieldLabel>
										<Controller
											control={form.control}
											name="assignee_user_id"
											render={({ field }) => (
												<OptionPicker label={t("projects.ownership.pickMember")} placeholder={t("projects.ownership.pickMember")} items={(members.data ?? []).map((member) => ({ value: String(member.id), label: member.email }))} values={field.value ? [field.value] : []} onChange={([id]) => field.onChange(id ?? "")} allowClear={false} />
											)}
										/>
									</Field>
								</FieldGroup>
								<FieldError errors={[form.formState.errors.assignee_user_id]} />
								<ErrorAlert error={create.error} />
							</form>
							<DialogFooter>
								<Button type="submit" form="create-ownership" disabled={create.isPending}>
									{t("common.create")}
								</Button>
							</DialogFooter>
						</DialogContent>
					</Dialog>
				}
			/>
			<ErrorAlert error={rules.error ?? remove.error} />
			<DataTable
				columns={columns}
				data={(rules.data ?? []).map((rule) => ({ ...rule, id: rule.id }))}
				isLoading={rules.isPending}
				emptyMessage={t("projects.ownership.empty")}
			/>
		</div>
	);
}
