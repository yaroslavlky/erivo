import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { replayQuery } from "@/entities/replay";
import { CopyButton } from "@/components/copy-button";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { JsonView } from "@/components/json-view";
import { PageHeader } from "@/components/page-header";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/shared/ui/accordion";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import type { RecordingEvent } from "./replay-player";

const ReplayPlayer = lazy(() => import("./replay-player"));

function isRecordingEvent(value: unknown): value is RecordingEvent {
	return typeof value === "object" && value !== null && "type" in value && typeof value.type === "number"
		&& "timestamp" in value && typeof value.timestamp === "number" && Number.isFinite(value.timestamp)
		&& "data" in value && typeof value.data === "object" && value.data !== null;
}

export function ReplayDetailPage() {
	const { org = "", project = "", replayId = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { params, apply } = useUrlFilters();
	const { data, isPending, error } = useQuery(replayQuery(org, project, replayId));
	const segments = data?.segments;
	const events = useMemo(() => (segments ?? [])
		.filter((segment) => segment.kind === "recording")
		.flatMap((segment) => Array.isArray(segment.payload.events) ? segment.payload.events.filter(isRecordingEvent) : [])
		.sort((a, b) => a.timestamp - b.timestamp), [segments]);
	const canPlay = events.length > 1 && events.some((event) => event.type === 2 && "node" in event.data);
	const metadata = segments?.find((segment) => segment.kind === "event")?.payload;
	const url = typeof metadata?.url === "string" ? metadata.url : undefined;
	const release = typeof metadata?.release === "string" ? metadata.release : undefined;
	const duration = events.length > 1 ? events.at(-1)!.timestamp - events[0].timestamp : undefined;

	return (
		<div className="space-y-5">
			<PageHeader title={t("replays.detail")} description={url ?? replayId} actions={
				<>
					<CopyButton value={replayId} />
					{release && <Button asChild variant="outline"><Link to={`/o/${org}/releases/${encodeURIComponent(release)}`}>{t("transactions.release")}</Link></Button>}
				</>
			} />
			<ErrorAlert error={error} />
			{isPending && <Skeleton className="h-64" />}
			{data && (
				<Tabs value={params.get("tab") === "segments" ? "segments" : "playback"} onValueChange={(tab) => apply({ tab: tab === "playback" ? null : tab })}>
					<TabsList>
						<TabsTrigger value="playback">{t("replays.playback")}</TabsTrigger>
						<TabsTrigger value="segments">{t("replays.columns.segments")} · {data.segments.length}</TabsTrigger>
					</TabsList>
					<TabsContent value="playback" className="space-y-2">
						{duration !== undefined && <p className="text-sm text-muted-foreground">{t("replays.duration", { duration: format.duration(duration) })}</p>}
						{canPlay ? (
							<Suspense fallback={<Skeleton className="h-64" />}>
								<ReplayPlayer events={events} />
							</Suspense>
						) : <EmptyState title={t("replays.incomplete")} description={t("replays.incompleteDescription")} action={<Button variant="outline" onClick={() => apply({ tab: "segments" })}>{t("replays.columns.segments")}</Button>} />}
					</TabsContent>
					<TabsContent value="segments">
						<Accordion type="single" collapsible className="rounded-xl border bg-card px-3">
							{data.segments.map((segment) => {
								const id = `${segment.kind}-${segment.segment_id}`;
								return <AccordionItem key={id} value={id}>
									<AccordionTrigger>{t(`replays.kinds.${segment.kind}`, { defaultValue: segment.kind })} #{segment.segment_id} · {format.dateTime(segment.timestamp)}</AccordionTrigger>
									<AccordionContent><JsonView value={segment.payload} /></AccordionContent>
								</AccordionItem>;
							})}
						</Accordion>
					</TabsContent>
				</Tabs>
			)}
		</div>
	);
}
