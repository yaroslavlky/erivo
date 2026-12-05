import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { ArrowRightIcon } from "@solar-icons/react/linear/arrow-right";
import { ProjectSelect } from "@/blocks/project-select";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { PeriodSelect } from "@/components/period-select";
import { dashboardSummaryQuery, statsPeriods, type StatsPeriod } from "@/entities/dashboard";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";
import { IngestionOverview } from "./ingestion-overview";
import { LatencyOverview } from "./latency-overview";
import { RecentIssues } from "./recent-issues";

export function OverviewPage() {
	const { org = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { params, apply } = useUrlFilters();
	const requested = params.get("period") as StatsPeriod | null;
	const period = requested && statsPeriods.includes(requested) ? requested : "24h";
	const project = params.get("project") || undefined;
	const summary = useQuery(dashboardSummaryQuery(org, period, project, true));
	const { data, isPending, error } = summary;
	const base = `/o/${org}`;
	const filters = new URLSearchParams({ period });
	if (project) filters.set("project", project);
	const allIssues = new URLSearchParams(filters);
	allIssues.set("period", "all");
	const performanceHref = project ? `${base}/p/${project}/transactions?${filters}` : `${base}/projects`;
	const periodLabel = t(`periods.${period}`);
	const metrics = [
		{
			label: t("overview.unresolved"),
			value: data?.issues.unresolved,
			detail: t("overview.issueStatusScope"),
			href: `${base}/issues?${allIssues}`,
		},
		{
			label: t("overview.events"),
			value: data?.events,
			detail: periodLabel,
		},
		{
			label: t("overview.transactions"),
			value: data?.transactions.count,
			detail: data?.transactions.count
				? t("overview.errorRate", { value: format.percent(data.transactions.error_rate) })
				: periodLabel,
			href: project ? performanceHref : undefined,
		},
		{
			label: t("overview.logs"),
			value: data?.logs,
			detail: periodLabel,
			href: `${base}/logs?${filters}`,
		},
	];

	return (
		<div className="space-y-4">
			<PageHeader
				title={t("overview.title")}
				actions={
					<>
						<ProjectSelect org={org} value={project} onValueChange={(project) => apply({ project })} allowAll />
						<PeriodSelect value={period} options={statsPeriods} onValueChange={(period) => apply({ period })} />
					</>
				}
			/>
			{error && (
				<div className="flex flex-wrap items-center gap-2">
					<div className="min-w-0 flex-1"><ErrorAlert error={error} /></div>
					<Button variant="outline" size="sm" onClick={() => void summary.refetch()} disabled={summary.isFetching}>
						{t("common.retry")}
					</Button>
				</div>
			)}
			<Card className="py-0">
				<dl aria-busy={isPending} className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
					{metrics.map(({ label, value, detail, href }) => (
						<div key={label} className="relative min-w-0 bg-card p-3 sm:px-4">
							<dt className="min-h-5 text-xs font-medium text-muted-foreground">
								{href ? (
									<Link to={href} className="flex items-center justify-between gap-2 hover:text-foreground after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">
										{label}
										<ArrowRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
									</Link>
								) : label}
							</dt>
							<dd className="mt-1 text-[1.65rem] leading-8 font-semibold tracking-tight wrap-anywhere tabular-nums">
								{isPending ? <Skeleton className="my-1 h-6 w-20 max-w-full" /> : value == null ? "—" : format.number(value)}
							</dd>
							<dd className="mt-1 text-xs text-muted-foreground">{detail}</dd>
						</div>
					))}
				</dl>
			</Card>

			<IngestionOverview data={data} pending={isPending} statsHref={`${base}/stats`} filters={filters} />

			<div className="grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
				<RecentIssues org={org} project={project} period={period} filters={filters} />
				<LatencyOverview data={data?.transactions} pending={isPending} href={performanceHref} projectSelected={Boolean(project)} />
			</div>
		</div>
	);
}
