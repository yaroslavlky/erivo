import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ArrowRightIcon } from "@solar-icons/react/linear/arrow-right";
import { ErrorAlert } from "@/components/error-alert";
import { RelativeTime } from "@/components/relative-time";
import type { StatsPeriod } from "@/entities/dashboard";
import { issuesQuery } from "@/entities/issue";
import { Button } from "@/shared/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";

export function RecentIssues({ org, project, period, filters }: {
	org: string;
	project?: string;
	period: StatsPeriod;
	filters: URLSearchParams;
}) {
	const { t } = useTranslation();
	const query = useQuery(issuesQuery(org, {
		query: "is:unresolved",
		projects: project ? [project] : undefined,
		statsPeriod: period,
		sort: "date",
		limit: 5,
	}));
	const issues = query.data?.items ?? [];
	const href = `/o/${org}/issues`;

	return (
		<Card className="min-w-0">
			<CardHeader>
				<CardTitle><h2>{t("overview.recentIssues")}</h2></CardTitle>
				<CardAction>
					<Button asChild variant="ghost" size="xs">
						<Link to={`${href}?${filters}`}>{t("overview.showIssues")} <ArrowRightIcon aria-hidden="true" /></Link>
					</Button>
				</CardAction>
			</CardHeader>
			<CardContent>
				{query.isPending && <Skeleton className="h-28 w-full" />}
				{query.error && (
					<div className="space-y-2">
						<ErrorAlert error={query.error} />
						<Button variant="outline" size="xs" onClick={() => void query.refetch()} disabled={query.isFetching}>
							{t("common.retry")}
						</Button>
					</div>
				)}
				{query.data && (issues.length ? (
					<ul className="-mx-4 -mb-4 divide-y border-t">
						{issues.map((issue) => (
							<li key={issue.id}>
								<Link to={`${href}/${issue.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
									<div className="min-w-0">
										<p className="truncate text-[13px] font-medium" title={issue.title}>{issue.title}</p>
										<p className="truncate font-mono text-xs text-muted-foreground">{issue.shortId}</p>
									</div>
									<span className="shrink-0 text-xs text-muted-foreground"><RelativeTime value={issue.lastSeen} /></span>
								</Link>
							</li>
						))}
					</ul>
				) : <p className="text-sm text-muted-foreground">{t("overview.noRecentIssues")}</p>)}
			</CardContent>
		</Card>
	);
}
