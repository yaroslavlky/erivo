import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { projectKeys } from "@/entities/project";
import { apiClient } from "@/shared/api/client";
import type { components } from "@/shared/api/schema";
import { unwrap } from "@/shared/api/unwrap";
import { Button } from "@/shared/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { isAutoFixHistory } from "./autofix-queries";

const pending = "erivo.github.oauth";
type Path = { org: string; project: string };

export function GitHubConnection({ path, settings, url, dirty }: {
	path: Path;
	settings: components["schemas"]["AutoFixSettingsOut"];
	url: string;
	dirty: boolean;
}) {
	const { t } = useTranslation();
	const client = useQueryClient();
	const [repository, setRepository] = useState(url.replace(/^https:\/\/github\.com\//i, "").replace(/\/$/, ""));
	const connect = useMutation({
		mutationFn: () => unwrap(apiClient.POST("/api/0/projects/{org}/{project}/autofix/github/authorize/", {
			params: { path }, body: { repository: repository.trim() },
		})),
		onSuccess: ({ url }) => {
			const state = new URL(url).searchParams.get("state");
			sessionStorage.setItem(pending, JSON.stringify({ path, state }));
			window.location.assign(url);
		},
	});
	const disconnect = useMutation({
		mutationFn: () => unwrap(apiClient.DELETE("/api/0/projects/{org}/{project}/autofix/github/", { params: { path } })),
		onSuccess: async () => {
			await client.invalidateQueries({ queryKey: projectKeys.detail(path.org, path.project) });
			await client.invalidateQueries({ predicate: isAutoFixHistory });
		},
	});
	return <Field className="border-t pt-5">
		<FieldLabel htmlFor="github-repository">GitHub</FieldLabel>
		{settings.github_connected || settings.github_bound ? (
			<div className="flex flex-wrap items-center justify-between gap-2">
				<span className="text-sm break-all">{url}</span>
				{settings.github_connected && <ConfirmDialog
					trigger={<Button type="button" variant="outline" disabled={dirty}>{t("agentSetup.disconnect")}</Button>}
					title={t("agentSetup.disconnect")} description={t("autofix.revokes")}
					confirmLabel={t("agentSetup.disconnect")} pending={disconnect.isPending}
					onConfirm={() => disconnect.mutateAsync()}
				/>}
			</div>
		) : settings.github_connectable ? <>
			<div className="flex flex-wrap items-center gap-2">
				<Input id="github-repository" className="min-w-40 flex-1" value={repository} placeholder="owner/repository"
					onChange={event => setRepository(event.target.value.replace(/^https:\/\/github\.com\//i, "").replace(/\/$/, ""))} />
				<Button type="button" variant="outline" disabled={dirty || connect.isPending || !repository.trim()}
					onClick={() => connect.mutate()}>{t("agentSetup.connect")}</Button>
			</div>
			<FieldDescription>
				{settings.github_install_url && <a className="underline" target="_blank" rel="noopener noreferrer"
					href={settings.github_install_url}>{t("agentSetup.install")}</a>} {t("agentSetup.repo")}
			</FieldDescription>
			{connect.isError && <p role="alert" className="text-sm text-destructive">{t("agentSetup.githubError")}</p>}
		</> : <FieldDescription>{t("autofix.bindingRequired")}</FieldDescription>}
		{dirty && settings.github_connectable && <FieldDescription>{t("agentSetup.saveFirst")}</FieldDescription>}
	</Field>;
}

export function GitHubCallback() {
	const { t } = useTranslation();
	const started = useRef(false);
	const [back, setBack] = useState("");
	useEffect(() => {
		if (started.current) return;
		started.current = true;
		const params = new URLSearchParams(location.search);
		history.replaceState(history.state, "", location.pathname);
		const code = params.get("code");
		const state = params.get("state");
		const saved = sessionStorage.getItem(pending);
		sessionStorage.removeItem(pending);
		const request = saved && JSON.parse(saved);
		if (!request?.path) {
			setBack("/");
			return;
		}
		const path: Path = request.path;
		const target = `/o/${encodeURIComponent(path.org)}/p/${encodeURIComponent(path.project)}/settings#ai-agent`;
		if (!code || !state || request.state !== state) {
			setBack(target);
			return;
		}
		void unwrap(apiClient.POST("/api/0/projects/{org}/{project}/autofix/github/connect/", {
			params: { path }, body: { code, state },
		})).then(() => location.replace(target), () => setBack(target));
	}, []);
	return <main className="mx-auto mt-24 max-w-md space-y-4 p-4">
		<h1 className="text-lg font-medium">GitHub</h1>
		{back ? <>
			<p role="alert">{t("agentSetup.githubError")}</p>
			<Button asChild><Link to={back}>{t("common.cancel")}</Link></Button>
		</> : <p role="status">{t("common.loading")}</p>}
	</main>;
}
