import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { profileQuery } from "@/entities/profile";
import { FlameGraph, type FlameNode } from "@/components/overtrue/flame-graph";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { JsonView } from "@/components/json-view";
import { PageHeader } from "@/components/page-header";
import { CopyButton } from "@/components/copy-button";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { asRecord } from "@/shared/lib/records";

type Call = { node: FlameNode; children: Map<number, Call> };

function buildFlameTree(payload: unknown, name: string): FlameNode | null {
	const raw = asRecord(payload);
	const profile = asRecord(raw?.profile) ?? raw;
	if (!Array.isArray(profile?.frames) || !Array.isArray(profile.stacks) || !Array.isArray(profile.samples)) return null;
	const root: Call = { node: { name, value: 0 }, children: new Map() };
	for (const rawSample of profile.samples) {
		const stackId = asRecord(rawSample)?.stack_id;
		if (typeof stackId !== "number" && typeof stackId !== "string") continue;
		const frames: unknown = profile.stacks[Number(stackId)];
		if (!Array.isArray(frames)) continue;
		let parent = root;
		for (const id of frames) {
			if (typeof id !== "number" || !Number.isInteger(id)) continue;
			const frame = asRecord(profile.frames[id]);
			if (!frame) continue;
			let child = parent.children.get(id);
			if (!child) {
				const label = frame.name ?? frame.function;
				const node: FlameNode = { name: typeof label === "string" && label ? label : `#${id}`, value: 0, meta: frame };
				child = { node, children: new Map() };
				parent.children.set(id, child);
				(parent.node.children ??= []).push(node);
			}
			child.node.value++;
			parent = child;
		}
		if (parent !== root) root.node.value++;
	}
	return root.node.value ? root.node : null;
}

export function ProfileDetailPage() {
	const { org = "", project = "", profileId = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { data, isPending, error } = useQuery(profileQuery(org, project, profileId));
	const rootName = t("profiles.functions.root");
	const tree = useMemo(() => buildFlameTree(data?.payload, rootName), [data, rootName]);
	const [selected, setSelected] = useState<FlameNode | null>(null);
	const [tab, setTab] = useState("graph");
	const transaction = asRecord(data?.payload.transaction);
	return (
		<div className="space-y-5">
			<PageHeader
				title={typeof transaction?.name === "string" ? transaction.name : t("profiles.detail")}
				description={data ? [data.platform, data.environment, format.dateTime(data.timestamp)].filter(Boolean).join(" · ") : undefined}
				actions={<><CopyButton value={profileId} />{data?.transaction_id && <Button asChild variant="outline"><Link to={`/o/${org}/p/${project}/transactions/${data.transaction_id}`}>{t("profiles.transaction")}</Link></Button>}</>}
			/>
			<ErrorAlert error={error} />
			{isPending && <Skeleton className="h-72" />}
			{data && <Tabs value={tab} onValueChange={setTab}>
				<TabsList><TabsTrigger value="graph">{t("profiles.graph")}</TabsTrigger><TabsTrigger value="raw">{t("profiles.raw")}</TabsTrigger></TabsList>
				<TabsContent value="graph" className="space-y-3">
					{tree ? <FlameGraph
						data={tree}
						orientation="flame"
						showSearch
						showTopFunctions={8}
						onSelect={setSelected}
						valueFormatter={(value) => `${value} ${t("profiles.functions.samples")}`}
					/> : <EmptyState title={t("profiles.unsupported")} action={<Button variant="outline" onClick={() => setTab("raw")}>{t("profiles.raw")}</Button>} />}
					{selected?.meta && <JsonView value={selected.meta} title={selected.name} />}
				</TabsContent>
				<TabsContent value="raw"><JsonView value={data.payload} /></TabsContent>
			</Tabs>}
		</div>
	);
}
