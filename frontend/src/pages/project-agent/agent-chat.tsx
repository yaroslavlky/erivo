import { ArrowUpIcon } from "@solar-icons/react/linear/arrow-up";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { CopyButton } from "@/components/copy-button";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { apiClient } from "@/shared/api/client";
import type { components } from "@/shared/api/schema";
import { ApiError, unwrap } from "@/shared/api/unwrap";
import { Bubble, BubbleContent } from "@/shared/ui/bubble";
import { Button } from "@/shared/ui/button";
import { Message, MessageContent, MessageFooter, MessageHeader } from "@/shared/ui/message";
import {
	MessageScroller,
	MessageScrollerButton,
	MessageScrollerContent,
	MessageScrollerItem,
	MessageScrollerProvider,
	MessageScrollerViewport,
} from "@/shared/ui/message-scroller";
import { PromptInput, PromptInputActions, PromptInputTextarea } from "@/shared/ui/prompt-input";
import { PromptSuggestion } from "@/shared/ui/prompt-suggestion";
import { Skeleton } from "@/shared/ui/skeleton";
import { Spinner } from "@/shared/ui/spinner";

const endpoint = "/api/0/projects/{org}/{project}/agent/chat/";
type Turn = components["schemas"]["ChatMessage"];
type Context = { org: string; project: string; issueId: number | null };

export function AgentChat({ org, project, issueId, settings }: Context & { settings: string }) {
	const { t } = useTranslation();
	const status = useQuery({
		queryKey: ["agent", org, project, "chat"],
		queryFn: ({ signal }) => unwrap(apiClient.GET(endpoint, { params: { path: { org, project } }, signal })),
	});
	if (status.isPending) return <Skeleton className="h-40" />;
	if (status.isError)
		return (
			<>
				<ErrorAlert error={status.error} />
				<Button variant="outline" onClick={() => status.refetch()}>
					{t("common.retry")}
				</Button>
			</>
		);
	if (!status.data.enabled)
		return (
			<EmptyState
				title={t("agent.disabled")}
				description={t("agent.enable")}
				action={
					<Button asChild>
						<Link to={settings}>{t("agent.settings")}</Link>
					</Button>
				}
			/>
		);
	const { provider, model } = status.data;
	const modelName = [provider, model].filter(Boolean).join(" · ");
	return <Conversation key={modelName} org={org} project={project} issueId={issueId} model={modelName} />;
}

function Conversation({ org, project, issueId, model }: Context & { model: string }) {
	const { t } = useTranslation();
	const [draft, setDraft] = useState("");
	const [turns, setTurns] = useState<Turn[]>([]);
	const request = useMutation({
		gcTime: 0,
		retry: false,
		networkMode: "always",
		mutationFn: (question: Turn) =>
			unwrap(
				apiClient.POST(endpoint, {
					params: { path: { org, project } },
					body: { messages: [...turns.slice(-8), question], issue_id: issueId },
				}),
			),
		onSuccess: ({ answer }, question) => {
			setTurns([...turns, question, { role: "assistant", content: answer }]);
			setDraft("");
		},
	});
	const pending = request.isPending;
	const messages = pending ? [...turns, request.variables] : turns;
	function submit() {
		if (!pending && draft.trim()) request.mutate({ role: "user", content: draft.trim() });
	}
	return (
		<div className="mx-auto flex min-h-96 w-full max-w-3xl flex-col justify-center gap-4 sm:min-h-[60dvh]">
			{messages.length === 0 ? (
				<div className="space-y-4">
					<h2 className="text-xl font-medium tracking-tight sm:text-2xl">
						{t(issueId ? "agent.issueQuestion" : "agent.question")}
					</h2>
					<div className="flex flex-wrap gap-2">
						{[issueId ? "issuePrompt" : "projectPrompt", "transactions", "logs"].map(key => (
							<PromptSuggestion
								key={key}
								size="sm"
								className="h-auto max-w-full justify-start rounded-lg py-2 text-left whitespace-normal"
								onClick={() => setDraft(t(`agent.${key}`))}
							>
								{t(`agent.${key}`)}
							</PromptSuggestion>
						))}
					</div>
				</div>
			) : (
				<MessageScrollerProvider>
					<MessageScroller className="h-[clamp(15rem,calc(100dvh-24rem),60rem)]">
						<MessageScrollerViewport aria-label={t("agent.chat")}>
							<MessageScrollerContent className="px-1 py-3" role="log">
								{messages.map(({ role, content }, index) => (
									<MessageScrollerItem key={index} messageId={String(index)}>
										<Message align={role === "user" ? "end" : "start"}>
											<MessageContent>
												<MessageHeader>{t(role === "user" ? "agent.you" : "agent.title")}</MessageHeader>
												<Bubble variant={role === "user" ? "muted" : "ghost"}>
													<BubbleContent className="whitespace-pre-wrap wrap-anywhere">
														{content}
													</BubbleContent>
												</Bubble>
												{role === "assistant" && (
													<MessageFooter>
														<CopyButton value={content} />
													</MessageFooter>
												)}
											</MessageContent>
										</Message>
									</MessageScrollerItem>
								))}
								{pending && (
									<p role="status" className="flex items-center gap-2 text-muted-foreground">
										<Spinner aria-hidden />
										{t("agent.wait")}
									</p>
								)}
							</MessageScrollerContent>
						</MessageScrollerViewport>
						<MessageScrollerButton aria-label={t("agent.latest")} />
					</MessageScroller>
				</MessageScrollerProvider>
			)}
			<ErrorAlert
				error={
					request.error &&
					t(request.error instanceof ApiError && request.error.status === 429 ? "agent.busy" : "agent.failed")
				}
			/>
			<PromptInput
				value={pending ? "" : draft}
				onValueChange={setDraft}
				onSubmit={submit}
				isLoading={pending}
				className="rounded-2xl bg-card p-3 focus-within:ring-2 focus-within:ring-ring/40"
			>
				<PromptInputTextarea
					maxLength={2000}
					readOnly={pending}
					className="text-foreground dark:bg-transparent"
					aria-label={t("agent.prompt")}
					placeholder={t("agent.prompt")}
				/>
				<PromptInputActions className="justify-between pl-2">
					<span className="truncate text-xs text-muted-foreground" title={model}>
						{model}
					</span>
					<Button
						size="icon-sm"
						className="rounded-full"
						disabled={pending || !draft.trim()}
						aria-label={t("agent.send")}
						onClick={submit}
					>
						{pending ? <Spinner aria-hidden /> : <ArrowUpIcon aria-hidden />}
					</Button>
				</PromptInputActions>
			</PromptInput>
			<div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
				<p>{t("agent.privacy")}</p>
				{!!turns.length && (
					<Button
						size="sm"
						variant="ghost"
						disabled={pending}
						onClick={() => {
							setTurns([]);
							setDraft("");
							request.reset();
						}}
					>
						{t("agent.clear")}
					</Button>
				)}
			</div>
		</div>
	);
}
