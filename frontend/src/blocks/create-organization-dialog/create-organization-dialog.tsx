import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { z } from "zod";
import { organizationApi, organizationKeys } from "@/entities/organization";
import { ErrorAlert } from "@/components/error-alert";
import { Button } from "@/shared/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/shared/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";

const schema = z.object({
	name: z.string().trim().min(1),
	slug: z
		.string()
		.trim()
		.min(2)
		.regex(/^[a-z0-9][a-z0-9-]*$/),
});

type FormValues = z.infer<typeof schema>;

export function CreateOrganizationDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: { name: "", slug: "" },
	});

	const mutation = useMutation({
		mutationFn: organizationApi.create,
		onSuccess: async (organization) => {
			await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
			onOpenChange(false);
			form.reset();
			navigate(`/o/${organization.slug}/overview`);
		},
	});

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("orgs.create")}</DialogTitle>
					<DialogDescription>{t("orgs.createDescription")}</DialogDescription>
				</DialogHeader>
				<form
					id="create-organization"
					className="space-y-4"
					onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
				>
					<FieldGroup>
						<Field data-invalid={!!form.formState.errors.name}>
							<FieldLabel htmlFor="org-name">{t("orgs.fields.name")}</FieldLabel>
							<Input id="org-name" aria-invalid={!!form.formState.errors.name} {...form.register("name")} />
							<FieldError errors={[form.formState.errors.name]} />
						</Field>
						<Field data-invalid={!!form.formState.errors.slug}>
							<FieldLabel htmlFor="org-slug">{t("orgs.fields.slug")}</FieldLabel>
							<Input id="org-slug" aria-invalid={!!form.formState.errors.slug} {...form.register("slug")} />
							<FieldError errors={[form.formState.errors.slug]} />
						</Field>
					</FieldGroup>
					<ErrorAlert error={mutation.error} />
				</form>
				<DialogFooter>
					<Button type="submit" form="create-organization" disabled={mutation.isPending}>
						{t("common.create")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
