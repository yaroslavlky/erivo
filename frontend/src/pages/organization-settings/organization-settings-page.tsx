import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { z } from "zod";
import { organizationApi, organizationKeys, organizationQuery } from "@/entities/organization";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/shared/ui/accordion";
import { asRecord } from "@/shared/lib/records";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";

const schema = z.object({ name: z.string().trim().min(1) });
type FormValues = z.infer<typeof schema>;

export function OrganizationSettingsPage() {
	const { org = "" } = useParams();
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const { data: organization, error } = useQuery(organizationQuery(org));
	const [settings, setSettings] = useState("{}");
	const [jsonError, setJsonError] = useState<string | null>(null);
	const [settingsDirty, setSettingsDirty] = useState(false);
	const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: "" } });

	useEffect(() => {
		if (organization && !form.formState.isDirty && !settingsDirty) {
			form.reset({ name: organization.name });
			setSettings(JSON.stringify(organization.settings, null, 2));
		}
	}, [organization, form, settingsDirty]);

	const save = useMutation({
		mutationFn: (values: FormValues) => {
			let parsed: Record<string, unknown>;
			try {
				const record = asRecord(JSON.parse(settings));
				if (!record) throw new Error();
				parsed = record;
				setJsonError(null);
			} catch {
				setJsonError(t("organization.settings.invalidJson"));
				throw new Error(t("organization.settings.invalidJson"));
			}
			return organizationApi.update(org, { name: values.name, settings: parsed });
		},
		onSuccess: async (value) => {
			queryClient.setQueryData(organizationKeys.detail(org), value);
			form.reset({ name: value.name });
			setSettings(JSON.stringify(value.settings, null, 2));
			setSettingsDirty(false);
			await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
			toast.success(t("common.updated"));
		},
	});

	return (
		<div className="space-y-6">
			<PageHeader title={t("organization.settings.title")} description={t("organization.settings.description")} />
			<ErrorAlert error={error} />
			<Card className="max-w-2xl">
				<CardHeader>
					<CardTitle>{t("organization.settings.general")}</CardTitle>
					<CardDescription>{organization?.slug}</CardDescription>
				</CardHeader>
				<CardContent>
					<form id="org-settings" className="space-y-4" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor="org-settings-name">{t("orgs.fields.name")}</FieldLabel>
								<Input id="org-settings-name" {...form.register("name")} />
								{form.formState.errors.name && <FieldError>{t("common.required")}</FieldError>}
							</Field>
							<Accordion type="single" collapsible className="rounded-lg border px-3"><AccordionItem value="advanced"><AccordionTrigger>{t("organization.settings.advanced")}</AccordionTrigger><AccordionContent><Field data-invalid={!!jsonError}>
								<FieldLabel htmlFor="org-settings-json">{t("organization.settings.json")}</FieldLabel>
								<Textarea
									id="org-settings-json"
									className="font-mono text-xs"
									rows={10}
									value={settings}
									onChange={(event) => { setSettings(event.target.value); setSettingsDirty(true); setJsonError(null); }}
								/>
								{jsonError && <FieldError>{jsonError}</FieldError>}
							</Field></AccordionContent></AccordionItem></Accordion>
						</FieldGroup>
						<ErrorAlert error={save.error} />
						<Button type="submit" disabled={!organization || (!form.formState.isDirty && !settingsDirty) || save.isPending}>
							{t("common.save")}
						</Button>
					</form>
				</CardContent>
			</Card>
		</div>
	);
}
