import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { projectKeys } from "@/entities/project";
import { apiClient } from "@/shared/api/client";
import type { components } from "@/shared/api/schema";
import { ApiError, unwrap } from "@/shared/api/unwrap";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { isAutoFixHistory } from "./autofix-queries";

const pending = "erivo.github.oauth";
type Path = { org: string; project: string };
type Connection = { path: Path; repository: string };
type Handoff = Connection & { stage: "register" | "install" | "connect"; state: string };

function redirect(request: Connection, stage: Handoff["stage"], url: string, manifest?: string) {
	const target = new URL(url);
	const state = target.searchParams.get("state");
	if (target.origin !== "https://github.com" || !state) throw new Error("Invalid GitHub redirect");
	sessionStorage.setItem(pending, JSON.stringify({ ...request, stage, state }));
	if (!manifest) return location.assign(url);

	// GitHub's manifest flow requires a top-level form POST.
	const form = document.createElement("form");
	form.method = "post";
	form.action = url;
	const field = document.createElement("input");
	field.type = "hidden";
	field.name = "manifest";
	field.value = manifest;
	form.append(field);
	document.body.append(form);
	form.submit();
	form.remove();
}

async function authorize({ path, repository }: Connection) {
	const { url } = await unwrap(apiClient.POST("/api/0/projects/{org}/{project}/autofix/github/authorize/", {
		params: { path }, body: { repository },
	}));
	redirect({ path, repository }, "connect", url);
}

export function GitHubConnection({ path, settings, url, dirty }: {
	path: Path;
	settings: components["schemas"]["AutoFixSettingsOut"];
	url: string;
	dirty: boolean;
}) {
	const { t } = useTranslation();
	const client = useQueryClient();
	const [repository, setRepository] = useState(url.replace(/^https:\/\/github\.com\//i, ""));
	const [organization, setOrganization] = useState(false);
	const setup = settings.github_setup_available;
	const connect = useMutation({
		mutationFn: async (install: boolean) => {
			const request = { path, repository: repository.trim().replace(/\/$/, "") };
			if (install && settings.github_install_url) {
				const target = new URL(settings.github_install_url);
				target.searchParams.set("state", crypto.randomUUID());
				return redirect(request, "install", target.href);
			}
			if (!setup) return authorize(request);
			const { url, manifest } = await unwrap(apiClient.POST("/api/0/projects/{org}/{project}/autofix/github/manifest/", {
				params: { path }, body: { repository: request.repository, organization, origin: location.origin },
			}));
			redirect(request, "register", url, manifest);
		},
	});
	const disconnect = useMutation({
		mutationFn: () => unwrap(apiClient.DELETE("/api/0/projects/{org}/{project}/autofix/github/", { params: { path } })),
		onSuccess: async () => {
			await client.invalidateQueries({ queryKey: projectKeys.detail(path.org, path.project) });
			await client.invalidateQueries({ predicate: isAutoFixHistory });
		},
	});
	const disabled = dirty || connect.isPending || !repository.trim();
	const disconnectButton = (settings.github_connected || settings.github_app_registered) && (
		<ConfirmDialog
			trigger={<Button type="button" variant="outline" disabled={dirty || connect.isPending}>{t("agentSetup.disconnect")}</Button>}
			title={t("agentSetup.disconnect")}
			description={t(settings.github_app_registered ? "agentSetup.forgetApp" : "autofix.revokes")}
			confirmLabel={t("agentSetup.disconnect")} pending={disconnect.isPending}
			onConfirm={() => disconnect.mutateAsync()}
		/>
	);
	return <Field className="border-t pt-5">
		<FieldLabel htmlFor="github-repository">GitHub</FieldLabel>
		{settings.github_connected || settings.github_bound ? (
			<div className="flex flex-wrap items-center justify-between gap-2">
				<span className="text-sm break-all">{url}</span>
				{disconnectButton}
			</div>
		) : settings.github_connectable || setup ? <>
			<div className="flex flex-wrap items-center gap-2">
				<Input id="github-repository" className="min-w-40 flex-1" value={repository} placeholder="owner/repository"
					onChange={event => setRepository(event.target.value.replace(/^https:\/\/github\.com\//i, ""))}
					onKeyDown={event => {
						if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
						event.preventDefault();
						if (!disabled) connect.mutate(false);
					}} />
				<Button type="button" variant="outline" disabled={disabled}
					onClick={() => connect.mutate(false)}>{t("agentSetup.connect")}</Button>
			</div>
			{setup && <FieldLabel>
				<Checkbox checked={organization} onCheckedChange={value => setOrganization(value === true)} />
				{t("agentSetup.organization")}
			</FieldLabel>}
			<FieldDescription>
				{t(setup ? "agentSetup.registerApp" : "agentSetup.repo")}
			</FieldDescription>
			{settings.github_install_url && <div className="flex flex-wrap items-center justify-between gap-2">
				{settings.github_app_registered ? (
					<Button type="button" variant="link" className="px-0" disabled={disabled}
						onClick={() => connect.mutate(true)}>{t("agentSetup.install")}</Button>
				) : (
					<a className="text-sm underline" target="_blank" rel="noopener noreferrer"
						href={settings.github_install_url}>{t("agentSetup.install")}</a>
				)}
				{disconnectButton}
			</div>}
			{connect.isError && <p role="alert" className="text-sm text-destructive">
				{t(connect.error instanceof ApiError && connect.error.code === "github_invalid_origin"
					? "agentSetup.githubOrigin" : "agentSetup.githubError")}
			</p>}
		</> : <>
			<FieldDescription>{t(settings.github_app_registered ? "agentSetup.githubError" : "autofix.bindingRequired")}</FieldDescription>
			{disconnectButton}
		</>}
		{dirty && (settings.github_connectable || setup) && <FieldDescription>{t("agentSetup.saveFirst")}</FieldDescription>}
	</Field>;
}

async function complete(request: Handoff, params: URLSearchParams, target: string) {
	const { path, repository, state } = request;
	if (!state || params.get("state") !== state) throw new Error("Invalid GitHub state");
	if (request.stage === "install" && params.has("installation_id")) return authorize(request);
	const code = params.get("code");
	if (!code) throw new Error("Missing GitHub code");
	if (request.stage === "register") {
		const { url } = await unwrap(apiClient.POST("/api/0/projects/{org}/{project}/autofix/github/register/", {
			params: { path }, body: { code, state },
		}));
		return redirect({ path, repository }, "install", url);
	}
	if (request.stage !== "connect") throw new Error("Unexpected GitHub callback");
	await unwrap(apiClient.POST("/api/0/projects/{org}/{project}/autofix/github/connect/", {
		params: { path }, body: { code, state },
	}));
	location.replace(target);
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
		const saved = sessionStorage.getItem(pending);
		sessionStorage.removeItem(pending);
		const request: Handoff | null = saved && JSON.parse(saved);
		if (!request?.path) {
			setBack("/");
			return;
		}
		const { org, project } = request.path;
		const target = `/o/${encodeURIComponent(org)}/p/${encodeURIComponent(project)}/settings#ai-agent`;
		void complete(request, params, target).catch(() => setBack(target));
	}, []);
	return <main className="mx-auto mt-24 max-w-md space-y-4 p-4">
		<h1 className="text-lg font-medium">GitHub</h1>
		{back ? <>
			<p role="alert">{t("agentSetup.githubError")}</p>
			<Button asChild><Link to={back}>{t("common.cancel")}</Link></Button>
		</> : <p role="status">{t("common.loading")}</p>}
	</main>;
}
