import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ErrorAlert } from "@/components/error-alert";
import type { Project } from "@/entities/project";
import { apiClient } from "@/shared/api/client";
import type { components } from "@/shared/api/schema";
import { ApiError, unwrap } from "@/shared/api/unwrap";
import { asRecord } from "@/shared/lib/records";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Checkbox } from "@/shared/ui/checkbox";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from "@/shared/ui/combobox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/ui/native-select";
import { Switch } from "@/shared/ui/switch";
import { ChatGPTLogin } from "./chatgpt-login";
import { GitHubConnection } from "./github-connection";
import { Skeleton } from "@/shared/ui/skeleton";
import { canEnable, initialSettings, needsRunner, settingsPayload } from "./autofix-form";
import { autoFixSettingsKey, isAutoFixHistory } from "./autofix-queries";
import { KubernetesConnection } from "./kubernetes-connection";

const endpoint = "/api/0/projects/{org}/{project}/autofix/";
const modes = ["disabled", "suggest", "analyze", "draft_pr"] as const;
const harnesses = ["native", "hermes"] as const;
const checks = ["static", "runner", "ci"] as const;
const providers = ["openai", "anthropic", "openrouter", "compatible"] as const;
const keyLinks = {
	openai: "https://platform.openai.com/api-keys",
	anthropic: "https://platform.claude.com/settings/keys",
	openrouter: "https://openrouter.ai/settings/keys",
};
type Props = { org: string; data: Project; dirty: boolean };
type Settings = components["schemas"]["AutoFixSettingsOut"];

export function AgentSettings(props: Props) {
	const { t } = useTranslation();
	const query = useQuery({
		queryKey: autoFixSettingsKey(props.org, props.data.slug),
		queryFn: ({ signal }) =>
			unwrap(
				apiClient.GET(endpoint, {
					params: { path: { org: props.org, project: props.data.slug } },
					signal,
				}),
			),
		retry: false,
	});
	useEffect(() => {
		if (location.hash === "#ai-agent" && query.data) document.getElementById("ai-agent")?.scrollIntoView();
	}, [query.isSuccess]);
	if (query.error instanceof ApiError && query.error.status === 403) return null;
	return (
		<Card id="ai-agent" className="scroll-mt-20">
			<CardHeader>
				<CardTitle>AI Agent</CardTitle>
				<CardDescription>{t("agentSetup.description")}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3">
				{query.isPending && <Skeleton className="h-32" />}
				<ErrorAlert error={query.error} />
				{query.error && (
					<Button variant="outline" onClick={() => query.refetch()}>
						{t("common.retry")}
					</Button>
				)}
				{query.data && !query.error && (
					<SettingsForm
						{...props}
						settings={query.data}
						reload={() => query.refetch()}
						key={JSON.stringify([
							props.data.id,
							query.data.version,
							query.data.mode,
							query.data.compatible_url,
							props.data.settings.repository,
							props.data.settings.scrub,
						])}
					/>
				)}
			</CardContent>
		</Card>
	);
}

