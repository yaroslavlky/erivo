import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { LetterIcon } from "@solar-icons/react/linear/letter";
import { organizationApi, organizationKeys } from "@/entities/organization";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { ApiError } from "@/shared/api/unwrap";
import { Button } from "@/shared/ui/button";

export function InvitePage() {
	const { t } = useTranslation();
	const [params] = useSearchParams();
	const token = params.get("token");
	const client = useQueryClient();
	const accept = useMutation({
		mutationFn: (invitation: string) => organizationApi.acceptInvitation(invitation),
		onSuccess: () => client.invalidateQueries({ queryKey: organizationKeys.all }),
	});
	const accepted = accept.isSuccess && accept.variables === token;
	const failure = accept.variables === token ? accept.error : null;
	return (
		<main className="grid min-h-svh place-items-center p-4">
			<div className="w-full max-w-lg space-y-3">
				<EmptyState
					icon={<LetterIcon />}
					title={t(!token ? "invite.missingToken" : accepted ? "invite.accepted" : "invite.title")}
					description={t(accepted ? "invite.acceptedDescription" : "invite.description")}
					action={token && !accepted ? (
						<Button onClick={() => accept.mutate(token)} disabled={accept.isPending}>
							{t(accept.isPending ? "common.loading" : "invite.accept")}
						</Button>
					) : <Button asChild><Link to="/">{t("orgs.title")}</Link></Button>}
				/>
				<ErrorAlert error={failure} title={t(failure instanceof ApiError && failure.status === 404 ? "invite.invalid" : "invite.failed")} />
			</div>
		</main>
	);
}
