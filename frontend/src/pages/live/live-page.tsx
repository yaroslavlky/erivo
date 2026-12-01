import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { projectsQuery } from "@/entities/project";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { type LiveBatch, type LiveIssueChange } from "@/entities/issue";
import { ActivityFeed, type ActivityItem } from "@/components/overtrue/activity-feed";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { openEventStream } from "@/shared/api/event-stream";
import { useFormatters } from "@/shared/hooks/use-formatters";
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
	const format = useFormatters();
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

	const items: ActivityItem[] = useMemo(
		() =>
			(snapshot?.entries ?? entries).map((entry) => ({
				id: entry.key,
				initials: "#",
				time: format.relative(entry.at),
				content: (
					<div className="flex flex-wrap items-center gap-2">
						<StatusBadge tone={entry.type === "issue.created" ? "info" : "neutral"}>
							{t(`live.types.${entry.type}`)}
						</StatusBadge>
						<Link className="font-mono text-sm hover:underline" to={`/o/${org}/issues/${entry.id}`}>
							#{entry.id}
						</Link>
						<span className="text-xs text-muted-foreground">
							{projects?.find((project) => String(project.id) === String(entry.projectId))?.name ?? t("live.project", { id: entry.projectId })}
						</span>
						<span className="text-xs text-muted-foreground">
							{t("live.events", { count: entry.count })}
						</span>
					</div>
				),
			})),
		[entries, snapshot, org, t, format, projects]
	);

	return (
		<div className="space-y-6">
			<PageHeader
				title={t("live.title")}
				description={t("live.description")}
				actions={
					<div className="flex items-center gap-2">
						<StatusBadge
							tone={connection === "open" ? "success" : connection === "error" ? "danger" : "warning"}
							live={connection === "open"}
						>
							{t(`live.connection.${connection}`)}
						</StatusBadge>
						<Button variant="outline" size="sm" aria-pressed={Boolean(snapshot)} onClick={() => setSnapshot((value) => value ? null : { entries, count })}>
							{snapshot ? `${t("live.resume")} · ${t("live.pending", { count: count - snapshot.count })}` : t("live.pause")}
						</Button>
						<Button variant="outline" size="sm" onClick={() => { setEntries([]); if (snapshot) setSnapshot({ entries: [], count }); }}>
							{t("live.clear")}
						</Button>
					</div>
				}
			/>
			<ErrorAlert error={error} />
			{connection === "error" && <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>{t("common.retry")}</Button>}
			<ActivityFeed
				items={items}
				title={items.length === 0 ? t("live.emptyTitle") : t("live.feedTitle")}
			/>
		</div>
	);
}
