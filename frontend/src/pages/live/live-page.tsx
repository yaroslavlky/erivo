import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { projectsQuery } from "@/entities/project";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { type LiveBatch, type LiveIssueChange } from "@/entities/issue";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { ProjectAvatar } from "@/components/project-avatar";
import { RelativeTime } from "@/components/relative-time";
import { StatusBadge } from "@/components/status-badge";
import { openEventStream } from "@/shared/api/event-stream";
import { Button } from "@/shared/ui/button";

type Connection = "connecting" | "open" | "reconnecting" | "error";
type Entry = LiveIssueChange & { key: string; at: string };

const MAX_ENTRIES = 200;

export function LivePage() {
	const { org = "" } = useParams();
	return <LiveFeed key={org} org={org} />;
}

function LiveFeed({ org }: { org: string }) {
	const { t } = useTranslation();
	const [connection, setConnection] = useState<Connection>("connecting");
	const [entries, setEntries] = useState<Entry[]>([]);
	const [snapshot, setSnapshot] = useState<{ entries: Entry[]; count: number } | null>(null);
	const [count, setCount] = useState(0);
	const sequence = useRef(0);
	const [retry, setRetry] = useState(0);
	const { data: projects } = useQuery(projectsQuery(org));
	const [error, setError] = useState<unknown>(null);

	useEffect(() => {
		const controller = new AbortController();
		let timer: ReturnType<typeof setTimeout>;
		let failures = 0;

		async function connect() {
			try {
				await openEventStream(
					`/api/stream/${org}/`,
					{
						onOpen: () => { setConnection("open"); setError(null); },
						onEvent: ({ event, data }) => {
							if (event !== "batch") return;
							let batch: LiveBatch;
							try { batch = JSON.parse(data) as LiveBatch; } catch { return; }
							if (!Array.isArray(batch.issues)) return;
							failures = 0;
							const at = new Date().toISOString();
							const incoming = batch.issues.map((change) => ({ ...change, key: String(sequence.current++), at }));
							setCount((count) => count + incoming.length);
							setEntries((previous) => [...incoming, ...previous].slice(0, MAX_ENTRIES));
						},
					},
					controller.signal,
				);
			} catch (cause) {
				if (controller.signal.aborted) return;
				if (cause instanceof Error && /status (401|403|404)/.test(cause.message)) {
					setConnection("error");
					setError(cause);
					return;
				}
			}
			if (controller.signal.aborted) return;
			setConnection("reconnecting");
			timer = setTimeout(() => void connect(), Math.min(15_000, 1000 * 2 ** failures++));
		}

		setConnection("connecting");
		setError(null);
		void connect();
		return () => { controller.abort(); clearTimeout(timer); };
	}, [org, retry]);

	const visible = snapshot?.entries ?? entries;
	const projectById = new Map(projects?.map((project) => [String(project.id), project]));

	return (
		<div className="space-y-6">
			<PageHeader
				className="max-sm:flex-col"
				title={t("live.title")}
				description={t("live.description")}
				actions={
					<div className="flex flex-wrap items-center gap-2">
						<StatusBadge
							tone={connection === "open" ? "success" : connection === "error" ? "danger" : "warning"}
							live={connection === "open"}
						>
							{t(`live.connection.${connection}`)}
						</StatusBadge>
						<Button variant="outline" size="sm" aria-pressed={Boolean(snapshot)} onClick={() => setSnapshot((value) => value ? null : { entries, count })}>
							{snapshot ? `${t("live.resume")} · ${t("live.pending", { count: count - snapshot.count })}` : t("live.pause")}
						</Button>
						<Button variant="outline" size="sm" disabled={!entries.length && !visible.length} onClick={() => { setEntries([]); if (snapshot) setSnapshot({ entries: [], count }); }}>
							{t("live.clear")}
						</Button>
					</div>
				}
			/>
			<ErrorAlert error={error} />
			{connection === "error" && <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>{t("common.retry")}</Button>}
			{visible.length > 0 ? (
				<ol aria-label={t("live.feedTitle")} className="divide-y border-y">
					{visible.map((entry) => {
						const project = projectById.get(String(entry.projectId));
						const name = project?.name ?? t("live.project", { id: entry.projectId });
						return (
							<li key={entry.key} className="flex min-w-0 items-center gap-3 px-2 py-2.5 hover:bg-muted/40">
								<ProjectAvatar name={name} slug={project?.slug ?? entry.projectId} platform={project?.platform} />
								<div className="min-w-0 flex-1">
									<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
										<Link className="rounded-sm font-mono text-sm font-medium hover:underline focus-visible:outline-2" to={`/o/${org}/issues/${entry.id}`}>#{entry.id}</Link>
										<StatusBadge tone={entry.type === "issue.created" ? "info" : "neutral"}>{t(`live.types.${entry.type}`)}</StatusBadge>
									</div>
									<p className="truncate text-xs text-muted-foreground" title={name}>{name}</p>
								</div>
								<div className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
									<p>{t("live.events", { count: entry.count })}</p>
									<RelativeTime value={entry.at} />
								</div>
							</li>
						);
					})}
				</ol>
			) : connection !== "error" && (
				<div role="status" className="grid gap-1 border-t px-3 py-12 text-center">
					<p className="text-sm font-medium">{t(snapshot ? "live.pausedEmpty" : "live.emptyTitle")}</p>
					{!snapshot && <p className="text-sm text-muted-foreground">{t("live.emptyDescription")}</p>}
				</div>
			)}
		</div>
	);
}
