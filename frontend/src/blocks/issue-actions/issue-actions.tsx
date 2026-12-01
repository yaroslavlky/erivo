import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { issueApi, issueKeys, issueStatuses, type IssueStatus } from "@/entities/issue";
import { membersQuery } from "@/entities/organization";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/shared/ui/combobox";
import { ErrorAlert } from "@/components/error-alert";
import { Button } from "@/shared/ui/button";


export function useInvalidateIssues(org: string) {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: ["issues", org] });
}

export function IssueStatusButtons({
	org,
	issueId,
	status,
}: {
	org: string;
	issueId: string;
	status: IssueStatus;
}) {
	const { t } = useTranslation();
	const invalidate = useInvalidateIssues(org);
	const mutation = useMutation({
		mutationFn: (next: IssueStatus) => issueApi.update(org, issueId, { status: next }),
		onSuccess: invalidate,
	});

	return (
		<div className="flex flex-wrap items-center gap-2">
			{issueStatuses.map((next) => (
				<Button
					key={next}
					size="sm"
					variant={status === next ? "default" : "outline"}
					disabled={mutation.isPending}
					onClick={() => mutation.mutate(next)}
				>
					{t(`issues.status.${next}`)}
				</Button>
			))}
			<ErrorAlert error={mutation.error} />
		</div>
	);
}

export function IssueAssigneeSelect({
	org,
	issueId,
	assignedTo,
}: {
	org: string;
	issueId: string;
	assignedTo: string | null | undefined;
}) {
	const { t } = useTranslation();
	const { data: members = [], error } = useQuery(membersQuery(org));
	const invalidate = useInvalidateIssues(org);
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (value: string) =>
			issueApi.update(org, issueId, { assignedTo: value === "none" ? null : value }),
		onSuccess: async () => {
			await invalidate();
			await queryClient.invalidateQueries({ queryKey: issueKeys.detail(org, issueId) });
		},
	});

	const current = assignedTo ? `user:${assignedTo.replace(/^user:/, "")}` : "none";
	const items = [
		{ value: "none", label: t("issues.unassigned") },
		...members.map((member) => ({ value: `user:${member.id}`, label: member.email })),
	];
	const value = items.find((item) => item.value === current) ?? { value: current, label: assignedTo ?? t("issues.unassigned") };

	return (
		<div className="flex min-w-0 items-center gap-2">
			<Combobox items={items} value={value} itemToStringLabel={(item) => item.label} isItemEqualToValue={(item, value) => item.value === value.value}
				onValueChange={(item) => { if (item) mutation.mutate(item.value); }} disabled={mutation.isPending}
			>
				<ComboboxInput aria-label={t("issues.columns.assignee")} placeholder={t("issues.columns.assignee")} className="w-56 max-w-full" />
				<ComboboxContent>
					<ComboboxEmpty>{t("common.noResults")}</ComboboxEmpty>
					<ComboboxList>{(item: { value: string; label: string }) => <ComboboxItem key={item.value} value={item}>{item.label}</ComboboxItem>}</ComboboxList>
				</ComboboxContent>
			</Combobox>
			<ErrorAlert error={mutation.error ?? error} />
		</div>
	);
}