function SettingsForm(props: Props & { settings: Settings; reload: () => void }) {
	const { org, data, settings, reload } = props;
	const { t } = useTranslation();
	const client = useQueryClient();
	const [values, setValues] = useState(() => initialSettings(settings));
	const [remove, setRemove] = useState(false);
	// Keep the API key out of query keys, mutation variables and React state.
	const keyInput = useRef<HTMLInputElement>(null);
	const [entered, setEntered] = useState(false);
	const saved = values.provider === settings.provider && settings.has_api_key;
	const enabling = values.mode !== "disabled";
	const active = enabling || values.chat_enabled;
	const catalog = useMutation({
		gcTime: 0,
		retry: false,
		mutationFn: () => {
            if (values.provider === "chatgpt") throw new Error();
            return unwrap(apiClient.POST("/api/0/projects/{org}/{project}/agent/models/", {
			params: { path: { org, project: data.slug } },
			body: { provider: values.provider, api_key: keyInput.current?.value.trim() ?? "", compatible_url: settings.compatible_url },
		}));
        },
	});
	const personal = values.provider === "chatgpt";
	const patch = values.mode === "suggest" || values.mode === "draft_pr";
	const runner = needsRunner(values);
	const repo = asRecord(data.settings.repository);
	const projectReady = data.is_active && repo?.provider === "github";
	const hasKey = !remove && (saved || entered);
	const save = useMutation({
		mutationFn: () =>
			unwrap(
				apiClient.PUT(endpoint, {
					params: { path: { org, project: data.slug } },
					body: settingsPayload(
						values,
						keyInput.current?.value ?? "",
						remove,
						settings.compatible_url,
					),
				}),
			),
		onSuccess: result => {
			client.setQueryData(autoFixSettingsKey(org, data.slug), result);
			void client.invalidateQueries({ predicate: isAutoFixHistory });
			void client.invalidateQueries({ queryKey: ["agent", org, data.slug, "chat"] });
			toast.success(t("common.updated"));
		},
	});
	const conflict = save.error instanceof ApiError && save.error.status === 409;
	const changed =
		entered ||
		remove ||
		values.chat_enabled !== settings.chat_enabled ||
		values.mode !== settings.mode ||
		values.harness !== settings.harness ||
		values.verification !== settings.verification ||
		values.provider !== settings.provider ||
		values.model !== settings.model ||
		(runner && values.profile !== settings.profile) ||
		values.consent !== settings.consent;
	const blocked = !changed ||
		(values.chat_enabled && (!data.is_active || !hasKey || !values.model.trim() ||
			(values.provider === "compatible" && !settings.compatible_url))) || (enabling && !canEnable(settings, values, projectReady, hasKey));
	function clearInput() {
		catalog.reset();
		if (keyInput.current) keyInput.current.value = "";
		setEntered(false);
	}
	return (
		<>
			<form
				onSubmit={event => {
					event.preventDefault();
					if (!blocked && !save.isPending && !conflict) save.mutate();
				}}
			>
				<fieldset className="min-w-0" disabled={save.isPending || catalog.isPending}>
					<FieldGroup>
						{personal ? (
							<div className="space-y-2 border-b pb-5">
								<div className="flex items-center justify-between gap-3">
									<span className="font-medium">ChatGPT · Codex</span>
									<Button type="button" variant="outline" onClick={() => {
										setValues({ ...values, provider: "openai", model: "", chat_enabled: false, consent: false, mode: "disabled" });
									}}>{t("agentSetup.unlink")}</Button>
								</div>
								<FieldDescription>{t("agentSetup.personal")}</FieldDescription>
							</div>
						) : <>
						{settings.provider === "chatgpt" ? <FieldDescription>{t("agentSetup.confirmUnlink")}</FieldDescription> :
						<ChatGPTLogin org={org} project={data.slug} version={settings.version} replace={settings.has_api_key}
							connected={() => {
								void client.invalidateQueries({ predicate: isAutoFixHistory });
								void client.invalidateQueries({ queryKey: ["agent", org, data.slug, "chat"] });
								reload();
							}} />}

						<div className="grid gap-4 sm:grid-cols-2">
							<Field>
								<FieldLabel htmlFor="af-provider">
									{/* Brand marks from Simple Icons */}
									{values.provider !== "compatible" && (
										<img
											src={`/brand/integrations/${values.provider}.svg`}
											className="size-4 dark:invert"
											alt=""
										/>
									)}
									{t("autofix.provider")}
								</FieldLabel>
								<NativeSelect
									id="af-provider"
									value={values.provider}
									onChange={event => {
										const provider = providers.find(item => item === event.target.value);
										if (!provider) return;
										clearInput();
										setRemove(false);
										setValues({ ...values, provider, model: "", chat_enabled: false, consent: false });
									}}
								>
									{providers
										.filter(
											name =>
												name !== "compatible" ||
												settings.compatible_url ||
												values.provider === name,
										)
										.map(name => (
											<NativeSelectOption key={name} value={name}>
												{t(`autofix.providers.${name}`)}
											</NativeSelectOption>
										))}
								</NativeSelect>
								{values.provider === "compatible" && (
									<FieldDescription className="wrap-anywhere">
										{settings.compatible_url || t("autofix.endpointRequired")}
									</FieldDescription>
								)}
							</Field>
							<Field>
								<FieldLabel htmlFor="af-model">{t("autofix.model")}</FieldLabel>
								<Combobox
									items={catalog.data ?? []}
									inputValue={values.model}
									onInputValueChange={model => setValues(current => ({ ...current, model }))}
								>
									<ComboboxInput id="af-model" maxLength={200} required={active} showTrigger={!!catalog.data?.length} />
									{catalog.data && (
										<ComboboxContent>
											<ComboboxList>
												{(id: string) => <ComboboxItem key={id} value={id}>{id}</ComboboxItem>}
											</ComboboxList>
										</ComboboxContent>
									)}
								</Combobox>
							</Field>
						</div>
						<Field>
							<FieldLabel htmlFor="af-key">{t("autofix.key")}</FieldLabel>
							<Input
								id="af-key"
								ref={keyInput}
								type="password"
								autoComplete="new-password"
								maxLength={4096}
								required={active && !saved}
								disabled={remove}
								onChange={event => { catalog.reset(); setEntered(Boolean(event.target.value.trim())); }}
							/>
							<FieldDescription>
								{t(saved ? "autofix.savedKey" : "autofix.newKey")}{" "}
								{values.provider !== "compatible" && values.provider !== "chatgpt" && <a className="underline" target="_blank" rel="noopener noreferrer"
									href={keyLinks[values.provider]}>{t("agentSetup.issueKey")}</a>}
							</FieldDescription>
							{entered && <div className="flex flex-wrap items-center gap-2">
								<Button type="button" size="sm" variant="outline" onClick={() => catalog.mutate()}>
									{t(catalog.isPending ? "common.loading" : "agentSetup.models")}
								</Button>
								{catalog.isError && <FieldDescription role="alert">{t("agentSetup.modelError")}</FieldDescription>}
							</div>}
							{saved && (
								<FieldLabel htmlFor="af-remove">
									<Checkbox
										id="af-remove"
										checked={remove}
										onCheckedChange={checked => {
											clearInput();
											setRemove(checked === true);
											if (checked) setValues({ ...values, mode: "disabled", chat_enabled: false, consent: false });
										}}
									/>
									{t("autofix.deleteKey")}
								</FieldLabel>
							)}
						</Field>
						</>}
						<div className="flex items-start justify-between gap-4 border-t pt-5">
							<Field>
								<FieldLabel htmlFor="agent-chat">{t("agent.chat")}</FieldLabel>
								<FieldDescription>{!personal && t("agentSetup.chat")}</FieldDescription>
							</Field>
							<Switch id="agent-chat" checked={values.chat_enabled} disabled={remove}
								onCheckedChange={chat_enabled => setValues({ ...values, chat_enabled })} />
						</div>
						<GitHubConnection path={{org,project:data.slug}} settings={settings} dirty={props.dirty || changed}
							url={repo?.provider === "github" && typeof repo.url === "string" ? repo.url : ""} />
						<h3 className="border-t pt-5 text-sm font-medium">AutoFix</h3>
						<div className="grid gap-4 sm:grid-cols-2">
							<Field>
								<FieldLabel htmlFor="af-mode">{t("autofix.modeLabel")}</FieldLabel>
								<NativeSelect
									id="af-mode"
									value={values.mode}
									onChange={event => {
										const mode = modes.find(item => item === event.target.value);
										if (!mode) return;
										const verification =
											mode === "draft_pr" || (mode === "suggest" && values.verification !== "ci")
												? values.verification
												: "static";
										setValues({ ...values, mode, verification, consent: false });
									}}
								>
									{modes.map(mode => (
										<NativeSelectOption key={mode} value={mode}>
											{t(`autofix.mode.${mode}`)}
										</NativeSelectOption>
									))}
								</NativeSelect>
								<FieldDescription>{t(`autofix.info.${values.mode}`)}</FieldDescription>
							</Field>
							{enabling && <Field>
								<FieldLabel htmlFor="af-harness">{t("autofix.agent")}</FieldLabel>
								<NativeSelect
									id="af-harness" disabled={personal}
									value={values.harness}
									onChange={event => {
										const harness = harnesses.find(item => item === event.target.value);
										if (harness) setValues({ ...values, harness });
									}}
								>
									{harnesses.map(name => (
										<NativeSelectOption key={name} value={name}>
											{t(`autofix.harness.${name}`)}
										</NativeSelectOption>
									))}
								</NativeSelect>
							</Field>}
							{patch && (
								<Field>
									<FieldLabel htmlFor="af-verification">{t("autofix.checks")}</FieldLabel>
									<NativeSelect
										id="af-verification"
										value={values.verification}
										onChange={event => {
											const verification = checks.find(item => item === event.target.value);
											if (verification) setValues({ ...values, verification });
										}}
									>
										{checks.map(name => (
											<NativeSelectOption
												key={name}
												value={name}
												disabled={name === "ci" && values.mode !== "draft_pr"}
											>
												{t(`autofix.verification.${name}`)}
											</NativeSelectOption>
										))}
									</NativeSelect>
								</Field>
							)}
							{runner && (
								<Field>
									<FieldLabel htmlFor="af-profile">{t("autofix.profile")}</FieldLabel>
									<NativeSelect
										id="af-profile"
										disabled={!settings.profiles.length}
										value={values.profile}
										onChange={event => setValues({ ...values, profile: event.target.value })}
									>
										{!settings.profiles.includes(values.profile) && (
											<NativeSelectOption disabled value={values.profile}>
												{t("autofix.pickProfile")}
											</NativeSelectOption>
										)}
										{settings.profiles.map(name => (
											<NativeSelectOption value={name} key={name}>
												{name}
											</NativeSelectOption>
										))}
									</NativeSelect>
								</Field>
							)}
						</div>
						{enabling && (!projectReady ||
							(runner && (!settings.gateway_ready || !settings.profiles.length))) && (
							<div role="status" className="rounded-md bg-muted p-3 text-sm">
								{!projectReady && <p>{t("autofix.projectRequired")}</p>}

								{runner && !settings.gateway_ready && <p>{t("autofix.gatewayRequired")}</p>}
								{runner && !settings.profiles.length && <p>{t("autofix.profileRequired")}</p>}
							</div>
						)}
						{enabling && (
							<FieldLabel htmlFor="af-consent">
								<Checkbox
									id="af-consent"
									checked={values.consent}
									onCheckedChange={checked => setValues({ ...values, consent: checked === true })}
								/>
								{t("autofix.consent", {
									provider:
										values.provider === "compatible"
											? settings.compatible_url
											: t(`autofix.providers.${values.provider}`),
								})}
							</FieldLabel>
						)}
						{settings.mode !== "disabled" && (
							<FieldDescription>{t("autofix.revokes")}</FieldDescription>
						)}
						<ErrorAlert
							error={save.isError && t(conflict ? "autofix.conflict" : "autofix.saveError")}
						/>
						<div className="flex flex-wrap items-center justify-end gap-2">
							{conflict && (
								<Button type="button" variant="outline" onClick={reload}>
									{t("autofix.reload")}
								</Button>
							)}
							<Button type="submit" disabled={blocked || conflict}>
								{t("common.save")}
							</Button>
						</div>
					</FieldGroup>
				</fieldset>
			</form>
			{enabling && runner && <KubernetesConnection org={org} project={data.slug} />}
		</>
	);
}
