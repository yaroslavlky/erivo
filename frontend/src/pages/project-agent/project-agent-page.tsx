import { SettingsIcon } from "@solar-icons/react/linear/settings";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useParams, useSearchParams } from "react-router";
import { AnalysisAutoFix, AnalysisInvestigations } from "@/blocks/issue-analysis";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { OptionPicker } from "@/components/option-picker";
import { PageHeader } from "@/components/page-header";
import { issueQuery, issuesQuery } from "@/entities/issue";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { AgentChat } from "./agent-chat";

export function ProjectAgentPage() {
	const { t } = useTranslation();
	const { org = "", project = "" } = useParams();
	const [params, setParams] = useSearchParams();
	const id = params.get("issue") ?? "";
	const tab = params.get("tab");
	const active = tab === "investigate" || tab === "autofix" ? tab : "chat";
	const recent = useQuery(issuesQuery(org, { projects: [project], sort: "date", limit: 50 }));
	const items = recent.data?.items.filter(issue => issue.project.slug === project) ?? [];
	const listed = items.find(item => item.id === id);
	const detail = useQuery({
		...issueQuery(org, id),
		enabled: !listed && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)),
		retry: false,
	});
	const selected =
		listed ?? (detail.data?.project.slug === project && !detail.error ? detail.data : undefined);
	const choices = selected && !listed ? [selected, ...items] : items;
	const settings = `/o/${org}/p/${project}/settings#ai-agent`;

	function update(key: string, value?: string) {
		const next = new URLSearchParams(params);
		if (value) next.set(key, value);
		else next.delete(key);
		setParams(next, { replace: true });
	}

	return (
		<div className="mx-auto w-full max-w-4xl space-y-4">
			<PageHeader
				title={t("agent.title")}
				actions={
					<Button asChild variant="outline" size="sm">
						<Link to={settings}>
							<SettingsIcon aria-hidden />
							{t("agent.settings")}
						</Link>
					</Button>
				}
			/>
			<Tabs value={active} onValueChange={value => update("tab", value)} className="gap-5">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b pb-2">
					<TabsList variant="line">
						<TabsTrigger value="chat">{t("agent.chat")}</TabsTrigger>
						<TabsTrigger value="investigate">{t("agent.investigate")}</TabsTrigger>
						<TabsTrigger value="autofix">{t("autofix.title")}</TabsTrigger>
					</TabsList>
					<div className="flex min-w-0 max-w-full items-center gap-2 sm:max-w-sm">
						<OptionPicker
							label={t("agent.pick")}
							placeholder={t("agent.project")}
							items={choices.map(issue => ({ value: issue.id, label: `${issue.shortId} · ${issue.title}` }))}
							values={id ? [id] : []}
							onChange={([next]) => update("issue", next)}
						/>
						{selected && (
							<Button asChild size="sm" variant="ghost">
								<Link to={`/o/${org}/issues/${selected.id}?tab=analysis`}>{t("agent.open")}</Link>
							</Button>
						)}
					</div>
				</div>
				<ErrorAlert error={recent.error} />
				{id && !selected ? (
					detail.isFetching ? (
						<Skeleton className="h-28" />
					) : (
						<ErrorAlert error={t("agent.missing")} />
					)
				) : (
					<>
						<TabsContent value="chat" forceMount className="min-w-0 data-[state=inactive]:hidden">
							<AgentChat
								key={JSON.stringify([org, project, id])}
								org={org}
								project={project}
								issueId={selected ? Number(selected.id) : null}
								settings={settings}
							/>
						</TabsContent>
						<TabsContent value="investigate">
							{selected ? (
								<AnalysisInvestigations key={id} issueId={Number(id)} />
							) : (
								<EmptyState title={t("agent.pick")} description={t("agent.choose")} />
							)}
						</TabsContent>
						<TabsContent value="autofix">
							{selected ? (
								<AnalysisAutoFix key={id} issueId={Number(id)} />
							) : (
								<EmptyState title={t("agent.pick")} description={t("agent.choose")} />
							)}
						</TabsContent>
					</>
				)}
			</Tabs>
		</div>
	);
}
