import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useNavigate, useParams } from "react-router";
import { z } from "zod";
import { projectApi, projectKeys, projectQuery } from "@/entities/project";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { Label } from "@/shared/ui/label";

const schema = z.object({
	name: z.string().trim().min(1),
	platform: z.string().trim(),
	retention_days: z.number().int().min(1).max(3650).nullable(),
	is_active: z.boolean(),
});
type FormValues = z.infer<typeof schema>;

export function ProjectSettingsPage() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { data } = useQuery(projectQuery(org, project));
	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: { name: "", platform: "", retention_days: null, is_active: true },
	});

	useEffect(() => {
		if (data && !form.formState.isDirty) {
			form.reset({
				name: data.name,
				platform: data.platform ?? "",
				retention_days: data.retention_days,
				is_active: data.is_active,
			});
		}
	}, [data, form]);

	const save = useMutation({
		mutationFn: (values: FormValues) =>
			projectApi.update(org, project, {
				name: values.name,
				platform: values.platform || null,
				retention_days: values.retention_days,
				is_active: values.is_active,
			}),
		onSuccess: async (projectData) => {
			form.reset({ name: projectData.name, platform: projectData.platform ?? "", retention_days: projectData.retention_days, is_active: projectData.is_active });
			await queryClient.invalidateQueries({ queryKey: projectKeys.list(org) });
			await queryClient.invalidateQueries({ queryKey: projectKeys.detail(org, project) });
			toast.success(t("common.updated"));
		},
	});
	const remove = useMutation({
		mutationFn: () => projectApi.remove(org, project),
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: projectKeys.list(org) });
			navigate(`/o/${org}/projects`);
		},
	});

	return (
		<div className="space-y-6">
			<PageHeader title={t("projects.settings.title")} description={t("projects.settings.description")} />
			<Card className="max-w-2xl">
				<CardHeader>
					<CardTitle>{t("projects.settings.general")}</CardTitle>
					<CardDescription>{data?.slug}</CardDescription>
				</CardHeader>
				<CardContent>
					<form id="project-settings" className="space-y-4" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor="project-settings-name">{t("projects.columns.name")}</FieldLabel>
								<Input id="project-settings-name" {...form.register("name")} />
							{form.formState.errors.name && <FieldError>{t("common.invalidValue")}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor="project-settings-platform">{t("projects.columns.platform")}</FieldLabel>
								<Input id="project-settings-platform" {...form.register("platform")} />
							{form.formState.errors.platform && <FieldError>{t("common.invalidValue")}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor="project-settings-retention">{t("projects.settings.retention")}</FieldLabel>
								<Input id="project-settings-retention" type="number" {...form.register("retention_days", { setValueAs: (value: string) => (value === "" ? null : Number(value)) })} />
							{form.formState.errors.retention_days && <FieldError>{t("common.invalidValue")}</FieldError>}
							<FieldDescription>{t("projects.settings.retentionHint")}</FieldDescription>
							</Field>
							<Field orientation="horizontal">
								<Controller
									control={form.control}
									name="is_active"
									render={({ field }) => <Switch id="project-active" checked={field.value} onCheckedChange={field.onChange} />}
								/>
								<Label htmlFor="project-active">{t("projects.settings.active")}</Label>
							</Field>
						</FieldGroup>
						<ErrorAlert error={save.error ?? remove.error} />
						<Button type="submit" disabled={!data || !form.formState.isDirty || save.isPending}>{t("common.save")}</Button>
					</form>
				</CardContent>
			</Card>
			<Card className="max-w-2xl border-destructive/40">
				<CardHeader>
					<CardTitle>{t("projects.settings.danger")}</CardTitle>
					<CardDescription>{t("projects.settings.deleteDescription")}</CardDescription>
				</CardHeader>
				<CardContent>
					<ConfirmDialog
						trigger={<Button variant="destructive">{t("projects.settings.delete")}</Button>}
						title={t("projects.settings.deleteTitle", { name: data?.name ?? project })}
						description={t("projects.settings.deleteDescription")}
						pending={remove.isPending}
						onConfirm={() => remove.mutateAsync()}
					/>
				</CardContent>
			</Card>
		</div>
	);
}
